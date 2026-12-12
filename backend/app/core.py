"""Configuration, database session and security helpers."""
from __future__ import annotations

import datetime as dt
import secrets
from typing import Any

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="VP_", extra="ignore")
    database_url: str = "postgresql+asyncpg://vetpulse:vetpulse@localhost:5432/vetpulse"

    @field_validator("database_url")
    @classmethod
    def _async_driver(cls, v: str) -> str:
        """Hosts such as Render give postgres://... : the async driver has to be named."""
        return "postgresql+asyncpg://" + v.split("://", 1)[1] if v.startswith(("postgres://", "postgresql://")) else v

    jwt_secret: str = secrets.token_urlsafe(32)  # set VP_JWT_SECRET in production
    jwt_hours: int = 720  # the app renews its session once a day (POST /auth/refresh)
    firebase_credentials: str | None = None   # path to service-account JSON for FCM
    groq_api_key: str | None = Field(default=None, validation_alias="GROQ_API_KEY")
    groq_model: str = "llama-3.3-70b-versatile"
    groq_vision_model: str = "qwen/qwen3.8-27b"  # reads photos
    # Kimi (Moonshot AI, OpenAI-compatible) — tried first when its key is set, Groq is the fallback
    moonshot_api_key: str | None = Field(default=None, validation_alias="MOONSHOT_API_KEY")
    # Google sign-in: OAuth client IDs (comma-separated) whose ID tokens are accepted
    google_client_ids: str = Field(default="", validation_alias="GOOGLE_CLIENT_IDS")
    moonshot_model: str = "kimi-k3"
    moonshot_url: str = "https://api.moonshot.ai/v1/chat/completions"
    dev: bool = True  # VP_DEV=0 in production: verification codes are then only sent by e-mail/SMS
    # verification codes by e-mail (see app/mailer.py); without smtp_host the code only goes to the server log
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    yolo_weights: str | None = None            # e.g. models/vetpulse-yolov8n.pt


settings = Settings()
engine = create_async_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_db():
    async with SessionLocal() as s:
        yield s


# ---------------- security ----------------
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def check_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def make_token(user_id: str, role: str) -> str:
    exp = dt.datetime.now(dt.UTC) + dt.timedelta(hours=settings.jwt_hours)
    return jwt.encode({"sub": user_id, "role": role, "exp": exp}, settings.jwt_secret, algorithm="HS256")


def decode_token(tok: str) -> dict[str, Any]:
    try:
        return jwt.decode(tok, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid token") from e


bearer = HTTPBearer(auto_error=True)


async def current_user(cred: HTTPAuthorizationCredentials = Depends(bearer)) -> dict[str, Any]:
    return decode_token(cred.credentials)


def require_role(*roles: str):
    async def dep(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "forbidden")
        return user
    return dep


async def can_access_animal(db: AsyncSession, user: dict[str, Any], animal_id: str) -> bool:
    """Breeders see their farms' animals; vets see animals of farms they are attached to."""
    q = text("""
        SELECT 1 FROM animals a JOIN farms f ON f.id = a.farm_id
        LEFT JOIN farm_vets fv ON fv.farm_id = f.id AND fv.vet_id = :u
        WHERE a.id = :a AND (f.owner_id = :u OR fv.vet_id IS NOT NULL)
    """)
    return (await db.execute(q, {"u": user["sub"], "a": animal_id})).first() is not None

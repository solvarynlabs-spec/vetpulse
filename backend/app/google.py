"""'Continue with Google' for the web site and the installed app, with one Google client (GOOGLE_CLIENT_IDS, the first one).

start    -> Google's page; the state is signed and carries the challenge of the device that asked
callback <- Google posts the ID token here; the app only gets a single-use code
finish   -> the code and the verifier kept by that device give the VetPulse session
"""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import os
import secrets
import time
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, Depends, Form, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .core import get_db, hash_password, make_token, settings

router = APIRouter(prefix="/auth/google")
ISSUERS = ("accounts.google.com", "https://accounts.google.com")
STATE = "google-state"
READY: dict[str, tuple[str, str, bool, float]] = {}  # code -> (user, challenge, new account, expiry)


def clients() -> list[str]:
    return [x.strip() for x in settings.google_client_ids.split(",") if x.strip()]


def site(req: Request) -> str:
    return (os.getenv("VP_PUBLIC_URL") or os.getenv("RENDER_EXTERNAL_URL") or str(req.base_url)).rstrip("/")


def home(to: str, code: str) -> RedirectResponse:
    base = "vetpulse://login" if to == "app" else "/login"
    return RedirectResponse(f"{base}?g={code}", 303, headers={"Referrer-Policy": "no-referrer", "Cache-Control": "no-store"})


@router.get("/config")
async def config():
    return {"on": bool(clients())}


@router.get("/start")
async def start(req: Request, challenge: str, to: str = "web", lang: str = "fr"):
    if not clients():
        raise HTTPException(503, "google sign-in not configured (GOOGLE_CLIENT_IDS)")
    if len(challenge) != 64 or to not in ("web", "app"):
        raise HTTPException(422, "bad request")
    nonce = secrets.token_urlsafe(24)
    exp = dt.datetime.now(dt.UTC) + dt.timedelta(minutes=10)
    state = jwt.encode({"aud": STATE, "c": challenge, "to": to, "n": nonce, "exp": exp}, settings.jwt_secret, algorithm="HS256")
    q = {"client_id": clients()[0], "redirect_uri": site(req) + "/auth/google/callback", "response_type": "id_token", "response_mode": "form_post",
         "scope": "openid email profile", "nonce": nonce, "state": state, "prompt": "select_account", "hl": lang if lang in ("fr", "ar", "en") else "fr"}
    return RedirectResponse("https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(q), 302, headers={"Cache-Control": "no-store"})


async def check(id_token: str) -> dict:
    """Signature and expiry are checked by Google, audience and issuer here."""
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.post("https://oauth2.googleapis.com/tokeninfo", data={"id_token": id_token})
    info = r.json() if r.status_code == 200 else {}
    if info.get("aud") not in clients() or info.get("iss") not in ISSUERS or str(info.get("email_verified")).lower() != "true" or not info.get("email"):
        raise HTTPException(401, "invalid google token")
    return info


async def account(db: AsyncSession, info: dict) -> tuple[str, bool]:
    email = str(info["email"]).lower()
    u = (await db.execute(text("SELECT id, verified FROM users WHERE lower(email) = :e"), {"e": email})).first()
    new = u is None
    # no password: this account signs in with Google (a random, unusable hash fills the column)
    unusable = {"h": hash_password(secrets.token_urlsafe(32))}
    if new:
        u = (await db.execute(text("INSERT INTO users (name, email, role, password_hash, verified) VALUES (:n, :e, 'breeder', :h, TRUE) RETURNING id"),
                              {"n": info.get("name") or email.split("@")[0], "e": email, **unusable})).first()
    elif not u.verified:  # nobody had proved this address: a password set by someone else must stop working
        await db.execute(text("UPDATE users SET verified = TRUE, password_hash = :h WHERE id = :u"), {"u": u.id, **unusable})
    await db.commit()
    return str(u.id), new


@router.post("/callback")
async def callback(state: str = Form(""), id_token: str = Form(""), error: str = Form(""), db: AsyncSession = Depends(get_db)):
    try:
        s = jwt.decode(state, settings.jwt_secret, algorithms=["HS256"], audience=STATE)
    except jwt.PyJWTError:
        return home("web", "error")
    if error or not id_token:
        return home(s["to"], "cancel" if error == "access_denied" else "error")
    try:
        info = await check(id_token)
        nonce = jwt.decode(id_token, options={"verify_signature": False}).get("nonce", "")
        if not hmac.compare_digest(str(nonce), s["n"]):
            raise HTTPException(401, "invalid google token")
        user, new = await account(db, info)
    except (HTTPException, httpx.HTTPError, jwt.PyJWTError, ValueError):
        return home(s["to"], "error")
    now = time.time()
    for k in [k for k, v in READY.items() if v[3] < now]:
        READY.pop(k, None)
    code = secrets.token_urlsafe(32)
    READY[code] = (user, s["c"], new, now + 120)
    return home(s["to"], code)


class FinishIn(BaseModel):
    code: str
    verifier: str


@router.post("/finish")
async def finish(body: FinishIn, db: AsyncSession = Depends(get_db)):
    from .main import user_out
    got = READY.pop(body.code, None)
    if not got or got[3] < time.time() or not hmac.compare_digest(hashlib.sha256(body.verifier.encode()).hexdigest().encode(), got[1].lower().encode()):
        raise HTTPException(401, "expired")
    u = (await db.execute(text("SELECT * FROM users WHERE id = :u"), {"u": got[0]})).first()
    if not u:
        raise HTTPException(401, "expired")
    farms = [str(x.id) for x in (await db.execute(text("SELECT id FROM farms WHERE owner_id = :u"), {"u": u.id})).all()]
    return {"token": make_token(str(u.id), u.role), "user": user_out(u, farms), "isNew": got[2]}

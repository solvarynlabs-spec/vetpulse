"""VetPulse API — FastAPI. Run: uvicorn app.main:app --host 0.0.0.0 --port 8000"""
from __future__ import annotations

import asyncio
import contextlib
import datetime as dt
import json
import os
import random
import secrets
import time
import tempfile
from typing import Any

import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from . import assistant, billing, mailer, ml, photo_health, scales, share, stations, vision
from .core import SessionLocal, can_access_animal, check_password, current_user, get_db, hash_password, make_token, require_role, settings
from .ingest import ingest, packet_to_reading
from .sms import sms_audience
from .schema import create_schema
from .station import is_station
from .stations import store_station


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    await create_schema()
    async with SessionLocal() as db:  # idempotent schema upgrade for existing databases
        sql = open(os.path.join(os.path.dirname(__file__), "migrations.sql"), encoding="utf-8").read()
        for stmt in [x for x in sql.split(";") if "CREATE" in x or "ALTER" in x]:
            await db.execute(text(stmt))
        await db.commit()
    yield


app = FastAPI(title="VetPulse API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(scales.router)
app.include_router(stations.router)
app.include_router(share.router)
app.include_router(billing.router)
os.makedirs("firmware", exist_ok=True)
app.mount("/firmware", StaticFiles(directory="firmware"), name="firmware")  # OTA binaries: firmware/<model>/<version>.bin

CODES: dict[str, tuple[str, dt.datetime]] = {}  # email -> (code, expiry); use Redis in production


@app.get("/health")
async def health():
    return {"status": "ok", "time": dt.datetime.now(dt.UTC).isoformat()}


# ---------------- web app on the same address ----------------
WEB = os.path.join(os.path.dirname(os.path.dirname(__file__)), "web")  # output of `npx expo export -p web`


@app.middleware("http")
async def web_app(request: Request, call_next):
    """Page loads get the app, its own fetch() calls get the API: both can share one address."""
    path = request.url.path
    if request.method in ("GET", "HEAD") and os.path.isfile(os.path.join(WEB, "index.html")) and path not in ("/docs", "/openapi.json", "/billing/return"):
        f = os.path.realpath(os.path.join(WEB, path.lstrip("/")))
        if f.startswith(os.path.realpath(WEB) + os.sep) and os.path.isfile(f):
            return FileResponse(f, headers={"Cache-Control": "public, max-age=31536000, immutable"} if "/_expo/" in path or "/assets/" in path else {"Cache-Control": "no-cache"})
        if "text/html" in request.headers.get("accept", "") or (request.method == "HEAD" and path == "/"):  # the app's "am I online?" probe
            return FileResponse(os.path.join(WEB, "index.html"), headers={"Cache-Control": "no-cache"})
    return await call_next(request)


# ---------------- auth ----------------
HITS: dict[str, list[float]] = {}


def limit(key: str, most: int, seconds: int) -> None:
    """At most `most` calls per `seconds` for this key: the server is reachable from the Internet."""
    now = time.monotonic()
    if len(HITS) > 20000:
        HITS.clear()
    recent = [t for t in HITS.get(key, []) if now - t < seconds]
    if len(recent) >= most:
        raise HTTPException(429, "too many attempts")
    HITS[key] = [*recent, now]


def caller(req: Request) -> str:
    return req.headers.get("cf-connecting-ip") or (req.client.host if req.client else "?")


class RegisterIn(BaseModel):
    name: str = Field(min_length=3)
    email: EmailStr
    phone: str | None = None
    password: str = Field(min_length=8)
    role: str = Field(pattern="^(breeder|vet)$")


class LoginIn(BaseModel):
    email: EmailStr
    password: str


def user_out(u: Any, farm_ids: list[str]) -> dict[str, Any]:
    return {"id": str(u.id), "name": u.name, "email": u.email, "phone": u.phone, "role": u.role, "verified": u.verified,
            "clinic": u.clinic, "wilaya": u.wilaya, "farmIds": farm_ids, "createdAt": u.created_at.isoformat()}


@app.post("/auth/register", status_code=201)
async def register(body: RegisterIn, req: Request, db: AsyncSession = Depends(get_db)):
    limit(f"register:{caller(req)}", 20, 3600)
    if (await db.execute(text("SELECT 1 FROM users WHERE email = :e"), {"e": body.email})).first():
        raise HTTPException(409, "email exists")
    u = (await db.execute(text("INSERT INTO users (name, email, phone, role, password_hash) VALUES (:n, :e, :p, :r, :h) RETURNING *"),
                          {"n": body.name, "e": body.email, "p": body.phone, "r": body.role, "h": hash_password(body.password)})).first()
    await db.commit()
    return {"token": make_token(str(u.id), u.role), "user": user_out(u, [])}


@app.post("/auth/login")
async def login(body: LoginIn, req: Request, db: AsyncSession = Depends(get_db)):
    limit(f"login:{body.email.lower()}", 10, 900)
    limit(f"login:{caller(req)}", 40, 900)
    u = (await db.execute(text("SELECT * FROM users WHERE email = :e"), {"e": body.email})).first()
    if not u or not check_password(body.password, u.password_hash):
        raise HTTPException(401, "bad credentials")
    farms = [str(r.id) for r in (await db.execute(text("SELECT id FROM farms WHERE owner_id = :u"), {"u": u.id})).all()]
    return {"token": make_token(str(u.id), u.role), "user": user_out(u, farms)}


class GoogleIn(BaseModel):
    idToken: str


GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")


@app.post("/auth/google")
async def google_sign_in(body: GoogleIn, db: AsyncSession = Depends(get_db)):
    """'Continue with Google': the ID token is checked by Google (signature, expiry), then audience/issuer here."""
    allowed = {x.strip() for x in settings.google_client_ids.split(",") if x.strip()}
    if not allowed:
        raise HTTPException(503, "google sign-in not configured (GOOGLE_CLIENT_IDS)")
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": body.idToken})
    if r.status_code != 200:
        raise HTTPException(401, "invalid google token")
    info = r.json()
    if info.get("aud") not in allowed or info.get("iss") not in GOOGLE_ISSUERS or str(info.get("email_verified")).lower() != "true":
        raise HTTPException(401, "invalid google token")
    email = str(info["email"]).lower()
    u = (await db.execute(text("SELECT * FROM users WHERE email = :e"), {"e": email})).first()
    is_new = u is None
    if is_new:
        # no password: this account signs in with Google (a random, unusable hash fills the column)
        u = (await db.execute(text("INSERT INTO users (name, email, role, password_hash, verified) VALUES (:n, :e, 'breeder', :h, TRUE) RETURNING *"),
                              {"n": info.get("name") or email.split("@")[0], "e": email, "h": hash_password(secrets.token_urlsafe(32))})).first()
    elif not u.verified:
        u = (await db.execute(text("UPDATE users SET verified = TRUE WHERE id = :u RETURNING *"), {"u": u.id})).first()
    await db.commit()
    farms = [str(x.id) for x in (await db.execute(text("SELECT id FROM farms WHERE owner_id = :u"), {"u": u.id})).all()]
    return {"token": make_token(str(u.id), u.role), "user": user_out(u, farms), "isNew": is_new}


class RoleIn(BaseModel):
    role: str = Field(pattern="^(breeder|vet)$")


@app.put("/me/role")
async def set_my_role(body: RoleIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Role chosen after a first Google sign-in; the session is re-issued because the role is part of the token."""
    u = (await db.execute(text("UPDATE users SET role = :r WHERE id = :u RETURNING *"), {"r": body.role, "u": user["sub"]})).first()
    if not u:
        raise HTTPException(404, "user not found")
    await db.commit()
    farms = [str(x.id) for x in (await db.execute(text("SELECT id FROM farms WHERE owner_id = :u"), {"u": u.id})).all()]
    return {"token": make_token(str(u.id), u.role), "user": user_out(u, farms)}


class EmailIn(BaseModel):
    email: EmailStr


def new_code(email: str) -> str:
    code = f"{random.SystemRandom().randint(0, 999999):06d}"
    CODES[email] = (code, dt.datetime.now(dt.UTC) + dt.timedelta(minutes=15))
    return code


@app.post("/auth/send-code")
async def send_code(body: EmailIn, req: Request):
    limit(f"code:{body.email.lower()}", 3, 900)
    limit(f"code:{caller(req)}", 10, 900)
    code = new_code(body.email)
    try:
        sent = await mailer.send_code(body.email, code)
    except Exception as e:
        print(f"[VetPulse] e-mail to {body.email} failed: {e}", flush=True)
        raise HTTPException(502, "e-mail not sent") from e
    return {"sent": sent}


class ResetIn(BaseModel):
    email: EmailStr
    code: str
    password: str = Field(min_length=8)


@app.post("/auth/reset")
async def reset_password(body: ResetIn, db: AsyncSession = Depends(get_db)):
    """New password with the 6-digit code sent by /auth/send-code."""
    limit(f"reset:{body.email.lower()}", 5, 900)  # a 6-digit code must not be guessable
    c = CODES.get(body.email)
    if not c or c[0] != body.code or c[1] < dt.datetime.now(dt.UTC):
        raise HTTPException(400, "invalid code")
    r = await db.execute(text("UPDATE users SET password_hash = :h, verified = TRUE WHERE email = :e"), {"h": hash_password(body.password), "e": body.email})
    await db.commit()
    CODES.pop(body.email, None)
    if not r.rowcount:
        raise HTTPException(404, "unknown email")
    return {"ok": True}


@app.post("/auth/refresh")
async def refresh(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """A new 30-day session for an account that is still in use: alerts must not stop arriving after a while."""
    role = (await db.execute(text("SELECT role::text FROM users WHERE id = :u"), {"u": user["sub"]})).scalar()
    if not role:
        raise HTTPException(401, "unknown account")
    return {"token": make_token(user["sub"], role)}


class PushTokenIn(BaseModel):
    token: str


@app.post("/devices/push-token")
async def push_token(body: PushTokenIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    await db.execute(text("UPDATE users SET push_token = :t WHERE id = :u"), {"t": body.token, "u": user["sub"]})
    await db.commit()
    return {"ok": True}


# ---------------- farms & animals ----------------
@app.put("/farms/{farm_id}")
async def put_farm(farm_id: str, f: dict[str, Any], user=Depends(require_role("breeder", "admin")), db: AsyncSession = Depends(get_db)):
    if not (await db.execute(text("SELECT 1 FROM farms WHERE id = :f"), {"f": farm_id})).first():
        await billing.room(db, user, "farms")
    await db.execute(text("""
        INSERT INTO farms (id, owner_id, name, wilaya, commune, lat, lng, area_ha, species, buildings)
        VALUES (:id, :o, :n, :w, :c, :lat, :lng, :a, CAST(:s AS species[]), :b)
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, wilaya = EXCLUDED.wilaya, commune = EXCLUDED.commune, lat = EXCLUDED.lat,
          lng = EXCLUDED.lng, area_ha = EXCLUDED.area_ha, species = EXCLUDED.species, buildings = EXCLUDED.buildings
        WHERE farms.owner_id = :o
    """), {"id": farm_id, "o": user["sub"], "n": f["name"], "w": f["wilaya"], "c": f.get("commune"), "lat": f["lat"], "lng": f["lng"],
           "a": f.get("areaHa"), "s": f.get("types", []), "b": f.get("buildings", [])})
    # a second farm is shared with the same vets as the first one
    await db.execute(text("""INSERT INTO farm_vets (farm_id, vet_id) SELECT DISTINCT :f, fv.vet_id FROM farm_vets fv JOIN farms f ON f.id = fv.farm_id
        WHERE f.owner_id = :u AND EXISTS (SELECT 1 FROM farms x WHERE x.id = :f AND x.owner_id = :u) ON CONFLICT DO NOTHING"""), {"f": farm_id, "u": user["sub"]})
    await db.commit()
    return {"ok": True}


@app.get("/animals")
async def list_animals(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(text("""
        SELECT a.* FROM animals a JOIN farms f ON f.id = a.farm_id
        LEFT JOIN farm_vets fv ON fv.farm_id = f.id AND fv.vet_id = :u
        WHERE f.owner_id = :u OR fv.vet_id IS NOT NULL ORDER BY a.name
    """), {"u": user["sub"]})).mappings().all()
    return [dict(r) for r in rows]


@app.put("/animals/{animal_id}")
async def put_animal(animal_id: str, a: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    owns = (await db.execute(text("SELECT 1 FROM farms WHERE id = :f AND owner_id = :u"), {"f": a["farmId"], "u": user["sub"]})).first()
    exists = (await db.execute(text("SELECT 1 FROM animals WHERE id = :a"), {"a": animal_id})).first()
    # an existing animal: its owner or a vet they chose; a new one: the owner of the farm
    if not (await can_access_animal(db, user, animal_id) if exists else owns):
        raise HTTPException(403, "forbidden")
    if not exists:
        await billing.room(db, user, "animals")
    await db.execute(text("""
        INSERT INTO animals (id, farm_id, tag, name, species, breed, sex, birth_date, weight_kg, grp, photo_url, allergies, reproduction, doc, doc_by)
        VALUES (:id, :f, :tag, :n, :sp, :br, :sex, :bd, :w, :g, :ph, :al, CAST(:rp AS JSONB), CAST(:doc AS JSONB), :by)
        ON CONFLICT (id) DO UPDATE SET tag = EXCLUDED.tag, name = EXCLUDED.name, breed = EXCLUDED.breed, sex = EXCLUDED.sex, birth_date = EXCLUDED.birth_date,
          weight_kg = EXCLUDED.weight_kg, grp = EXCLUDED.grp, photo_url = EXCLUDED.photo_url, allergies = EXCLUDED.allergies, reproduction = EXCLUDED.reproduction,
          doc = EXCLUDED.doc, doc_by = EXCLUDED.doc_by
    """), {"id": animal_id, "f": a["farmId"], "tag": a["tag"], "n": a["name"], "sp": a["species"], "br": a["breed"], "sex": a["sex"],
           "bd": dt.date.fromisoformat(a["birthDate"][:10]), "w": a.get("weightKg"), "g": a.get("group"),
           "ph": a.get("photo") if str(a.get("photo", "")).startswith("http") else None, "al": a.get("allergies", []), "rp": json.dumps(a.get("reproduction", {})),
           "doc": share.animal_doc(a), "by": user["sub"]})
    await db.commit()
    return {"ok": True}


class ArchiveIn(BaseModel):
    archived: bool


@app.put("/animals/{animal_id}/archive")
async def archive(animal_id: str, body: ArchiveIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, animal_id):
        raise HTTPException(403, "forbidden")
    back = not body.archived and (await db.execute(text("SELECT archived FROM animals WHERE id = :a"), {"a": animal_id})).scalar()
    if back:
        await billing.room(db, user, "animals")
    await db.execute(text("UPDATE animals SET archived = :v WHERE id = :a"), {"v": body.archived, "a": animal_id})
    await db.commit()
    return {"ok": True}


@app.put("/animals/{animal_id}/thresholds")
async def set_thresholds(animal_id: str, th: dict[str, float], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, animal_id):
        raise HTTPException(403, "forbidden")
    await db.execute(text("UPDATE animals SET thresholds = CAST(:t AS JSONB) WHERE id = :a"), {"t": json.dumps(th), "a": animal_id})
    await db.commit()
    return {"ok": True}


@app.get("/animals/{animal_id}/telemetry")
async def telemetry(animal_id: str, hours: int = 24, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, animal_id):
        raise HTTPException(403, "forbidden")
    if hours <= 48:
        q = "SELECT ts, hr, temp_c, activity, pressure, lat, lng FROM telemetry WHERE animal_id = :a AND source = ANY(CAST(:src AS data_source[])) AND ts > now() - make_interval(hours => :h) ORDER BY ts"
    else:
        q = "SELECT bucket AS ts, hr, temp_c, activity FROM telemetry_hourly WHERE animal_id = :a AND source = ANY(CAST(:src AS data_source[])) AND bucket > now() - make_interval(hours => :h) ORDER BY bucket"
    return [dict(r) for r in (await db.execute(text(q), {"a": animal_id, "h": hours, "src": ml.SOURCES})).mappings().all()]


@app.get("/devices")
async def list_devices(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Devices worn by the user's own animals; the device keys never leave the server."""
    return [dict(r) for r in (await db.execute(text("""
        SELECT d.id, d.mac, d.name, d.model, d.firmware, d.sample_rate_hz, d.upload_every_sec, d.solar, d.last_seen, d.battery, a.id AS animal_id
        FROM devices d JOIN animals a ON a.device_id = d.id JOIN farms f ON f.id = a.farm_id WHERE f.owner_id = :u ORDER BY d.name
    """), {"u": user["sub"]})).mappings().all()]


@app.put("/devices/{device_id}")
async def put_device(device_id: str, d: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    await db.execute(text("""
        INSERT INTO devices (id, mac, name, model, firmware, sample_rate_hz, upload_every_sec, solar, battery, device_key)
        VALUES (:id, :mac, :n, :m, :fw, :hz, :up, :solar, :bt, :key)
        ON CONFLICT (id) DO UPDATE SET mac = EXCLUDED.mac, name = EXCLUDED.name, firmware = EXCLUDED.firmware,
          sample_rate_hz = EXCLUDED.sample_rate_hz, upload_every_sec = EXCLUDED.upload_every_sec, device_key = COALESCE(EXCLUDED.device_key, devices.device_key)
        WHERE devices.model <> 'VP-Station' OR devices.device_key IS NULL  -- a station registers itself: the app cannot overwrite it
    """), {"id": device_id, "mac": d.get("mac") or device_id, "n": d.get("name") or device_id, "m": d.get("model", "VP-Collar"), "fw": d.get("firmware", "?"),
           "hz": d.get("sampleRateHz", 125), "up": d.get("uploadEverySec", 10), "solar": bool(d.get("solar")), "bt": d.get("battery"), "key": d.get("deviceKey")})
    await db.commit()
    return {"ok": True}


class PairIn(BaseModel):
    animalId: str | None = None


@app.put("/devices/{device_id}/pair")
async def pair(device_id: str, body: PairIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    mine = (await db.execute(text("SELECT 1 FROM animals a JOIN farms f ON f.id = a.farm_id WHERE a.device_id = :d AND f.owner_id = :u"), {"d": device_id, "u": user["sub"]})).first()
    other = body.animalId and (await db.execute(text("SELECT device_id FROM animals WHERE id = :a"), {"a": body.animalId})).scalar()
    if body.animalId and not mine and not other:  # one more device; replacing the one this animal wears is not
        await billing.room(db, user, "devices")
    await db.execute(text("UPDATE animals SET device_id = NULL WHERE device_id = :d AND farm_id IN (SELECT id FROM farms WHERE owner_id = :u)"), {"d": device_id, "u": user["sub"]})
    if body.animalId:
        if not await can_access_animal(db, user, body.animalId):
            raise HTTPException(403, "forbidden")
        await db.execute(text("UPDATE animals SET device_id = :d WHERE id = :a"), {"d": device_id, "a": body.animalId})
    await db.commit()
    return {"ok": True}


# ---------------- telemetry over HTTP + JSON ----------------
@app.post("/ingest/{device}", status_code=202)
async def ingest_http(device: str, p: dict[str, Any], x_device_key: str | None = Header(None), db: AsyncSession = Depends(get_db)):
    """The station POSTs its JSON here every few seconds over Wi-Fi:
    {"hr":62,"tp":38.6,"ac":[x,y,z],"gy":[x,y,z],"fp":[4 loads %],"st":1200,"la":36.18,"lo":5.32,"bt":84,"fw":"1.5.0"}
    and an 8-second ECG strip once a minute: {"ecg":{"fs":125,"samples":[µV…]}}.
    Header X-Device-Key: the station's secret, set when it is provisioned from the app (first contact registers it)."""
    if not 2 <= len(device) <= 64 or not all(c.isalnum() or c in "-_:" for c in device):
        raise HTTPException(422, "bad device id")
    row = (await db.execute(text("""
        SELECT d.id, d.device_key, a.id AS animal_id FROM devices d LEFT JOIN animals a ON a.device_id = d.id
        WHERE lower(d.id) = lower(:k) OR lower(d.mac) = lower(:k) OR lower(d.name) = lower(:k)
    """), {"k": device})).first()
    if not row:
        # unknown station: register it so it can be paired from the app
        await db.execute(text("INSERT INTO devices (id, mac, name, model, firmware, device_key) VALUES (:k, :k, :k, 'VP-Collar', :fw, :key) ON CONFLICT DO NOTHING"),
                         {"k": device, "fw": str(p.get("fw", "?")), "key": x_device_key})
        await db.commit()
        return {"registered": True, "paired": False}
    if row.device_key and x_device_key != row.device_key:
        raise HTTPException(401, "bad device key")
    if is_station(p):  # full JSON of the ESP32-C3 station (same document as its /info page)
        await store_station(db, [str(row.animal_id)] if row.animal_id else [], str(row.id), p)
        return {"accepted": True, "paired": bool(row.animal_id), "uploadEverySec": 10}
    await db.execute(text("UPDATE devices SET last_seen = now(), battery = COALESCE(:b, battery), firmware = COALESCE(:fw, firmware) WHERE id = :d"),
                     {"b": p.get("bt"), "fw": p.get("fw"), "d": row.id})
    ecg = p.get("ecg")
    if row.animal_id and isinstance(ecg, dict) and isinstance(ecg.get("samples"), list):
        await db.execute(text("INSERT INTO ecg_blocks (ts, animal_id, fs_hz, samples) VALUES (now(), :a, :fs, :s)"),
                         {"a": row.animal_id, "fs": int(ecg.get("fs", 125)), "s": [int(v) for v in ecg["samples"][:4000]]})
    await db.commit()
    if row.animal_id and any(k in p for k in ("hr", "tp", "gy", "la")):
        await ingest(str(row.animal_id), packet_to_reading(p), str(row.id))
    return {"accepted": True, "paired": bool(row.animal_id), "uploadEverySec": 10}


@app.post("/animals/{animal_id}/station", status_code=202)
async def post_station(animal_id: str, p: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """The phone, on the same Wi-Fi as the station, reads its /info JSON and relays it here unchanged."""
    if not await can_access_animal(db, user, animal_id):
        raise HTTPException(403, "forbidden")
    if not is_station(p):
        raise HTTPException(422, "not a station document")
    dev = (await db.execute(text("SELECT d.id FROM animals a JOIN devices d ON d.id = a.device_id WHERE a.id = :a"), {"a": animal_id})).first()
    if not dev:
        raise HTTPException(409, "no station paired with this animal")
    return {"accepted": True, "stored": await store_station(db, [animal_id], str(dev.id), p)}


@app.get("/animals/{animal_id}/ecg/latest")
async def ecg_latest(animal_id: str, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Last 8-second ECG strip sent by the animal's station (null when none has arrived yet)."""
    if not await can_access_animal(db, user, animal_id):
        raise HTTPException(403, "forbidden")
    r = (await db.execute(text("SELECT ts, fs_hz, samples FROM ecg_blocks WHERE animal_id = :a ORDER BY ts DESC LIMIT 1"), {"a": animal_id})).first()
    return {"ts": r.ts.isoformat(), "fs": r.fs_hz, "samples": list(r.samples)} if r else None


@app.get("/telemetry/latest")
async def telemetry_latest(since: str | None = None, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Newest reading of every animal the user can see (the app polls this every few seconds)."""
    ts = dt.datetime.fromisoformat(since.replace("Z", "+00:00")) if since else dt.datetime.now(dt.UTC) - dt.timedelta(minutes=10)
    rows = (await db.execute(text("""
        SELECT DISTINCT ON (t.animal_id) t.animal_id, t.ts, t.hr, t.temp_c, t.activity, t.steps, t.accel, t.gyro, t.pressure, t.lat, t.lng, t.battery
        FROM telemetry t JOIN animals a ON a.id = t.animal_id JOIN farms f ON f.id = a.farm_id
        LEFT JOIN farm_vets fv ON fv.farm_id = f.id AND fv.vet_id = :u
        WHERE (f.owner_id = :u OR fv.vet_id IS NOT NULL) AND t.ts > :since AND t.source = 'real'
        ORDER BY t.animal_id, t.ts DESC
    """), {"u": user["sub"], "since": ts})).mappings().all()
    return [{"animalId": r["animal_id"], "reading": {"t": int(r["ts"].timestamp() * 1000), "hr": r["hr"], "temp": r["temp_c"], "activity": r["activity"], "steps": r["steps"],
             "accel": r["accel"], "gyro": r["gyro"], "pressure": r["pressure"], "lat": r["lat"], "lng": r["lng"], "battery": r["battery"]}} for r in rows]


# ---------------- telemetry from the app (phone gateway) ----------------
class TelemetryIn(BaseModel):
    animal_id: str
    hr: int | None = None
    temp_c: float | None = None
    activity: int | None = None
    steps: int | None = None
    accel: list[float] | None = None
    gyro: list[float] | None = None
    pressure: list[float] | None = None
    lat: float | None = None
    lng: float | None = None
    battery: int | None = None


@app.post("/telemetry", status_code=202)
async def post_telemetry(body: TelemetryIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, body.animal_id):
        raise HTTPException(403, "forbidden")
    await ingest(body.animal_id, body.model_dump())
    return {"accepted": True}




# ---------------- clinical ----------------
@app.put("/consultations/{cid}")
async def put_consultation(cid: str, c: dict[str, Any], user=Depends(require_role("vet")), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, c["animalId"]):
        raise HTTPException(403, "forbidden")
    await db.execute(text("""
        INSERT INTO consultations (id, animal_id, vet_id, date, reason, diagnosis, notes, prescriptions, status, remote)
        VALUES (:id, :a, :v, :d, :r, :dg, :n, CAST(:p AS JSONB), :s, :rm)
        ON CONFLICT (id) DO UPDATE SET diagnosis = EXCLUDED.diagnosis, notes = EXCLUDED.notes, prescriptions = EXCLUDED.prescriptions, status = EXCLUDED.status
    """), {"id": cid, "a": c["animalId"], "v": user["sub"], "d": dt.datetime.fromisoformat(c["date"].replace("Z", "+00:00")), "r": c["reason"],
           "dg": c.get("diagnosis"), "n": c.get("notes"), "p": json.dumps(c.get("prescriptions", [])), "s": c.get("status", "done"), "rm": c.get("remote", False)})
    await db.commit()
    return {"ok": True}


@app.put("/appointments/{aid}")
async def put_appointment(aid: str, a: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, a["animalId"]):
        raise HTTPException(403, "forbidden")
    await db.execute(text("""
        INSERT INTO appointments (id, animal_id, vet_id, farm_id, date, reason, status) VALUES (:id, :a, :v, :f, :d, :r, :s)
        ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date, reason = EXCLUDED.reason, status = EXCLUDED.status
    """), {"id": aid, "a": a["animalId"], "v": a.get("vetId") or None, "f": a["farmId"], "d": dt.datetime.fromisoformat(a["date"].replace("Z", "+00:00")),
           "r": a["reason"], "s": a.get("status", "planned")})
    await db.commit()
    return {"ok": True}


@app.post("/support/tickets", status_code=201)
async def support_ticket(t: dict[str, Any], user=Depends(current_user)):
    return {"ok": True, "id": t.get("id")}


# ---------------- AI ----------------
class ChatIn(BaseModel):
    message: str
    lang: str = "fr"
    animal: dict[str, Any] | None = None
    latest: dict[str, Any] | None = None
    thresholds: dict[str, Any] | None = None


# ---------------------------------------------------------------- SMS, fires, finance, souk, epidemic, vets
class SmsIn(BaseModel):
    enabled: bool
    phone: str = ""
    criticalOnly: bool = True


@app.put("/me/sms")
async def set_sms(body: SmsIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    phone = "".join(c for c in body.phone if c.isdigit() or c == "+")
    if body.enabled and len(phone) < 9:
        raise HTTPException(422, "phone required")
    await db.execute(text("UPDATE users SET sms_phone = :p, sms_enabled = :e, sms_critical_only = :c WHERE id = :u"),
                     {"p": phone or None, "e": body.enabled, "c": body.criticalOnly, "u": user["sub"]})
    await db.commit()
    return {"ok": True}


@app.post("/fires", status_code=201)
async def post_fire(f: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    owns = (await db.execute(text("""SELECT 1 FROM farms f LEFT JOIN farm_vets fv ON fv.farm_id = f.id AND fv.vet_id = :u
        WHERE f.id = :f AND (f.owner_id = :u OR fv.vet_id IS NOT NULL)"""), {"f": f["farmId"], "u": user["sub"]})).first()
    if not owns:
        raise HTTPException(403, "forbidden")
    await db.execute(text("""
        INSERT INTO fires (id, farm_id, ts, lat, lng, source, score, active) VALUES (:id, :f, :ts, :lat, :lng, :src, :sc, :a)
        ON CONFLICT (id) DO UPDATE SET active = EXCLUDED.active
    """), {"id": f["id"], "f": f["farmId"], "ts": dt.datetime.fromisoformat(f["date"].replace("Z", "+00:00")), "lat": f["lat"], "lng": f["lng"],
           "src": f.get("source", "manual"), "sc": f.get("score"), "a": bool(f.get("active", True))})
    farm = (await db.execute(text("SELECT name, owner_id FROM farms WHERE id = :f"), {"f": f["farmId"]})).first()
    vets = {str(r.vet_id) for r in (await db.execute(text("SELECT vet_id FROM farm_vets WHERE farm_id = :f"), {"f": f["farmId"]})).all()}
    await sms_audience(db, {str(farm.owner_id)} | vets, f"VetPulse: FEU signale - {farm.name}. Position https://maps.google.com/?q={f['lat']:.5f},{f['lng']:.5f} . Protection civile: 14", True)
    await db.commit()
    return {"ok": True}


@app.put("/finance/{eid}")
async def put_finance(eid: str, e: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    owns = (await db.execute(text("SELECT 1 FROM farms WHERE id = :f AND owner_id = :u"), {"f": e["farmId"], "u": user["sub"]})).first()
    if not owns:
        raise HTTPException(403, "forbidden")
    await db.execute(text("""
        INSERT INTO finance (id, farm_id, ts, kind, category, amount, qty, unit, note) VALUES (:id, :f, :ts, :k, :c, :a, :q, :un, :n)
        ON CONFLICT (id) DO UPDATE SET kind = EXCLUDED.kind, category = EXCLUDED.category, amount = EXCLUDED.amount, qty = EXCLUDED.qty, note = EXCLUDED.note
    """), {"id": eid, "f": e["farmId"], "ts": dt.datetime.fromisoformat(e["date"].replace("Z", "+00:00")), "k": e["kind"], "c": e["category"],
           "a": e["amount"], "q": e.get("qty"), "un": e.get("unit"), "n": e.get("note")})
    await db.commit()
    return {"ok": True}


@app.post("/souk/prices", status_code=201)
async def post_souk(sp: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    await db.execute(text("INSERT INTO souk_prices (id, ts, wilaya, species, category, price, by_user) VALUES (:id, now(), :w, CAST(:s AS species), :c, :p, :u) ON CONFLICT DO NOTHING"),
                     {"id": sp["id"], "w": sp["wilaya"], "s": sp["species"], "c": sp["category"], "p": sp["price"], "u": user["sub"]})
    await db.commit()
    return {"ok": True}


@app.get("/souk/prices")
async def get_souk(days: int = 30, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(text("SELECT id, ts, wilaya, species::text AS species, category, price FROM souk_prices WHERE ts > now() - make_interval(days => :d) ORDER BY ts DESC LIMIT 2000"), {"d": days})).mappings().all()
    return [{"id": r["id"], "date": r["ts"].isoformat(), "wilaya": r["wilaya"], "species": r["species"], "category": r["category"], "price": float(r["price"])} for r in rows]


@app.get("/epidemic")
async def epidemic(days: int = 7, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Fever / critical health alerts per wilaya, across all farms (anonymised: counts only)."""
    rows = (await db.execute(text("""
        SELECT f.wilaya, count(*) AS cases, count(DISTINCT f.id) AS farms, count(*) FILTER (WHERE al.level = 'critical') AS critical
        FROM alerts al JOIN animals a ON a.id = al.animal_id JOIN farms f ON f.id = a.farm_id
        WHERE al.ts > now() - make_interval(days => :d) AND al.param IN ('temp', 'hr') AND al.level <> 'normal' AND al.source = 'real'
        GROUP BY f.wilaya ORDER BY cases DESC
    """), {"d": days})).mappings().all()
    return [dict(r) for r in rows]


@app.get("/vets")
async def vets(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(text("SELECT id, name, phone, clinic, wilaya FROM users WHERE role = 'vet' ORDER BY wilaya, name"))).mappings().all()
    return [dict(r) for r in rows]


@app.post("/assistant/transcribe", dependencies=[billing.paid("ai")])
async def assistant_transcribe(file: UploadFile = File(...), lang: str | None = Form(None), user=Depends(current_user)):
    try:
        return {"text": await assistant.transcribe(await file.read(), file.filename or "voice.m4a", lang)}
    except assistant.AssistantUnavailable as e:
        raise HTTPException(503, str(e)) from e


@app.post("/assistant/chat", dependencies=[billing.paid("ai")])
async def assistant_chat(body: ChatIn, user=Depends(current_user)):
    try:
        reply, engine = await assistant.chat(body.message, body.lang, body.animal, body.latest, body.thresholds)
    except assistant.AssistantUnavailable as e:
        raise HTTPException(503, str(e)) from e
    return {"reply": reply, "engine": engine}


@app.get("/ai/analyze/{animal_id}", dependencies=[billing.paid("ai")])
async def ai_analyze(animal_id: str, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not await can_access_animal(db, user, animal_id):
        raise HTTPException(403, "forbidden")
    try:
        return await ml.analyze(db, animal_id)
    except ValueError as e:
        raise HTTPException(404, str(e)) from e


@app.post("/cv/analyze", dependencies=[billing.paid("vision")])
async def cv_analyze(file: UploadFile = File(...), animal_id: str | None = Form(None), user=Depends(current_user)):
    suffix = os.path.splitext(file.filename or "x.jpg")[1]
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await file.read())
        path = tmp.name
    try:
        kind = "video" if suffix.lower() in (".mp4", ".mov", ".m4v", ".webm", ".3gp") else "photo"
        result = await asyncio.to_thread(vision.analyze, path, kind)
    except ImportError:  # light server without YOLO: the app analyses the photo itself
        result = None
    finally:
        os.unlink(path)
    if result is None:
        raise HTTPException(503, "no vision model loaded")  # the app then shows its labelled demo output
    return result


@app.post("/cv/health", dependencies=[billing.paid("vision")])
async def cv_health(file: UploadFile = File(...), lang: str = Form("fr"), species: str | None = Form(None), user=Depends(current_user)):
    """Visible signs of disease on a photo: hypotheses for the veterinarian, never a diagnosis."""
    data = await file.read(12_000_001)
    if len(data) > 12_000_000:
        raise HTTPException(413, "photo too big")
    limit(f"photo:{user['sub']}", 30, 3600)  # paid or limited service behind
    limit("photo:all", 400, 86400)
    try:
        return await photo_health.examine(data, lang, species if species in ("cattle", "sheep", "goat", "horse") else None)
    except ValueError as e:
        raise HTTPException(400, "not an image") from e
    except photo_health.PhotoUnavailable as e:
        raise HTTPException(503, str(e)) from e

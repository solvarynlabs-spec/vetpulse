"""Water-bowl scales: device ingest (per-device secret) and owner-only read endpoints.

Chain: load cell -> HX711 -> ESP32 -> Wi-Fi -> POST /scales/ingest -> this module -> app.
- Each scale has its own secret, generated here and returned ONCE to the provisioning script
  (tools/provision_scale.py), which writes it into the firmware's secrets.h (git-ignored).
  Only a SHA-256 hash is stored; no endpoint ever returns it again, and the app never shows it.
- (scale_id, measurement_id) is unique, so a measurement resent after a lost reply is stored once.
- A user only sees the scales they own, and can only attach a scale to an animal of their own farms.
- Readings of a simulated scale are stored with source='sim' (decided by the server from the
  scale record, not by the payload), so they are never mixed with a real scale's history.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import math
import re
import secrets
import time
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from . import water
from . import billing
from .core import current_user, get_db

router = APIRouter(prefix="/scales", tags=["scales"])

OFFLINE_AFTER_S = 120       # firmware sends every 15 s by default: 2 minutes of silence = offline
MAX_BATCH = 60
MIN_G, MAX_G = -2000.0, 100000.0
MAX_AGE_MS = 7 * 24 * 3600 * 1000
ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")


def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


# ---------------- provisioning (owner, via tools/provision_scale.py — not used by the app UI) ----------------
class CreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    simulated: bool = False


@router.post("", status_code=201)
async def create_scale(body: CreateIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not body.simulated:
        await billing.room(db, user, "devices")
    sid = ("sim-" if body.simulated else "scale-") + secrets.token_hex(4)
    secret = secrets.token_urlsafe(32)
    await db.execute(text("INSERT INTO scales (id, owner_id, name, secret_hash, simulated) VALUES (:i, :o, :n, :h, :s)"),
                     {"i": sid, "o": user["sub"], "n": body.name, "h": _hash(secret), "s": body.simulated})
    await db.commit()
    return {"id": sid, "secret": secret, "note": "Shown once. Put it in the device's secrets.h; it cannot be read back."}


# ---------------- device ingest ----------------
class IngestIn(BaseModel):
    device_id: str | None = None
    fw: str | None = Field(default=None, max_length=32)
    measurements: list[dict[str, Any]]


def _check(m: dict[str, Any], now_ms: int) -> tuple[str | None, float | None, int | None, str | None]:
    mid = m.get("measurement_id")
    if not isinstance(mid, str) or not ID_RE.match(mid):
        return None, None, None, "bad measurement_id"
    g = m.get("grams")
    if isinstance(g, bool) or not isinstance(g, (int, float)) or not math.isfinite(g) or not MIN_G <= g <= MAX_G:
        return mid, None, None, "bad grams"
    ts = m.get("ts")  # epoch ms, only when the device clock is synced (NTP)
    if isinstance(ts, (int, float)) and not isinstance(ts, bool) and now_ms - MAX_AGE_MS <= ts <= now_ms + 5 * 60_000:
        return mid, float(g), int(ts), None
    age = m.get("age_ms")  # otherwise: how long ago it was measured, from the device's uptime clock
    if isinstance(age, (int, float)) and not isinstance(age, bool) and 0 <= age <= MAX_AGE_MS:
        return mid, float(g), now_ms - int(age), None
    return mid, float(g), now_ms, None


@router.post("/ingest")
async def ingest(body: IngestIn, x_device_id: str = Header(...), x_device_secret: str = Header(...), db: AsyncSession = Depends(get_db)):
    row = (await db.execute(text("SELECT id, secret_hash, simulated FROM scales WHERE id = :i"), {"i": x_device_id})).mappings().first()
    # same answer for an unknown device and a wrong secret
    if not row or not hmac.compare_digest(row["secret_hash"], _hash(x_device_secret)):
        raise HTTPException(401, "unauthorized device")
    if body.device_id and body.device_id != x_device_id:
        raise HTTPException(400, "device_id does not match X-Device-Id")
    if len(body.measurements) > MAX_BATCH:
        raise HTTPException(413, f"at most {MAX_BATCH} measurements per request")
    now_ms = int(time.time() * 1000)
    source = "sim" if row["simulated"] else "real"
    accepted, duplicate, rejected = [], [], []
    latest: tuple[int, float] | None = None
    for m in body.measurements:
        mid, g, ts, err = _check(m if isinstance(m, dict) else {}, now_ms)
        if err:
            rejected.append({"measurement_id": mid, "reason": err})
            continue
        res = await db.execute(text("""
            INSERT INTO scale_readings (scale_id, measurement_id, ts, grams, source)
            VALUES (:s, :m, to_timestamp(:t / 1000.0), :g, :src) ON CONFLICT (scale_id, measurement_id) DO NOTHING
        """), {"s": x_device_id, "m": mid, "t": ts, "g": g, "src": source})
        (accepted if res.rowcount else duplicate).append(mid)
        if res.rowcount and (latest is None or ts >= latest[0]):
            latest = (ts, g)
    await db.execute(text("""
        UPDATE scales SET last_seen = now(), firmware = COALESCE(:fw, firmware),
          last_grams = CASE WHEN CAST(:g AS REAL) IS NULL THEN last_grams ELSE :g END WHERE id = :i
    """), {"fw": body.fw, "g": latest[1] if latest else None, "i": x_device_id})
    await db.commit()
    # the device drops accepted, duplicate and rejected ids from its queue: none of them can succeed later
    return {"accepted": accepted, "duplicate": duplicate, "rejected": rejected, "sendEverySec": 15}


# ---------------- owner endpoints (used by the app) ----------------
def _out(r: Any) -> dict[str, Any]:
    seen = r["last_seen"]
    return {
        "id": r["id"], "name": r["name"], "animalId": r["animal_id"], "animalName": r["animal_name"], "simulated": r["simulated"],
        "firmware": r["firmware"], "lastSeen": seen.isoformat() if seen else None, "lastGrams": r["last_grams"],
        "online": bool(seen and (dt.datetime.now(dt.UTC) - seen).total_seconds() < OFFLINE_AFTER_S), "offlineAfterSec": OFFLINE_AFTER_S,
    }


Q_MINE = """SELECT s.id, s.name, s.animal_id, s.simulated, s.firmware, s.last_seen, s.last_grams, a.name AS animal_name
            FROM scales s LEFT JOIN animals a ON a.id = s.animal_id WHERE s.owner_id = :u"""


async def _mine(db: AsyncSession, user: dict[str, Any], sid: str) -> Any:
    r = (await db.execute(text(Q_MINE + " AND s.id = :i"), {"u": user["sub"], "i": sid})).mappings().first()
    if not r:
        raise HTTPException(404, "scale not found")  # also for someone else's scale: do not reveal it exists
    return r


@router.get("")
async def list_scales(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    return [_out(r) for r in (await db.execute(text(Q_MINE + " ORDER BY s.simulated, s.name"), {"u": user["sub"]})).mappings().all()]


class AttachIn(BaseModel):
    animalId: str | None = None


@router.put("/{sid}/animal")
async def attach(sid: str, body: AttachIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    await _mine(db, user, sid)
    if body.animalId:
        ok = (await db.execute(text("SELECT 1 FROM animals a JOIN farms f ON f.id = a.farm_id WHERE a.id = :a AND f.owner_id = :u"),
                               {"a": body.animalId, "u": user["sub"]})).first()
        if not ok:
            raise HTTPException(404, "animal not found")
    await db.execute(text("UPDATE scales SET animal_id = :a WHERE id = :i"), {"a": body.animalId, "i": sid})
    await db.commit()
    return _out(await _mine(db, user, sid))


def _downsample(points: list[tuple[int, float]], n: int = 360) -> list[dict[str, float]]:
    if len(points) <= n:
        return [{"t": t, "g": g} for t, g in points]
    step = len(points) / n
    return [{"t": points[int(i * step)][0], "g": points[int(i * step)][1]} for i in range(n)] + [{"t": points[-1][0], "g": points[-1][1]}]


@router.get("/{sid}/water")
async def water_view(sid: str, days: int = 7, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    days = max(1, min(days, 31))
    s = await _mine(db, user, sid)
    rows = (await db.execute(text("""
        SELECT (extract(epoch FROM ts) * 1000)::bigint AS t, grams FROM scale_readings
        WHERE scale_id = :i AND ts > now() - make_interval(days => :d, hours => 6) ORDER BY ts
    """), {"i": sid, "d": days})).all()
    pts = [(int(t), float(g)) for t, g in rows]
    now_ms = int(time.time() * 1000)
    day_ms = 24 * 3600 * 1000
    summ = water.summary(pts, now_ms)
    allev = water.analyze(pts).events
    history = []
    for k in range(days):  # day k = [now - (k+1) days, now - k days)
        lo, hi = now_ms - (k + 1) * day_ms, now_ms - k * day_ms
        ev = [e for e in allev if lo <= e["at"] < hi]
        history.append({"from": lo, "to": hi, "dropG": round(-sum(e["deltaG"] for e in ev if e["type"] == "drop"), 1),
                        "refills": sum(1 for e in ev if e["type"] == "refill"), "removals": sum(1 for e in ev if e["type"] == "removed"),
                        "readings": sum(1 for t, _ in pts if lo <= t < hi)})
    last24 = [p for p in pts if p[0] >= now_ms - day_ms]
    return {"scale": _out(s), "source": "sim" if s["simulated"] else "real", "points": _downsample(last24), "summary": summ, "history": history}

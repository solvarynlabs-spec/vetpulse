"""Remote link with the measurement station: ESP32-C3 -> HTTPS -> this server -> app, from any network.

- The station draws its code (VP-XXXXXXXX, 40 random bits, shown on its OLED) and its key on first boot.
  Its first push registers both; only a SHA-256 hash of the key is kept. A later push needs the same key.
- The code is what gives access: a signed-in user who read it on the OLED can follow the station.
- The live document (last JSON, 10 s of ECG, last photo) stays in memory; readings go to the database every
  10 s and an 8 s ECG strip every minute, so the history and the alerts work with the app closed.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import time
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .core import current_user, get_db
from .ingest import ingest
from .station import is_station, station_ecg, station_to_reading

router = APIRouter(prefix="/stations", tags=["stations"])

CODE_RE = re.compile(r"^VP-[A-Z2-9]{8}$")
MAX_JSON, MAX_PHOTO = 64_000, 40_000
KEEP_ECG_S, STORE_ECG_S = 10, 8
STORE_EVERY_S, STORE_ECG_EVERY_S = 10, 60
MAX_LIVE = 200


@dataclass
class Live:
    doc: dict[str, Any] = field(default_factory=dict)  # last JSON, without its ecg_mv
    at: float = 0.0
    ecg: list[float] = field(default_factory=list)
    end: int = 0
    fs: int = 250
    peaks: list[int] = field(default_factory=list)     # sample indexes
    photo: bytes = b""
    photo_n: int = 0
    photo_at: float = 0.0
    tare: bool = False
    stored_at: float = 0.0
    ecg_stored_at: float = 0.0
    net: str = ""       # public address the station pushes from
    ip: str = ""        # its address on the farm Wi-Fi (recent firmware)


LIVE: dict[str, Live] = {}


def _net(req: Request) -> str:
    return req.headers.get("cf-connecting-ip") or (req.client.host if req.client else "")


def _live(code: str) -> Live:
    if code not in LIVE and len(LIVE) >= MAX_LIVE:
        LIVE.pop(min(LIVE, key=lambda k: LIVE[k].at))
    return LIVE.setdefault(code, Live())


def absorb(v: Live, p: dict[str, Any], now: float) -> None:
    """Stores the document and joins its ECG window to the strip already held (pure: no I/O)."""
    ad = p["sensors"].get("ad8232") or {}
    rec = ad.get("recording") or {}
    mv = rec.get("ecg_mv") if isinstance(rec.get("ecg_mv"), list) else []
    end = int(rec.get("ecg_last_index") or 0)
    fs = int(rec.get("sample_rate_hz") or 250)
    if ad.get("signal_quality") != "good":
        v.ecg, v.peaks = [], []
    else:
        fresh = end - v.end
        if v.ecg and fs == v.fs and 0 <= fresh <= len(mv):
            v.ecg = (v.ecg + mv[len(mv) - fresh:])[-fs * KEEP_ECG_S:]
        else:  # first window, reboot or hole: never draw a false continuity
            v.ecg, v.peaks = list(mv), []
        first = end - len(v.ecg)
        got = {round(ms * fs / 1000) for ms in rec.get("r_peaks_ms") or [] if isinstance(ms, (int, float))}
        v.peaks = sorted(k for k in {*v.peaks, *got} if first <= k < end)
    v.end, v.fs, v.at = end, fs, now
    v.doc = {**p, "sensors": {**p["sensors"], "ad8232": {**ad, "recording": {k: x for k, x in rec.items() if k != "ecg_mv"}}}}


def with_ecg(v: Live, ecg: list[float]) -> dict[str, Any]:
    ad = v.doc["sensors"]["ad8232"]
    rec = {**ad.get("recording", {}), "samples": len(ecg), "ecg_mv": ecg, "r_peaks_ms": [k * 1000 / v.fs for k in v.peaks]}
    return {**v.doc, "sensors": {**v.doc["sensors"], "ad8232": {**ad, "recording": rec}}}


async def store_station(db: AsyncSession, animal_ids: list[str], device_id: str, p: dict[str, Any]) -> bool:
    r = station_to_reading(p)
    await db.execute(text("UPDATE devices SET last_seen = now(), battery = COALESCE(:b, battery) WHERE id = :d"), {"b": r["battery"], "d": device_id})
    ecg = station_ecg(p)
    for a in animal_ids if ecg else []:
        await db.execute(text("INSERT INTO ecg_blocks (ts, animal_id, fs_hz, samples) VALUES (now(), :a, :fs, :s)"), {"a": a, "fs": ecg[0], "s": ecg[1]})
    await db.commit()
    measured = r["hr"] is not None or r["temp_c"] is not None
    for a in animal_ids if measured else []:  # nothing is stored for an empty plate
        await ingest(a, r, device_id)
    return bool(animal_ids and measured)


async def _body(req: Request, limit: int) -> bytes:
    if int(req.headers.get("content-length") or 0) > limit:
        raise HTTPException(413, "too large")
    out = b""
    async for chunk in req.stream():
        out += chunk
        if len(out) > limit:
            raise HTTPException(413, "too large")
    return out


async def _device(db: AsyncSession, code: str, key: str, fw: str) -> None:
    if not CODE_RE.match(code) or len(key) < 16:
        raise HTTPException(422, "bad station code or key")
    h = hashlib.sha256(key.encode()).hexdigest()
    await db.execute(text("""INSERT INTO devices (id, mac, name, model, firmware, sample_rate_hz, device_key)
        VALUES (:c, :c, 'Station VetPulse', 'VP-Station', :fw, 250, :k) ON CONFLICT (id) DO NOTHING"""), {"c": code, "fw": fw[:32], "k": h})
    await db.commit()
    known = (await db.execute(text("SELECT device_key FROM devices WHERE id = :c"), {"c": code})).scalar()
    if not known or not hmac.compare_digest(known, h):
        raise HTTPException(401, "bad station key")


# ---------------- station side ----------------
@router.post("/{code}/push")
async def push(code: str, req: Request, x_device_key: str = Header(...), db: AsyncSession = Depends(get_db)):
    """Same JSON as the station's own /info page."""
    raw = await _body(req, MAX_JSON)
    try:
        p = json.loads(raw)
    except ValueError as e:
        raise HTTPException(422, "bad json") from e
    if not isinstance(p, dict) or not is_station(p):
        raise HTTPException(422, "not a station document")
    await _device(db, code, x_device_key, str(p.get("device", "c3")))
    now = time.time()
    v = _live(code)
    absorb(v, p, now)
    v.net, v.ip = _net(req), req.headers.get("x-local-ip", "")[:40]
    animals = [str(x) for x in (await db.execute(text("SELECT id FROM animals WHERE device_id = :c"), {"c": code})).scalars().all()]
    if now - v.stored_at >= STORE_EVERY_S:
        v.stored_at = now
        need = v.fs * STORE_ECG_S
        strip = len(v.ecg) >= need and now - v.ecg_stored_at >= STORE_ECG_EVERY_S and bool(animals)
        if strip:
            v.ecg_stored_at = now
        await store_station(db, animals, code, with_ecg(v, v.ecg[-need:] if strip else []))
    tare, v.tare = v.tare, False
    return {"ok": True, "paired": bool(animals), "tare": tare}


@router.post("/{code}/photo")
async def push_photo(code: str, req: Request, x_device_key: str = Header(...), db: AsyncSession = Depends(get_db)):
    jpg = await _body(req, MAX_PHOTO)
    if jpg[:2] != b"\xff\xd8":
        raise HTTPException(422, "not a jpeg")
    await _device(db, code, x_device_key, "c3")
    v = _live(code)
    v.photo, v.photo_n, v.photo_at = jpg, v.photo_n + 1, time.time()
    return {"ok": True}


# ---------------- app side ----------------
async def _known(db: AsyncSession, code: str) -> None:
    ok = CODE_RE.match(code) and (await db.execute(text("SELECT 1 FROM devices WHERE id = :c AND model = 'VP-Station'"), {"c": code})).first()
    if not ok:
        raise HTTPException(404, "unknown station")


@router.get("/nearby")
async def nearby(ip: str, req: Request, user=Depends(current_user)):
    """An iPhone cannot open http://<ip> from the site: the station at this address is found here, among those that
    push from the same Internet box as the phone. The app then shows the code, to be compared with the screen."""
    net, now = _net(req), time.time()
    here = [(c, v) for c, v in LIVE.items() if net and v.net == net and now - v.at < 20]
    exact = [c for c, v in here if v.ip == ip]
    found = exact or [c for c, v in here if not v.ip]
    if len(found) != 1:
        raise HTTPException(404, "no station at this address")
    return {"code": found[0], "exact": bool(exact)}


@router.get("/{code}/live")
async def live(code: str, after: int = 0, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Last document; its ecg_mv only holds the samples that follow index `after` (all the strip when there is a hole)."""
    await _known(db, code)
    v = LIVE.get(code)
    if not v or not v.doc:
        return {"ageMs": None, "photo": 0, "station": None}
    fresh = v.end - after
    ecg = v.ecg[len(v.ecg) - fresh:] if 0 <= fresh <= len(v.ecg) else v.ecg
    return {"ageMs": round((time.time() - v.at) * 1000), "photo": v.photo_n, "station": with_ecg(v, ecg)}


@router.get("/{code}/photo")
async def photo(code: str, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    await _known(db, code)
    v = LIVE.get(code)
    if not v or not v.photo:
        raise HTTPException(404, "no photo")
    return {"n": v.photo_n, "jpeg": base64.b64encode(v.photo).decode()}


@router.post("/{code}/tare")
async def tare(code: str, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """The station zeroes its pressure sensors at its next push (about 2 s later)."""
    await _known(db, code)
    v = LIVE.get(code)
    if not v or time.time() - v.at > 15:
        raise HTTPException(409, "station offline")
    v.tare = True
    return {"ok": True}

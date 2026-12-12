"""Telemetry ingestion (stations POST their JSON over HTTP): store, evaluate thresholds, push / SMS alerts."""
from __future__ import annotations

import datetime as dt
import math
from typing import Any

from sqlalchemy import text

from .core import SessionLocal
from .push import send_push
from .sms import sms_audience

# Adult resting references (same table as the mobile app, src/data/physiology.ts)
REF = {
    "cattle": {"hr": (48, 84), "temp": (38.0, 39.3)},
    "sheep": {"hr": (70, 90), "temp": (38.5, 39.9)},
    "goat": {"hr": (70, 90), "temp": (38.5, 39.7)},
    "horse": {"hr": (28, 44), "temp": (37.5, 38.5)},
    "other": {"hr": (50, 100), "temp": (38.0, 39.5)},
}


def thresholds(species: str, override: dict | None) -> dict[str, float]:
    r = REF.get(species, REF["other"])
    th = {"hrMin": r["hr"][0], "hrMax": r["hr"][1], "tempMin": r["temp"][0], "tempMax": r["temp"][1], "asymmetryMax": 12}
    th.update(override or {})
    return th


def haversine(a: float, b: float, c: float, d: float) -> float:
    rad = math.radians
    x = math.sin(rad(c - a) / 2) ** 2 + math.cos(rad(a)) * math.cos(rad(c)) * math.sin(rad(d - b) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(x))


def evaluate(r: dict[str, Any], th: dict[str, float], fences: list[Any]) -> list[dict[str, Any]]:
    out = []
    t = r.get("temp_c")
    hr = r.get("hr")
    if t is not None and t > th["tempMax"]:
        out.append({"level": "critical" if t >= th["tempMax"] + 0.6 else "watch", "param": "temp", "value": f"{t:.1f} °C",
                    "message": f"alert.msg.tempHigh|{{\"v\":\"{t:.1f}\"}}", "evidence": f"alert.ev.temp|{{\"v\":\"{t:.1f}\",\"max\":{th['tempMax']}}}", "action": "alert.act.fever"})
    if hr is not None and hr > th["hrMax"]:
        out.append({"level": "critical" if hr > th["hrMax"] * 1.25 else "watch", "param": "hr", "value": f"{hr} bpm",
                    "message": f"alert.msg.hrHigh|{{\"v\":{hr}}}", "evidence": f"alert.ev.hr|{{\"v\":{hr},\"max\":{th['hrMax']}}}", "action": "alert.act.cardiac"})
    p = r.get("pressure")
    if p and len(p) == 4:
        asym = abs(p[2] - p[3]) + abs(p[0] - p[1])
        if asym > th["asymmetryMax"]:
            out.append({"level": "watch", "param": "gait", "value": f"{asym:.1f} %", "message": "alert.msg.gait", "evidence": f"alert.ev.gait|{{\"v\":\"{asym:.1f}\",\"max\":{th['asymmetryMax']}}}", "action": "alert.act.hoof"})
    if r.get("lat") is not None:
        for g in fences:
            d = haversine(g.lat, g.lng, r["lat"], r["lng"])
            if d > g.radius_m:
                out.append({"level": "critical" if d > g.radius_m * 1.3 else "watch", "param": "geofence", "value": f"{round(d - g.radius_m)} m",
                            "message": f"alert.msg.fence|{{\"z\":\"{g.name}\"}}", "evidence": f"alert.ev.fence|{{\"d\":{round(d)},\"r\":{g.radius_m}}}", "action": "alert.act.fence"})
    return out


async def ingest(animal_id: str, r: dict[str, Any], device_id: str | None = None, source: str = "real") -> None:
    """source='sim' for the station emulator (test data) — never mixed with real station readings."""
    ts = r.get("ts") or dt.datetime.now(dt.UTC)
    async with SessionLocal() as db:
        a = (await db.execute(text("""
            SELECT a.species, a.thresholds, a.farm_id, a.name, f.owner_id FROM animals a JOIN farms f ON f.id = a.farm_id WHERE a.id = :a
        """), {"a": animal_id})).first()
        if not a:
            return
        await db.execute(text("""
            INSERT INTO telemetry (ts, animal_id, device_id, hr, temp_c, activity, steps, accel, gyro, pressure, lat, lng, battery, source)
            VALUES (:ts, :a, :d, :hr, :temp, :act, :steps, :accel, :gyro, :pressure, :lat, :lng, :bt, CAST(:src AS data_source))
        """), {"ts": ts, "a": animal_id, "d": device_id, "hr": r.get("hr"), "temp": r.get("temp_c"), "act": r.get("activity"), "steps": r.get("steps"),
               "accel": r.get("accel"), "gyro": r.get("gyro"), "pressure": r.get("pressure"), "lat": r.get("lat"), "lng": r.get("lng"), "bt": r.get("battery"), "src": source})
        fences = (await db.execute(text("SELECT name, lat, lng, radius_m FROM geofences WHERE farm_id = :f AND active"), {"f": a.farm_id})).all()
        alerts = evaluate(r, thresholds(a.species, a.thresholds), fences)
        audience = {str(a.owner_id)} | {str(x.vet_id) for x in (await db.execute(text("SELECT vet_id FROM farm_vets WHERE farm_id = :f"), {"f": a.farm_id})).all()}
        for al in alerts:
            # de-duplicate: same animal/param/level in the last 30 min
            dup = (await db.execute(text("""
                SELECT 1 FROM alerts WHERE animal_id = :a AND param = :p AND level = :l AND ts > now() - INTERVAL '30 minutes'
            """), {"a": animal_id, "p": al["param"], "l": al["level"]})).first()
            if dup:
                continue
            await db.execute(text("""
                INSERT INTO alerts (animal_id, farm_id, ts, level, param, value, message, evidence, action, source) VALUES (:a, :f, :ts, :l, :p, :v, :m, :e, :act, CAST(:src AS data_source))
            """), {"a": animal_id, "ts": ts, "l": al["level"], "p": al["param"], "v": al["value"], "m": al["message"], "e": al["evidence"], "f": a.farm_id, "act": al["action"], "src": source})
            await send_push(db, audience, title=f"{a.name} — {al['param']}", body=al["value"], critical=al["level"] == "critical", data={"animalId": animal_id})
            if source == "real":
                await sms_audience(db, audience, f"VetPulse: {a.name} - {al['param']} {al['value']}. Ouvrez l'app ou appelez votre veterinaire.", al["level"] == "critical")
        await db.commit()


def packet_to_reading(p: dict) -> dict:
    """Collar JSON (same compact keys as the BLE characteristic) → telemetry row."""
    gy = p.get("gy") or [0, 0, 0]
    return {"hr": p.get("hr"), "temp_c": p.get("tp"), "accel": p.get("ac"), "gyro": p.get("gy"), "pressure": p.get("fp"),
            "steps": p.get("st"), "lat": p.get("la"), "lng": p.get("lo"), "battery": p.get("bt"),
            "activity": min(100, round(sum(abs(x) for x in gy) / 0.4))}

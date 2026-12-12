"""What a breeder shares with the veterinarians they chose: herd, stations, alerts, consultations and messages.

The link is `farm_vets`: the breeder creates it (PUT /me/vets/{id}) and can remove it at any time; from then on
every query of this server that reads farm_vets (live readings, history, ECG, SMS, push) includes or excludes the vet."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from . import billing
from .core import current_user, get_db, require_role
from .push import send_push

router = APIRouter(tags=["share"])
MAX_PHOTO = 200_000  # a data: URL above this stays on the phone
LEVELS, RECENT = ("normal", "watch", "critical"), "INTERVAL '30 minutes'"


def when(s: Any) -> dt.datetime:
    """A date of the app, never in the future (a phone can have a wrong clock)."""
    try:
        d = dt.datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError as e:
        raise HTTPException(422, "bad date") from e
    d = d if d.tzinfo else d.replace(tzinfo=dt.UTC)
    return min(d, dt.datetime.now(dt.UTC))


def photo_ok(p: Any) -> str | None:
    """Only what another phone can open: web address, picture of the app, small embedded picture."""
    p = p if isinstance(p, str) else ""
    if p.startswith("data:image/"):
        return p if len(p) <= MAX_PHOTO else None
    return p if p.startswith(("https://", "http://", "asset:")) and len(p) < 2000 else None


def animal_doc(a: dict[str, Any]) -> str:
    doc = {k: v for k, v in a.items() if k not in ("shared", "photo")}
    doc["photo"] = photo_ok(a.get("photo"))
    return json.dumps(doc)


# ---------------- who may see the herd ----------------
@router.get("/me/vets")
async def my_vets(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    return [dict(r) for r in (await db.execute(text("""
        SELECT DISTINCT u.id, u.name, u.phone, u.clinic, u.wilaya FROM farm_vets fv JOIN farms f ON f.id = fv.farm_id JOIN users u ON u.id = fv.vet_id
        WHERE f.owner_id = :u ORDER BY u.name"""), {"u": user["sub"]})).mappings().all()]


@router.put("/me/vets/{vet_id}", dependencies=[billing.paid("vet")])
async def add_vet(vet_id: str, user=Depends(require_role("breeder", "admin")), db: AsyncSession = Depends(get_db)):
    if not (await db.execute(text("SELECT 1 FROM users WHERE id = :v AND role = 'vet'"), {"v": vet_id})).first():
        raise HTTPException(404, "unknown vet")
    farms = (await db.execute(text("SELECT id FROM farms WHERE owner_id = :u"), {"u": user["sub"]})).scalars().all()
    if not farms:
        raise HTTPException(409, "no farm yet")
    await db.execute(text("INSERT INTO farm_vets (farm_id, vet_id) SELECT id, :v FROM farms WHERE owner_id = :u ON CONFLICT DO NOTHING"), {"v": vet_id, "u": user["sub"]})
    await db.commit()
    return {"ok": True, "farms": len(farms)}


@router.delete("/me/vets/{vet_id}")
async def remove_vet(vet_id: str, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    await db.execute(text("DELETE FROM farm_vets WHERE vet_id = :v AND farm_id IN (SELECT id FROM farms WHERE owner_id = :u)"), {"v": vet_id, "u": user["sub"]})
    await db.commit()
    return {"ok": True}


# ---------------- alerts raised by the breeder's app ----------------
@router.post("/farms/{farm_id}/alerts", status_code=201)
async def post_alert(farm_id: str, a: dict[str, Any], user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    farm = (await db.execute(text("SELECT name FROM farms WHERE id = :f AND owner_id = :u"), {"f": farm_id, "u": user["sub"]})).first()
    if not farm:
        raise HTTPException(403, "forbidden")
    if a.get("level") not in LEVELS or not a.get("id") or not a.get("param") or not a.get("message"):
        raise HTTPException(422, "bad alert")
    animal = None if str(a.get("animalId", "")).startswith("farm:") else a.get("animalId")
    name = farm.name
    if animal:
        row = (await db.execute(text("SELECT name FROM animals WHERE id = :a AND farm_id = :f"), {"a": animal, "f": farm_id})).first()
        if not row:
            raise HTTPException(404, "unknown animal")
        name = row.name
    ts = when(a.get("date"))
    # the server may have raised the same alert itself from the station's readings
    dup = (await db.execute(text(f"""
        SELECT 1 FROM alerts WHERE id = :id OR (farm_id IS NOT DISTINCT FROM :f AND animal_id IS NOT DISTINCT FROM :a AND param = :p AND level = CAST(:l AS alert_level)
          AND ts BETWEEN CAST(:ts AS TIMESTAMPTZ) - {RECENT} AND CAST(:ts AS TIMESTAMPTZ) + {RECENT})"""),
        {"id": str(a["id"]), "f": farm_id, "a": animal, "p": a["param"], "l": a["level"], "ts": ts})).first()
    if dup:
        return {"ok": True, "known": True}
    await db.execute(text("""
        INSERT INTO alerts (id, animal_id, farm_id, ts, level, param, value, message, evidence, action, photo, source)
        VALUES (:id, :a, :f, :ts, CAST(:l AS alert_level), :p, :v, :m, :e, :act, :ph, 'real')"""),
        {"id": str(a["id"])[:80], "a": animal, "f": farm_id, "ts": ts, "l": a["level"], "p": str(a["param"])[:20], "v": str(a.get("value", "—"))[:60], "m": str(a["message"])[:1000],
         "e": str(a.get("evidence", ""))[:1000], "act": str(a.get("action", ""))[:200], "ph": photo_ok(a.get("photo"))})
    if a["level"] != "normal":
        vets = {str(v) for v in (await db.execute(text("SELECT vet_id FROM farm_vets WHERE farm_id = :f"), {"f": farm_id})).scalars().all()}
        await send_push(db, vets, title=f"{name} — {a['param']}", body=str(a.get("value", "")), critical=a["level"] == "critical", data={"alertId": str(a["id"])})
    await db.commit()
    return {"ok": True}


# ---------------- everything the other side has to show ----------------
SEEN = "(f.owner_id = :u OR EXISTS (SELECT 1 FROM farm_vets fv WHERE fv.farm_id = f.id AND fv.vet_id = :u))"


def _animal(r: Any) -> dict[str, Any]:
    doc = r["doc"] or {}
    doc = json.loads(doc) if isinstance(doc, str) else doc
    rep = r["reproduction"] if isinstance(r["reproduction"], dict) else json.loads(r["reproduction"] or "{}")
    th = r["thresholds"]
    return {
        "vaccinations": [], "treatments": [], "history": [], "photo": r["photo_url"], "createdAt": r["created_at"].isoformat(), "group": r["grp"],
        **doc, "id": r["id"], "farmId": r["farm_id"], "tag": r["tag"], "name": r["name"], "species": r["species"], "breed": r["breed"], "sex": r["sex"],
        "birthDate": doc.get("birthDate") or r["birth_date"].isoformat(), "weightKg": float(r["weight_kg"] or 0), "allergies": list(r["allergies"] or []),
        "reproduction": rep if rep.get("status") else {"status": "n/a"}, "archived": r["archived"], "deviceId": r["device_id"],
        "thresholds": json.loads(th) if isinstance(th, str) else th, "mine": r["mine"],
    }


@router.get("/shared")
async def shared(v: str = "", user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Polled by the app. `v` is the version it already holds: the answer is then just {"same": true}."""
    q = {"u": user["sub"]}
    vet = user["role"] == "vet"

    async def rows(sql: str) -> list[Any]:
        return list((await db.execute(text(sql), q)).mappings().all())

    animals = [_animal(r) for r in await rows(f"""
        SELECT a.*, a.species::text AS species, COALESCE(a.doc_by = :u, FALSE) AS mine FROM animals a JOIN farms f ON f.id = a.farm_id WHERE {SEEN} ORDER BY a.id""")]
    if not vet:  # the breeder's phone is the reference: it only needs what a vet changed
        animals = [a for a in animals if not a["mine"]]
    out: dict[str, Any] = {
        "animals": animals,
        "consultations": [{"id": r["id"], "animalId": r["animal_id"], "vetId": r["vet_id"], "date": r["date"].isoformat(), "reason": r["reason"], "diagnosis": r["diagnosis"],
                           "notes": r["notes"], "prescriptions": json.loads(r["prescriptions"]) if isinstance(r["prescriptions"], str) else r["prescriptions"],
                           "status": r["status"], "remote": bool(r["remote"])} for r in await rows(f"""
            SELECT c.* FROM consultations c JOIN animals a ON a.id = c.animal_id JOIN farms f ON f.id = a.farm_id WHERE {SEEN} ORDER BY c.date DESC LIMIT 300""")],
        "appointments": [{"id": r["id"], "animalId": r["animal_id"], "vetId": r["vet_id"] or "", "farmId": r["farm_id"], "date": r["date"].isoformat(), "reason": r["reason"], "status": r["status"]}
                         for r in await rows(f"SELECT p.* FROM appointments p JOIN farms f ON f.id = p.farm_id WHERE {SEEN} ORDER BY p.date DESC LIMIT 300")],
        "people": [dict(r) for r in await rows("""
            SELECT DISTINCT p.id, p.name, p.role::text AS role, p.phone, p.clinic, p.wilaya FROM users p WHERE p.id <> :u AND (
              p.id IN (SELECT f.owner_id FROM farms f JOIN farm_vets fv ON fv.farm_id = f.id WHERE fv.vet_id = :u)
              OR p.id IN (SELECT fv.vet_id FROM farms f JOIN farm_vets fv ON fv.farm_id = f.id WHERE f.owner_id = :u)
              OR p.id IN (SELECT m2.user_id FROM thread_members m1 JOIN thread_members m2 ON m2.thread_id = m1.thread_id WHERE m1.user_id = :u)) ORDER BY p.id""")],
        "vetIds": [r["vet_id"] for r in await rows("SELECT DISTINCT fv.vet_id FROM farm_vets fv JOIN farms f ON f.id = fv.farm_id WHERE f.owner_id = :u ORDER BY 1")],
        "messages": [{"id": r["id"], "from": r["sender"], "to": r["other"], "text": r["body"], "image": r["attachment_url"], "date": r["created_at"].isoformat()} for r in reversed(await rows("""
            SELECT m.id, m.sender, m.body, m.attachment_url, m.created_at, o.user_id AS other FROM messages m JOIN thread_members me ON me.thread_id = m.thread_id AND me.user_id = :u
            JOIN thread_members o ON o.thread_id = m.thread_id AND o.user_id <> m.sender ORDER BY m.created_at DESC LIMIT 200"""))],
    }
    if vet:
        out["farms"] = [{"id": r["id"], "ownerId": r["owner_id"], "name": r["name"], "wilaya": r["wilaya"], "commune": r["commune"], "lat": r["lat"], "lng": r["lng"],
                         "areaHa": float(r["area_ha"] or 0), "types": list(r["types"] or []), "buildings": list(r["buildings"] or [])}
                        for r in await rows(f"SELECT f.*, f.species::text[] AS types FROM farms f WHERE {SEEN} ORDER BY f.id")]
        out["devices"] = [dict(r) for r in await rows(f"""
            SELECT DISTINCT ON (d.id) d.id, d.mac, d.name, d.model, d.firmware, d.solar, a.id AS "animalId" FROM devices d JOIN animals a ON a.device_id = d.id JOIN farms f ON f.id = a.farm_id
            WHERE {SEEN} ORDER BY d.id, a.id""")]
        out["alerts"] = [{"id": r["id"], "animalId": r["animal_id"] or f"farm:{r['farm']}", "farmId": r["farm"], "date": r["ts"].isoformat(), "level": r["level"], "param": r["param"],
                          "value": r["value"] or "—", "message": r["message"], "evidence": r["evidence"] or "", "action": r["action"] or "", "photo": r["photo"], "source": "real"}
                         for r in await rows(f"""
            SELECT al.id, al.animal_id, f.id AS farm, al.ts, al.level::text AS level, al.param, al.value, al.message, al.evidence, al.action, al.photo
            FROM alerts al LEFT JOIN animals a ON a.id = al.animal_id JOIN farms f ON f.id = COALESCE(a.farm_id, al.farm_id)
            WHERE {SEEN} AND al.source = 'real' AND al.ts > now() - INTERVAL '14 days' ORDER BY al.ts DESC LIMIT 200""")]
        out["fires"] = [{"id": r["id"], "farmId": r["farm_id"], "date": r["ts"].isoformat(), "lat": r["lat"], "lng": r["lng"], "source": r["source"], "score": r["score"] or 0, "active": r["active"]}
                        for r in await rows(f"SELECT fi.* FROM fires fi JOIN farms f ON f.id = fi.farm_id WHERE {SEEN} AND fi.ts > now() - INTERVAL '2 days' ORDER BY fi.ts DESC LIMIT 20")]
    ver = hashlib.sha256(json.dumps(out, sort_keys=True, default=str).encode()).hexdigest()[:16]
    return {"same": True, "v": ver} if v == ver else {**out, "v": ver}


# ---------------- messages ----------------
class MessageIn(BaseModel):
    id: str = Field(min_length=4, max_length=80)
    to: str
    text: str | None = Field(default=None, max_length=4000)
    image: str | None = None


@router.post("/messages", status_code=201)
async def post_message(m: MessageIn, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """One conversation per pair of people. A breeder may write to any vet; a vet only to a breeder who chose them or wrote first."""
    me = user["sub"]
    other = (await db.execute(text("SELECT role::text AS role FROM users WHERE id = :o"), {"o": m.to})).first()
    if not other or m.to == me or other.role == user["role"]:
        raise HTTPException(404, "unknown person")
    tid = "dm:" + ":".join(sorted((me, m.to)))
    known = (await db.execute(text("SELECT 1 FROM threads WHERE id = :t"), {"t": tid})).first()
    if not known:
        linked = (await db.execute(text("SELECT 1 FROM farm_vets fv JOIN farms f ON f.id = fv.farm_id WHERE f.owner_id = :o AND fv.vet_id = :u"), {"o": m.to, "u": me})).first()
        if user["role"] == "vet" and not linked:
            raise HTTPException(403, "forbidden")
        await db.execute(text("INSERT INTO threads (id) VALUES (:t) ON CONFLICT DO NOTHING"), {"t": tid})
        for x in (me, m.to):
            await db.execute(text("INSERT INTO thread_members (thread_id, user_id) VALUES (:t, :u) ON CONFLICT DO NOTHING"), {"t": tid, "u": x})
    image = photo_ok(m.image)
    if not (m.text or image):
        raise HTTPException(422, "empty message")
    await db.execute(text("INSERT INTO messages (id, thread_id, sender, body, attachment_url) VALUES (:id, :t, :u, :b, :i) ON CONFLICT (id) DO NOTHING"),
                     {"id": m.id, "t": tid, "u": me, "b": m.text, "i": image})
    name = (await db.execute(text("SELECT name FROM users WHERE id = :u"), {"u": me})).scalar()
    await send_push(db, {m.to}, title=str(name), body=(m.text or "📷")[:120], critical=False, data={"from": me})
    await db.commit()
    return {"ok": True}

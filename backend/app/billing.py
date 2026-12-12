"""Subscriptions paid with an Edahabia or CIB card, through Chargily Pay (https://dev.chargily.com/pay-v2).

  CHARGILY_SECRET_KEY  test_sk_... (no real money) or live_sk_...; without it nothing can be bought

The card is typed on the payment provider's page: no card number ever reaches this server. A plan starts only when the
provider confirms the payment, by its signed call (/billing/webhook) or when we ask it (GET /billing).
A plan bought in test mode stops counting as soon as the live key is set.

The limits of the plans only apply once payment is configured: nobody is locked out of something they cannot buy.
Alerts, fire, SMS and what is already recorded are never blocked, and vets pay nothing."""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import json
import logging
import os
import secrets
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .core import current_user, get_db

log = logging.getLogger("vetpulse.billing")
router = APIRouter(prefix="/billing")

PRICES = {"pro": 2900, "coop": 9900}  # DA for 30 days; the app shows the same prices but this table decides
DAYS = 30
ALL = ("ai", "vision", "reports", "vet")
# the app shows the same table (src/services/billing.ts)
LIMITS: dict[str, dict[str, Any]] = {
    "free": {"animals": 10, "devices": 2, "farms": 1, "feats": ()},
    "pro": {"animals": 200, "devices": 50, "farms": 1, "feats": ALL},
    "coop": {"animals": 1500, "devices": 300, "farms": 10_000, "feats": ALL},
}
COUNT = {
    "farms": "SELECT count(*) FROM farms WHERE owner_id = :u",
    "animals": "SELECT count(*) FROM animals a JOIN farms f ON f.id = a.farm_id WHERE f.owner_id = :u AND NOT a.archived",
    "devices": """SELECT (SELECT count(DISTINCT a.device_id) FROM animals a JOIN farms f ON f.id = a.farm_id WHERE f.owner_id = :u)
                  + (SELECT count(*) FROM scales WHERE owner_id = :u AND NOT simulated)""",
}


def key() -> str | None:
    k = (os.getenv("CHARGILY_SECRET_KEY") or "").strip()
    return k if k.startswith(("test_sk_", "live_sk_")) else None


def is_live() -> bool:
    return (key() or "").startswith("live_")


async def provider(method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    root = os.getenv("CHARGILY_URL") or f"https://pay.chargily.net/{'' if is_live() else 'test/'}api/v2"
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.request(method, root + path, json=body, headers={"Authorization": f"Bearer {key()}"})
    r.raise_for_status()
    return r.json()


async def settle(db: AsyncSession, checkout: dict[str, Any]) -> None:
    """Applies what the provider says about one checkout. Safe to call many times for the same one."""
    p = (await db.execute(text("SELECT * FROM payments WHERE checkout_id = :c"), {"c": str(checkout.get("id"))})).first()
    if not p:
        return
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:u))"), {"u": p.user_id or p.id})  # two payments of one person: one after the other
    status = checkout.get("status")
    if status == "paid":
        if checkout.get("amount") != p.amount or str(checkout.get("currency") or "dzd").lower() != "dzd":
            log.error("payment %s: unexpected amount, plan not started", p.id)
            return
        # paying again before the end adds 30 days to the days that are left
        await db.execute(text("""
            UPDATE payments SET status = 'paid', paid_at = now(), until = make_interval(days => :d) + GREATEST(now(), (
              SELECT max(x.until) FROM payments x WHERE x.user_id = payments.user_id AND x.plan = payments.plan AND x.live = payments.live AND x.status = 'paid'))
            WHERE id = :id AND status <> 'paid'"""), {"id": p.id, "d": DAYS})
    elif status in ("failed", "canceled", "expired"):
        await db.execute(text("UPDATE payments SET status = 'failed' WHERE id = :id AND status = 'pending'"), {"id": p.id})
    await db.commit()


async def active(db: AsyncSession, user_id: str):
    return (await db.execute(text("""SELECT plan, max(until) AS until FROM payments WHERE user_id = :u AND status = 'paid' AND live = :l AND until > now()
        GROUP BY plan ORDER BY max(amount) DESC LIMIT 1"""), {"u": user_id, "l": is_live()})).first()


def limited(user: dict[str, Any]) -> bool:
    return key() is not None and user["role"] == "breeder"


async def rights(db: AsyncSession, user: dict[str, Any]) -> dict[str, Any]:
    now = await active(db, user["sub"])
    return LIMITS[now.plan if now else "free"]


def paid(feat: str):
    """Route guard: 402 when the plan of this account does not include the feature."""
    async def dep(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
        if limited(user) and feat not in (await rights(db, user))["feats"]:
            raise HTTPException(402, "not in this plan")
    return Depends(dep)


async def room(db: AsyncSession, user: dict[str, Any], what: str) -> None:
    """Before adding one more animal, device or farm. The lock makes simultaneous additions wait for each other."""
    if not limited(user):
        return
    await db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:u))"), {"u": user["sub"]})
    if (await db.execute(text(COUNT[what]), {"u": user["sub"]})).scalar() >= (await rights(db, user))[what]:
        raise HTTPException(402, f"plan full: {what}")


@router.get("")
async def my_plan(user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    """The plan of this account. Payments still waiting are checked with the provider: its own call may be late or lost."""
    mine = {"u": user["sub"], "l": is_live()}
    if key():
        waiting = (await db.execute(text("""SELECT checkout_id FROM payments WHERE user_id = :u AND live = :l AND status = 'pending'
            AND created_at > now() - INTERVAL '2 days' ORDER BY created_at DESC LIMIT 3"""), mine)).scalars().all()
        for c in waiting:
            try:
                await settle(db, await provider("GET", f"/checkouts/{c}"))
            except (httpx.HTTPError, ValueError) as e:
                log.warning("payment not checked: %s", type(e).__name__)
    now = await active(db, user["sub"])
    last = (await db.execute(text("SELECT status FROM payments WHERE user_id = :u AND live = :l ORDER BY created_at DESC LIMIT 1"), mine)).scalar()
    return {"ready": key() is not None, "test": key() is not None and not is_live(), "plan": now.plan if now else "free",
            "until": now.until.isoformat() if now else None, "last": last, "limited": limited(user)}


class BuyIn(BaseModel):
    plan: str = Field(pattern="^(pro|coop)$")
    lang: str = Field(default="fr", pattern="^(fr|ar|en)$")
    app: bool = False  # bought from the installed app: come back to it, not to the web site


@router.post("/checkout")
async def buy(body: BuyIn, req: Request, user=Depends(current_user), db: AsyncSession = Depends(get_db)):
    if not key():
        raise HTTPException(503, "payment not configured")
    recent = (await db.execute(text("SELECT count(*) FROM payments WHERE user_id = :u AND created_at > now() - INTERVAL '1 hour'"), {"u": user["sub"]})).scalar()
    if recent >= 10:
        raise HTTPException(429, "too many attempts")
    now = await active(db, user["sub"])
    if now and PRICES[now.plan] > PRICES[body.plan]:
        raise HTTPException(409, "a bigger plan is active")
    site = (os.getenv("VP_PUBLIC_URL") or os.getenv("RENDER_EXTERNAL_URL") or str(req.base_url)).rstrip("/")
    back = f"{site}/billing/return?lang={body.lang}&payment=" if body.app else f"{site}/profile/subscription?payment="
    order = {"amount": PRICES[body.plan], "currency": "dzd", "success_url": back + "ok", "failure_url": back + "no", "locale": body.lang,
             "description": f"VetPulse {body.plan} - {DAYS} jours", "chargily_pay_fees_allocation": "merchant"}
    if site.startswith("https://"):
        order["webhook_endpoint"] = site + "/billing/webhook"
    try:
        c = await provider("POST", "/checkouts", order)
        checkout_id, url = str(c["id"]), str(c["checkout_url"])
    except (httpx.HTTPError, ValueError, KeyError) as e:
        log.error("checkout refused: %s %s", type(e).__name__, getattr(getattr(e, "response", None), "status_code", ""))
        raise HTTPException(502, "payment service unavailable") from e
    await db.execute(text("INSERT INTO payments (id, user_id, plan, amount, live, checkout_id) VALUES (:id, :u, :p, :a, :l, :c)"),
                     {"id": secrets.token_hex(12), "u": user["sub"], "p": body.plan, "a": PRICES[body.plan], "l": is_live(), "c": checkout_id})
    await db.commit()
    return {"url": url}


@router.post("/webhook")
async def webhook(req: Request, db: AsyncSession = Depends(get_db)):
    """Called by the payment provider. Only a body signed with our secret key is believed."""
    if not key():
        raise HTTPException(503, "payment not configured")
    if int(req.headers.get("content-length") or 0) > 100_000:
        raise HTTPException(413, "too big")
    raw = await req.body()
    good = hmac.new(key().encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(good.encode(), req.headers.get("signature", "").encode()):
        raise HTTPException(403, "bad signature")
    try:
        data = json.loads(raw).get("data")
    except (ValueError, AttributeError) as e:
        raise HTTPException(400, "bad body") from e
    if isinstance(data, dict) and data.get("entity") == "checkout":
        await settle(db, data)
    return {"ok": True}


BACK = {"fr": "Retour à VetPulse", "en": "Back to VetPulse", "ar": "العودة إلى VetPulse"}


@router.get("/return", response_class=HTMLResponse)
async def back_to_app(payment: str = "no", lang: str = "fr"):
    """After the payment page, the phone goes back to the installed app (which then asks for the real state)."""
    url = f"vetpulse://profile/subscription?payment={'ok' if payment == 'ok' else 'no'}"
    return HTMLResponse(f"""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>VetPulse</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#053B2C;font:600 18px sans-serif">
<a href="{url}" style="background:#0E9F6E;color:#fff;padding:18px 28px;border-radius:28px;text-decoration:none">{BACK.get(lang, BACK['fr'])}</a>
<script>location.replace("{url}")</script>""")

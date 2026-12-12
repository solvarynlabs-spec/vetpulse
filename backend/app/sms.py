"""SMS alerts for breeders without a smartphone or without mobile Internet.

The server sends through any HTTP SMS gateway (an Algerian operator API or an international provider):
  SMS_GATEWAY_URL    e.g. https://sms.example.com/api/send   (receives JSON {"to": "+213…", "text": "…", "sender": "VetPulse"})
  SMS_GATEWAY_TOKEN  sent as "Authorization: Bearer <token>"
Without a gateway the message is only written to the server log (development).
"""
from __future__ import annotations

import logging
import os

import httpx
from sqlalchemy import text

log = logging.getLogger("vetpulse.sms")


async def send_sms(to: str, body: str) -> bool:
    url, token = os.getenv("SMS_GATEWAY_URL"), os.getenv("SMS_GATEWAY_TOKEN")
    if not url:
        log.warning("[SMS not sent: no gateway configured] to=%s text=%s", to, body)
        return False
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.post(url, json={"to": to, "text": body[:300], "sender": "VetPulse"}, headers={"Authorization": f"Bearer {token}"} if token else {})
        return r.status_code < 300
    except httpx.HTTPError as e:
        log.warning("SMS gateway error: %s", e)
        return False


async def sms_audience(db, user_ids: set[str], body: str, critical: bool) -> None:
    rows = (await db.execute(text("SELECT sms_phone, sms_critical_only FROM users WHERE id = ANY(:u) AND sms_enabled AND sms_phone IS NOT NULL"), {"u": list(user_ids)})).all()
    for r in rows:
        if critical or not r.sms_critical_only:
            await send_sms(r.sms_phone, body)

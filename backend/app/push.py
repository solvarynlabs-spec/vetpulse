"""Firebase Cloud Messaging — reaches the phone even when the app is closed."""
from __future__ import annotations

import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .core import settings

log = logging.getLogger("vetpulse.push")
_app = None
if settings.firebase_credentials:
    try:
        import firebase_admin
        from firebase_admin import credentials

        _app = firebase_admin.initialize_app(credentials.Certificate(settings.firebase_credentials))
    except Exception as e:  # noqa: BLE001
        log.warning("FCM disabled: %s", e)


async def send_push(db: AsyncSession, user_ids: set[str], title: str, body: str, critical: bool, data: dict[str, str]) -> None:
    if not _app or not user_ids:
        return
    from firebase_admin import messaging

    rows = (await db.execute(text("SELECT push_token FROM users WHERE id = ANY(:ids) AND push_token IS NOT NULL"), {"ids": list(user_ids)})).all()
    for (tok,) in rows:
        msg = messaging.Message(
            token=tok,
            notification=messaging.Notification(title=title, body=body),
            data=data,
            android=messaging.AndroidConfig(priority="high", notification=messaging.AndroidNotification(channel_id="alerts-critical" if critical else "alerts")),
        )
        try:
            messaging.send(msg)
        except Exception as e:  # noqa: BLE001
            log.warning("push failed: %s", e)

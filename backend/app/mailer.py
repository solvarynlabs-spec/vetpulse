"""Verification codes by e-mail (SMTP, standard library only).

Configure in backend/.env (never committed):
  VP_SMTP_HOST=smtp.gmail.com   VP_SMTP_PORT=587   VP_SMTP_USER=...   VP_SMTP_PASSWORD=...   VP_SMTP_FROM="VetPulse <...>"
  (port 465 = implicit TLS; any other port uses STARTTLS)
Without VP_SMTP_HOST the code is only written to the server log (`docker compose logs api`) for local tests.
The code is never returned to the app.
"""
from __future__ import annotations

import asyncio
import smtplib
import ssl
from email.message import EmailMessage

from .core import settings


def configured() -> bool:
    return bool(settings.smtp_host)


def _send(to: str, code: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = f"VetPulse — votre code : {code}"
    msg["From"] = settings.smtp_from or settings.smtp_user or "VetPulse"
    msg["To"] = to
    msg.set_content(
        f"Votre code de vérification VetPulse : {code}\nIl est valable 15 minutes. Si vous n'avez rien demandé, ignorez ce message.\n\n"
        f"Your VetPulse verification code: {code} (valid for 15 minutes).\n\n"
        f"رمز التحقق الخاص بك في VetPulse: {code} (صالح لمدة 15 دقيقة).\n"
    )
    ctx = ssl.create_default_context()
    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=ctx, timeout=20) as s:
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password or "")
            s.send_message(msg)
    else:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as s:
            s.starttls(context=ctx)
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password or "")
            s.send_message(msg)


async def send_code(to: str, code: str) -> bool:
    """True when the e-mail was sent. Raises when SMTP is configured but sending failed."""
    if not configured():
        print(f"[VetPulse] SMTP not configured (VP_SMTP_HOST): code for {to}: {code}", flush=True)
        return False
    await asyncio.to_thread(_send, to, code)
    return True

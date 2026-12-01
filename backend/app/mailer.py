"""Outgoing email.

- ConsoleMailer: prints emails and keeps them in memory (dev and tests).
- SmtpMailer: any provider with SMTP (Resend, Brevo, Amazon SES, Zoho, ...).
  Set MOSAIC_EMAIL_BACKEND=smtp plus the MOSAIC_SMTP_* and MOSAIC_EMAIL_FROM settings.
"""

import asyncio
import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

from .config import settings

log = logging.getLogger("mosaic.mail")


@dataclass
class Email:
    to: str
    subject: str
    body: str


class Mailer(Protocol):
    async def send(self, to: str, subject: str, body: str) -> None: ...


class ConsoleMailer:
    def __init__(self):
        self.outbox: list[Email] = []

    async def send(self, to: str, subject: str, body: str) -> None:
        self.outbox.append(Email(to, subject, body))
        log.warning("EMAIL to=%s subject=%s\n%s", to, subject, body)


class SmtpMailer:
    def __init__(self, host: str, port: int, username: str, password: str, sender: str):
        self.host, self.port, self.username, self.password, self.sender = host, port, username, password, sender

    def _send_sync(self, msg: EmailMessage) -> None:
        context = ssl.create_default_context()
        if self.port == 465:
            with smtplib.SMTP_SSL(self.host, self.port, context=context, timeout=20) as smtp:
                smtp.login(self.username, self.password)
                smtp.send_message(msg)
        else:
            with smtplib.SMTP(self.host, self.port, timeout=20) as smtp:
                smtp.starttls(context=context)
                smtp.login(self.username, self.password)
                smtp.send_message(msg)

    async def send(self, to: str, subject: str, body: str) -> None:
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = self.sender, to, subject
        msg.set_content(body)
        await asyncio.to_thread(self._send_sync, msg)  # smtplib blocks; keep the event loop free


_mailer: Mailer | None = None


def get_mailer() -> Mailer:
    global _mailer
    if _mailer is None:
        if settings.email_backend == "smtp":
            _mailer = SmtpMailer(settings.smtp_host, settings.smtp_port, settings.smtp_username,
                                 settings.smtp_password, settings.email_from)
        else:
            _mailer = ConsoleMailer()
    return _mailer


def set_mailer(mailer: Mailer | None) -> None:
    global _mailer
    _mailer = mailer

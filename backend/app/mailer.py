"""Outgoing email. ConsoleMailer prints emails and keeps them in memory (dev and tests).
A real provider (e.g. Resend, Amazon SES) plugs in by implementing Mailer."""

import logging
from dataclasses import dataclass
from typing import Protocol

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


_mailer: Mailer | None = None


def get_mailer() -> Mailer:
    global _mailer
    if _mailer is None:
        _mailer = ConsoleMailer()
    return _mailer


def set_mailer(mailer: Mailer | None) -> None:
    global _mailer
    _mailer = mailer

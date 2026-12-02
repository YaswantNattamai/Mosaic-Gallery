"""Maintenance job: expiry warnings, deletions and cleanup (docs/SPEC.md, section 6).

Run it hourly from a scheduler (cron, Render/Railway cron job, etc.):
    python -m app.jobs
Safe to run repeatedly: each warning email is logged and sent only once.
"""

import asyncio
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import settings
from .mailer import get_mailer
from .models import Album, EmailLog, Photo, PhotoStatus, Plan, utcnow
from .services import delete_album, delete_photo, manager_emails, prune_unused_tags

log = logging.getLogger("mosaic.jobs")


@dataclass
class Report:
    stale_uploads_removed: int = 0
    pending_warned: int = 0
    pending_deleted: int = 0
    albums_warned: list[str] = field(default_factory=list)
    albums_deleted: list[str] = field(default_factory=list)


def _album_link(album: Album) -> str:
    return f"{settings.app_base_url}/album/{album.id}"


def _upgrade_link(album: Album) -> str:
    return f"{settings.app_base_url}/album/{album.id}/settings"


async def _send_once(session: AsyncSession, album: Album, kind: str, subject: str, body: str) -> bool:
    """Sends each (album, kind) warning once. The job runs as a single instance, and the
    unique constraint on email_log backs this check up."""
    already = await session.scalar(select(EmailLog.id).where(EmailLog.album_id == album.id, EmailLog.kind == kind))
    if already:
        return False
    session.add(EmailLog(album_id=album.id, kind=kind))
    await session.flush()
    for email in await manager_emails(session, album.id):
        await get_mailer().send(email, subject, body)
    return True


def _due_warning(days_left: float, thresholds: tuple[int, ...]) -> int | None:
    """The most urgent threshold we're inside, e.g. 5 days left with (30, 14, 7, 1) -> 7."""
    inside = [t for t in thresholds if days_left <= t]
    return min(inside) if inside else None


async def _expire_album(
    session: AsyncSession, album: Album, deadline: datetime, now: datetime, thresholds: tuple[int, ...],
    reason: str, extra: str, report: Report,
) -> None:
    link = _album_link(album)
    if now >= deadline:
        await _send_once(
            session, album, f"deleted:{deadline.isoformat()}",
            f'"{album.name}" has been deleted',
            f'Your album "{album.name}" was deleted because {reason}.',
        )
        await delete_album(session, album)
        report.albums_deleted.append(album.id)
        return

    days_left = (deadline - now).total_seconds() / 86400
    due = _due_warning(days_left, thresholds)
    if due is None:
        return
    label = "1 day" if due == 1 else f"{due} days"
    sent = await _send_once(
        session, album, f"warn_{due}d:{deadline.isoformat()}",
        f'"{album.name}" will be deleted in {label}',
        f'Your album "{album.name}" will be deleted on {deadline:%d %b %Y} because {reason}.\n\n'
        f"Download a .mosaic zip to keep everything: {link}\n{extra}",
    )
    if sent:
        report.albums_warned.append(album.id)


async def run_maintenance(session: AsyncSession, now: datetime | None = None) -> Report:
    now = now or utcnow()
    report = Report()

    # 1. Uploads that were started but never finished.
    stale = await session.scalars(
        select(Photo).where(
            Photo.status == PhotoStatus.UPLOADING,
            Photo.created_at < now - timedelta(hours=settings.stale_upload_hours),
        )
    )
    for photo in stale:
        album = await session.get(Album, photo.album_id)
        await delete_photo(session, album, photo)
        report.stale_uploads_removed += 1
    await session.commit()

    # 2. Pending photos: warn on day 5, delete on day 7.
    delete_before = now - timedelta(days=settings.pending_photo_ttl_days)
    warn_before = now - timedelta(days=settings.pending_photo_warning_day)
    pending = await session.scalars(
        select(Photo).where(Photo.status == PhotoStatus.PENDING, Photo.created_at < warn_before)
    )
    to_warn: dict[str, int] = defaultdict(int)
    touched_albums: set[str] = set()
    for photo in pending:
        album = await session.get(Album, photo.album_id)
        if photo.created_at < delete_before:
            await delete_photo(session, album, photo)
            touched_albums.add(album.id)
            report.pending_deleted += 1
        elif not photo.pending_warned:
            photo.pending_warned = True
            to_warn[album.id] += 1
    for album_id in touched_albums:
        await prune_unused_tags(session, album_id)
    for album_id, n in to_warn.items():
        album = await session.get(Album, album_id)
        days = settings.pending_photo_ttl_days - settings.pending_photo_warning_day
        for email in await manager_emails(session, album_id):
            await get_mailer().send(
                email,
                f'{n} photo(s) in "{album.name}" need review',
                f"{n} photo(s) have been waiting for approval and will be deleted in {days} days "
                f"unless someone approves them: {_album_link(album)}",
            )
        report.pending_warned += n
    await session.commit()

    # 3. Free albums: deleted 7 days after they were created.
    for album in list(await session.scalars(select(Album).where(Album.plan == Plan.FREE))):
        deadline = album.created_at + timedelta(days=settings.free_album_lifetime_days)
        await _expire_album(
            session, album, deadline, now, settings.free_warning_days,
            reason=f"free albums are kept for {settings.free_album_lifetime_days} days",
            extra=f"Or upgrade it to Premium to keep it for good: {_upgrade_link(album)}",
            report=report,
        )
        await session.commit()

    # 4. Premium albums: deleted when the paid period ends.
    for album in list(await session.scalars(select(Album).where(Album.plan == Plan.PREMIUM))):
        if album.paid_until is None:
            continue
        await _expire_album(
            session, album, album.paid_until, now, settings.premium_warning_days,
            reason="its subscription ended",
            extra="Renew your subscription to keep it online.",
            report=report,
        )
        await session.commit()

    return report


async def _main() -> None:
    from .db import SessionLocal

    async with SessionLocal() as session:
        report = await run_maintenance(session)
    log.warning("maintenance done: %s", report)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_main())

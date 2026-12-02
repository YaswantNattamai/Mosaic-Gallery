"""Reporting a photo or a person (Google Play user-generated content rules).

Any member, viewers included, can report. The report is stored and emailed to MOSAIC_REPORTS_EMAIL
with a temporary link to the photo, so the app owner can look even without being in the album.
Acting on reports: python -m scripts.moderate (see that file).
"""

import logging
from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from ..config import settings
from ..deps import Access, CurrentUser, Session
from ..mailer import get_mailer
from ..models import Membership, Photo, PhotoStatus, Report, User, utcnow
from ..schemas import REPORT_REASONS, ReportCreate, ReportOut
from ..storage import get_storage

router = APIRouter(tags=["reports"])
log = logging.getLogger("mosaic.reports")


@router.post("/albums/{album_id}/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
async def create_report(body: ReportCreate, access: Access, user: CurrentUser, session: Session) -> ReportOut:
    if (body.photo_id is None) == (body.user_id is None):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Report either a photo or a person")
    since = utcnow() - timedelta(days=1)
    recent = await session.scalar(select(func.count()).where(Report.reporter_id == user.id, Report.created_at > since))
    if recent >= settings.max_reports_per_day:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "You've sent a lot of reports today. Try again tomorrow.")

    album = access.album
    photo = None
    reported_id = body.user_id
    if body.photo_id:
        photo = await session.get(Photo, body.photo_id)
        if photo is None or photo.album_id != album.id or photo.status == PhotoStatus.UPLOADING:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found")
        reported_id = photo.uploader_id
    else:
        if body.user_id == user.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't report yourself")
        if await session.get(Membership, (album.id, body.user_id)) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not a member of this album")

    report = Report(
        reporter_id=user.id, album_id=album.id, photo_id=body.photo_id, reported_user_id=reported_id,
        reason=body.reason, note=body.note.strip(),
    )
    session.add(report)
    await session.commit()

    reported = await session.get(User, reported_id) if reported_id else None
    lines = [
        f"Reason: {REPORT_REASONS[body.reason]}",
        f"Note: {report.note or '(none)'}",
        "",
        f"Reported by: {user.email} ({user.id})",
        f"About: {reported.email + ' (' + reported.id + ')' if reported else 'a deleted account'}",
        f'Album: "{album.name}" ({album.id}), {album.plan}',
    ]
    if photo:
        link = get_storage().presign_get(photo.storage_key, ttl=settings.report_link_hours * 3600)
        lines += [
            f'Photo: "{photo.title or "Untitled"}" ({photo.id})',
            f"See it (link works for {settings.report_link_hours} hours): {link}",
        ]
    lines += [
        "",
        f"Report id: {report.id}",
        "To act on it, from the backend folder:",
        f"  python -m scripts.moderate show {report.id}",
        *([f"  python -m scripts.moderate delete-photo {photo.id}"] if photo else []),
        *([f"  python -m scripts.moderate ban {reported.email}"] if reported else []),
        f"  python -m scripts.moderate close {report.id}",
    ]
    subject = f"[Mosaic report] {REPORT_REASONS[body.reason]}"
    if settings.reports_email:
        await get_mailer().send(settings.reports_email, subject, "\n".join(lines))
    else:
        log.warning("%s (MOSAIC_REPORTS_EMAIL not set)\n%s", subject, "\n".join(lines))
    return ReportOut(id=report.id)

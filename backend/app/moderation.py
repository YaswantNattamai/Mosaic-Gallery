"""What the app owner does about reports. Used by scripts/moderate.py."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Album, Photo, Report, User, utcnow
from .services import delete_photo, prune_unused_tags


async def list_reports(session: AsyncSession, status: str | None = "open") -> list[Report]:
    stmt = select(Report).order_by(Report.created_at.desc())
    if status:
        stmt = stmt.where(Report.status == status)
    return list(await session.scalars(stmt))


async def remove_photo(session: AsyncSession, photo_id: str) -> bool:
    photo = await session.get(Photo, photo_id)
    if photo is None:
        return False
    album = await session.get(Album, photo.album_id)
    await delete_photo(session, album, photo)
    await prune_unused_tags(session, album.id)
    await session.commit()
    return True


async def set_banned(session: AsyncSession, email: str, banned: bool) -> bool:
    user = await session.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        return False
    user.banned_at = utcnow() if banned else None
    await session.commit()
    return True


async def close_report(session: AsyncSession, report_id: str) -> bool:
    report = await session.get(Report, report_id)
    if report is None:
        return False
    report.status = "closed"
    await session.commit()
    return True

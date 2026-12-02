"""Operations shared by routes and background jobs."""

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Album, Membership, Photo, PhotoStatus, Role, Tag, photo_tags
from .storage import get_storage, thumb_key


async def delete_album(session: AsyncSession, album: Album) -> None:
    storage = get_storage()
    rows = (await session.execute(select(Photo.id, Photo.storage_key).where(Photo.album_id == album.id))).all()
    for photo_id, key in rows:
        await storage.delete(key)
        await storage.delete(thumb_key(album.id, photo_id))  # may not exist; deleting is harmless
    if album.cover_key:
        await storage.delete(album.cover_key)
    await session.execute(delete(Album).where(Album.id == album.id))  # DB cascades the rest


async def delete_photo(session: AsyncSession, album: Album, photo: Photo) -> None:
    await get_storage().delete(photo.storage_key)
    await get_storage().delete(thumb_key(album.id, photo.id))  # also an unfinished upload's thumbnail
    if photo.status != PhotoStatus.UPLOADING:
        album.storage_used_bytes = max(0, album.storage_used_bytes - photo.size_bytes)
    await session.delete(photo)


async def get_or_create_tags(session: AsyncSession, album_id: str, names: list[str]) -> list[Tag]:
    if not names:
        return []
    existing = {
        t.name: t for t in (await session.scalars(select(Tag).where(Tag.album_id == album_id, Tag.name.in_(names))))
    }
    tags = []
    for name in names:
        tag = existing.get(name)
        if tag is None:
            tag = Tag(album_id=album_id, name=name)
            session.add(tag)
        tags.append(tag)
    return tags


async def prune_unused_tags(session: AsyncSession, album_id: str) -> None:
    await session.flush()
    used = select(photo_tags.c.tag_id)
    await session.execute(delete(Tag).where(Tag.album_id == album_id, Tag.id.not_in(used)))


async def member_count(session: AsyncSession, album_id: str) -> int:
    return await session.scalar(select(func.count()).where(Membership.album_id == album_id))


async def manager_emails(session: AsyncSession, album_id: str) -> list[str]:
    """Creator and admins — the people who can act on warnings."""
    rows = await session.scalars(
        select(Membership).where(Membership.album_id == album_id, Membership.role.in_([Role.CREATOR, Role.ADMIN]))
    )
    return [m.user.email for m in rows]

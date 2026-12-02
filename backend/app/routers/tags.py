from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import delete, func, insert, literal, select

from ..deps import Access, Session
from ..models import Photo, PhotoStatus, Role, Tag, photo_tags
from ..schemas import TagMerge, TagOut
from ..tags import normalize_tag

router = APIRouter(prefix="/albums/{album_id}/tags", tags=["tags"])


def _norm(raw: str) -> str:
    try:
        return normalize_tag(raw)
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e


@router.get("", response_model=list[TagOut])
async def list_tags(
    access: Access,
    session: Session,
    prefix: str | None = Query(None, max_length=60, description="For autocomplete"),
    limit: int = Query(50, ge=1, le=500),
) -> list[TagOut]:
    """Tags with the number of approved photos using them, most used first."""
    count = func.count(Photo.id)
    stmt = (
        select(Tag.name, count)
        .join(photo_tags, photo_tags.c.tag_id == Tag.id)
        .join(Photo, Photo.id == photo_tags.c.photo_id)
        .where(Tag.album_id == access.album.id, Photo.status == PhotoStatus.APPROVED)
        .group_by(Tag.name)
        .order_by(count.desc(), Tag.name)
        .limit(limit)
    )
    if prefix and prefix.strip():
        stmt = stmt.where(Tag.name.startswith(_norm(prefix), autoescape=True))
    return [TagOut(name=n, count=c) for n, c in await session.execute(stmt)]


@router.delete("/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_tag(name: str, access: Access, session: Session) -> None:
    """Creator/admins: take a tag off every photo in the album. The photos stay."""
    access.require(Role.ADMIN)
    tag = await session.scalar(select(Tag).where(Tag.album_id == access.album.id, Tag.name == _norm(name)))
    if tag is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tag not found")
    await session.execute(delete(Tag).where(Tag.id == tag.id))  # cascades its photo_tags rows
    await session.commit()


@router.post("/merge", response_model=TagOut)
async def merge_tags(body: TagMerge, access: Access, session: Session) -> TagOut:
    """Merge `source` into `target`, e.g. "rahul k" into "rahul". If target doesn't exist, source is renamed."""
    access.require(Role.ADMIN)
    album_id = access.album.id
    source_name, target_name = _norm(body.source), _norm(body.target)
    if source_name == target_name:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Source and target are the same tag")

    source = await session.scalar(select(Tag).where(Tag.album_id == album_id, Tag.name == source_name))
    if source is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tag not found")
    target = await session.scalar(select(Tag).where(Tag.album_id == album_id, Tag.name == target_name))

    if target is None:
        source.name = target_name
        target = source
    else:
        already = select(photo_tags.c.photo_id).where(photo_tags.c.tag_id == target.id)
        await session.execute(
            insert(photo_tags).from_select(
                ["photo_id", "tag_id"],
                select(photo_tags.c.photo_id, literal(target.id)).where(
                    photo_tags.c.tag_id == source.id, photo_tags.c.photo_id.not_in(already)
                ),
            )
        )
        await session.execute(delete(Tag).where(Tag.id == source.id))  # cascades its photo_tags rows

    await session.commit()
    n = await session.scalar(
        select(func.count())
        .select_from(photo_tags)
        .join(Photo, Photo.id == photo_tags.c.photo_id)
        .where(photo_tags.c.tag_id == target.id, Photo.status == PhotoStatus.APPROVED)
    )
    return TagOut(name=target.name, count=n)

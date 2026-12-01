from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, or_, select

from ..config import settings
from ..deps import Access, CurrentUser, Session
from ..models import Album, Membership, Photo, PhotoStatus, Plan, Role, utcnow
from ..schemas import AlbumCreate, AlbumOut, AlbumUpdate, MemberOut, UserOut
from ..services import delete_album, member_count
from ..storage import get_storage

router = APIRouter(prefix="/albums", tags=["albums"])


async def _stats(session, album_ids: list[str], viewer_id: str) -> dict[str, dict]:
    """Photo count, pending count and newest approved photos (covers) for each album.
    pending_count leaves out the viewer's own uploads: someone else has to review those."""
    stats = {aid: {"photo_count": 0, "pending_count": 0, "preview_keys": []} for aid in album_ids}
    if not album_ids:
        return stats
    approved = await session.execute(
        select(Photo.album_id, func.count())
        .where(Photo.album_id.in_(album_ids), Photo.status == PhotoStatus.APPROVED)
        .group_by(Photo.album_id)
    )
    for aid, n in approved:
        stats[aid]["photo_count"] = n
    pending = await session.execute(
        select(Photo.album_id, func.count())
        .where(Photo.album_id.in_(album_ids), Photo.status == PhotoStatus.PENDING,
               or_(Photo.uploader_id.is_(None), Photo.uploader_id != viewer_id))
        .group_by(Photo.album_id)
    )
    for aid, n in pending:
        stats[aid]["pending_count"] = n
    newest = (
        select(Photo.album_id, Photo.storage_key, func.row_number().over(
            partition_by=Photo.album_id, order_by=(Photo.created_at.desc(), Photo.id.desc())).label("rn"))
        .where(Photo.album_id.in_(album_ids), Photo.status == PhotoStatus.APPROVED)
        .subquery()
    )
    rows = await session.execute(
        select(newest.c.album_id, newest.c.storage_key).where(newest.c.rn <= 3).order_by(newest.c.album_id, newest.c.rn)
    )
    for aid, key in rows:  # newest first: the first one is the cover
        stats[aid]["preview_keys"].append(key)
    return stats


def expires_at(album: Album):
    if album.plan == Plan.FREE:
        return album.created_at + timedelta(days=settings.free_album_lifetime_days)
    return album.paid_until


def _out(album: Album, role: str, members: int, stats: dict) -> AlbumOut:
    columns = {c.key: getattr(album, c.key) for c in Album.__table__.columns}
    return AlbumOut.model_validate({
        **columns,
        "role": role,
        "member_count": members,
        "expires_at": expires_at(album),
        "photo_count": stats["photo_count"],
        # viewers can't act on the queue, so they don't see its size
        "pending_count": stats["pending_count"] if role != Role.VIEWER else 0,
        "cover_url": get_storage().presign_get(stats["preview_keys"][0]) if stats["preview_keys"] else None,
        "preview_urls": [get_storage().presign_get(k) for k in stats["preview_keys"]],  # up to 3, for collage covers
    })


async def _out_one(session, album: Album, role: str, viewer_id: str) -> AlbumOut:
    stats = (await _stats(session, [album.id], viewer_id))[album.id]
    return _out(album, role, await member_count(session, album.id), stats)


@router.post("", response_model=AlbumOut, status_code=status.HTTP_201_CREATED)
async def create_album(body: AlbumCreate, user: CurrentUser, session: Session) -> AlbumOut:
    now = utcnow()
    if body.plan == Plan.FREE:
        owned = await session.scalar(
            select(func.count()).where(Album.creator_id == user.id, Album.plan == Plan.FREE)
        )
        if owned >= settings.free_albums_per_user:
            raise HTTPException(status.HTTP_409_CONFLICT, "You already have a free online album")
        album = Album(
            name=body.name.strip(),
            plan=Plan.FREE,
            creator_id=user.id,
            queue_enabled=True,
            storage_limit_bytes=settings.free_album_limit_bytes,
        )
    else:
        if settings.env != "dev":
            # TODO: create after a successful Razorpay payment instead.
            raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Payments are not available yet")
        album = Album(
            name=body.name.strip(),
            plan=Plan.PREMIUM,
            creator_id=user.id,
            queue_enabled=body.queue_enabled,
            storage_limit_bytes=settings.dev_premium_limit_bytes,
            paid_until=now + timedelta(days=30),
        )
    session.add(album)
    await session.flush()
    session.add(Membership(album_id=album.id, user_id=user.id, role=Role.CREATOR))
    await session.commit()
    return await _out_one(session, album, Role.CREATOR, user.id)


@router.get("", response_model=list[AlbumOut])
async def list_albums(user: CurrentUser, session: Session) -> list[AlbumOut]:
    counts = (
        select(Membership.album_id, func.count().label("n")).group_by(Membership.album_id).subquery()
    )
    rows = await session.execute(
        select(Album, Membership.role, counts.c.n)
        .join(Membership, Membership.album_id == Album.id)
        .join(counts, counts.c.album_id == Album.id)
        .where(Membership.user_id == user.id)
        .order_by(Album.created_at.desc())
    )
    rows = rows.all()
    stats = await _stats(session, [a.id for a, _, _ in rows], user.id)
    return [_out(album, role, n, stats[album.id]) for album, role, n in rows]


@router.get("/{album_id}", response_model=AlbumOut)
async def get_album(access: Access, session: Session) -> AlbumOut:
    await session.commit()
    return await _out_one(session, access.album, access.role, access.membership.user_id)


@router.patch("/{album_id}", response_model=AlbumOut)
async def update_album(body: AlbumUpdate, access: Access, session: Session) -> AlbumOut:
    access.require(Role.ADMIN)
    album = access.album
    if body.name is not None:
        album.name = body.name.strip()
    if body.queue_enabled is not None:
        if album.plan == Plan.FREE and not body.queue_enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "The approval queue is always on for free albums")
        album.queue_enabled = body.queue_enabled
    await session.commit()
    return await _out_one(session, album, access.role, access.membership.user_id)


@router.delete("/{album_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_album(access: Access, session: Session) -> None:
    access.require(Role.CREATOR)
    await delete_album(session, access.album)
    await session.commit()


@router.get("/{album_id}/members", response_model=list[MemberOut])
async def list_members(access: Access, session: Session) -> list[MemberOut]:
    rows = await session.scalars(
        select(Membership).where(Membership.album_id == access.album.id).order_by(Membership.joined_at)
    )
    return [MemberOut(user=UserOut.model_validate(m.user), role=m.role, joined_at=m.joined_at) for m in rows]


@router.delete("/{album_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(user_id: str, access: Access, user: CurrentUser, session: Session) -> None:
    target = await session.get(Membership, (access.album.id, user_id))
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not a member")
    if target.role == Role.CREATOR:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The creator cannot be removed")
    if user_id != user.id:  # leaving yourself is always allowed
        access.require(Role.CREATOR if target.role == Role.ADMIN else Role.ADMIN)
    await session.delete(target)
    await session.commit()

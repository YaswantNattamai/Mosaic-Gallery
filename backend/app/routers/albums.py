from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, or_, select

from ..config import settings
from ..deps import Access, CurrentUser, Session
from ..models import Album, Membership, Photo, PhotoStatus, Plan, Role, utcnow
from ..schemas import (
    AlbumCreate,
    AlbumOut,
    AlbumUpdate,
    CoverSet,
    CoverUploadStart,
    CoverUploadTicket,
    MemberOut,
    MemberRoleChange,
    PlansOut,
    StorageChange,
    UserOut,
)
from ..services import delete_album, member_count
from ..security import new_token
from ..storage import cover_key, get_storage

router = APIRouter(prefix="/albums", tags=["albums"])
plans_router = APIRouter(tags=["albums"])

GB = 1024 * 1024 * 1024


def premium_available() -> bool:
    return settings.env == "dev" or settings.premium_without_payment


def _require_premium_available() -> None:
    if not premium_available():
        # TODO: create/upgrade after a successful Razorpay payment instead.
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Premium isn't available yet")


def _storage_bytes(gb: int | None) -> int:
    gb = settings.premium_storage_steps_gb[0] if gb is None else gb
    if gb not in settings.premium_storage_steps_gb:
        steps = ", ".join(f"{s} GB" for s in settings.premium_storage_steps_gb)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Pick one of: {steps}")
    return gb * GB


@plans_router.get("/plans", response_model=PlansOut)
async def plans(user: CurrentUser) -> PlansOut:
    return PlansOut(
        premium_available=premium_available(),
        storage_steps_gb=list(settings.premium_storage_steps_gb),
        premium_period_days=settings.premium_period_days,
        free_album_limit_bytes=settings.free_album_limit_bytes,
        free_album_max_members=settings.free_album_max_members,
        free_album_lifetime_days=settings.free_album_lifetime_days,
    )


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
        select(Photo.album_id, func.coalesce(Photo.thumb_key, Photo.storage_key).label("storage_key"), func.row_number().over(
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


async def _cover_keys(session, albums: list[Album]) -> dict[str, tuple[str, str]]:
    """album id -> (kind, storage key) for albums with a chosen cover photo or an uploaded cover image."""
    out = {a.id: ("image", a.cover_key) for a in albums if a.cover_key}
    wanted = {a.cover_photo_id: a.id for a in albums if a.cover_photo_id and not a.cover_key}
    if wanted:
        rows = await session.execute(
            select(Photo.id, Photo.album_id, func.coalesce(Photo.thumb_key, Photo.storage_key)).where(
                Photo.id.in_(wanted), Photo.status == PhotoStatus.APPROVED
            )
        )
        for pid, aid, key in rows:
            if wanted[pid] == aid:  # still in this album and approved
                out[aid] = ("photo", key)
    return out


def expires_at(album: Album):
    if album.plan == Plan.FREE:
        return album.created_at + timedelta(days=settings.free_album_lifetime_days)
    return album.paid_until


def _out(album: Album, role: str, members: int, stats: dict, cover: tuple[str, str] | None = None) -> AlbumOut:
    columns = {c.key: getattr(album, c.key) for c in Album.__table__.columns}
    storage = get_storage()
    if cover:  # a chosen cover is shown on its own, not as a collage
        kind, key = cover
        cover_url = storage.presign_get(key)
        previews = [cover_url]
    else:
        kind = "auto"
        previews = [storage.presign_get(k) for k in stats["preview_keys"]]  # up to 3, for collage covers
        cover_url = previews[0] if previews else None
    return AlbumOut.model_validate({
        **columns,
        "role": role,
        "member_count": members,
        "expires_at": expires_at(album),
        "photo_count": stats["photo_count"],
        # viewers can't act on the queue, so they don't see its size
        "pending_count": stats["pending_count"] if role != Role.VIEWER else 0,
        "cover_url": cover_url,
        "preview_urls": previews,
        "cover_kind": kind,
        "cover_photo_id": album.cover_photo_id if kind == "photo" else None,
    })


async def _out_one(session, album: Album, role: str, viewer_id: str) -> AlbumOut:
    stats = (await _stats(session, [album.id], viewer_id))[album.id]
    covers = await _cover_keys(session, [album])
    return _out(album, role, await member_count(session, album.id), stats, covers.get(album.id))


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
        _require_premium_available()
        album = Album(
            name=body.name.strip(),
            plan=Plan.PREMIUM,
            creator_id=user.id,
            queue_enabled=body.queue_enabled,
            storage_limit_bytes=_storage_bytes(body.storage_gb),
            paid_until=now + timedelta(days=settings.premium_period_days),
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
    covers = await _cover_keys(session, [a for a, _, _ in rows])
    return [_out(album, role, n, stats[album.id], covers.get(album.id)) for album, role, n in rows]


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
    if body.ad_free is not None:
        access.require(Role.CREATOR)
        if album.plan != Plan.PREMIUM:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Ad-free is a Premium option")
        album.ad_free = body.ad_free
    await session.commit()
    return await _out_one(session, album, access.role, access.membership.user_id)


COVER_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}


@router.post("/{album_id}/cover/upload", response_model=CoverUploadTicket)
async def start_cover_upload(body: CoverUploadStart, access: Access) -> CoverUploadTicket:
    """Creator/admins: get a signed URL to upload a cover image straight to storage, then call PUT .../cover."""
    access.require(Role.ADMIN)
    if body.content_type not in COVER_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "The cover has to be a photo")
    if body.size_bytes > settings.max_cover_bytes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, f"Covers can be at most {settings.max_cover_bytes // (1024 * 1024)} MB"
        )
    token = new_token()[:43]
    key = cover_key(access.album.id, token)
    return CoverUploadTicket(
        token=token,
        upload_url=get_storage().presign_put(key, body.content_type, body.size_bytes),
        upload_headers={"Content-Type": body.content_type},
    )


@router.put("/{album_id}/cover", response_model=AlbumOut)
async def set_cover(body: CoverSet, access: Access, session: Session) -> AlbumOut:
    """Creator/admins: use a photo from the album, or a finished cover upload, as the album cover."""
    access.require(Role.ADMIN)
    album = access.album
    if (body.photo_id is None) == (body.upload_token is None):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Give either photo_id or upload_token")
    storage = get_storage()
    old_key = album.cover_key
    if body.photo_id:
        photo = await session.get(Photo, body.photo_id)
        if photo is None or photo.album_id != album.id or photo.status != PhotoStatus.APPROVED:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found")
        album.cover_photo_id, album.cover_key = photo.id, None
    else:
        key = cover_key(album.id, body.upload_token)
        size = await storage.head(key)
        if size is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Upload not found. Upload the image first.")
        if size > settings.max_cover_bytes:
            await storage.delete(key)
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "That image is too big for a cover")
        album.cover_key, album.cover_photo_id = key, None
    if old_key and old_key != album.cover_key:
        await storage.delete(old_key)
    await session.commit()
    return await _out_one(session, album, access.role, access.membership.user_id)


@router.delete("/{album_id}/cover", response_model=AlbumOut)
async def clear_cover(access: Access, session: Session) -> AlbumOut:
    """Back to the automatic cover (the newest photos)."""
    access.require(Role.ADMIN)
    album = access.album
    if album.cover_key:
        await get_storage().delete(album.cover_key)
    album.cover_key, album.cover_photo_id = None, None
    await session.commit()
    return await _out_one(session, album, access.role, access.membership.user_id)


@router.post("/{album_id}/storage", response_model=AlbumOut)
async def change_storage(body: StorageChange, access: Access, session: Session) -> AlbumOut:
    """Creator: pick a different storage size for a premium album."""
    access.require(Role.CREATOR)
    album = access.album
    if album.plan != Plan.PREMIUM:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only Premium albums can change storage. Upgrade first.")
    _require_premium_available()
    new_limit = _storage_bytes(body.storage_gb)
    if new_limit < album.storage_used_bytes:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"The photos in this album already use more than {body.storage_gb} GB. "
            "Delete some first, or pick a bigger size.",
        )
    album.storage_limit_bytes = new_limit
    await session.commit()
    return await _out_one(session, album, access.role, access.membership.user_id)


@router.post("/{album_id}/upgrade", response_model=AlbumOut)
async def upgrade(body: StorageChange, access: Access, session: Session) -> AlbumOut:
    """Creator: turn a free album into a Premium one, so it isn't deleted after 7 days."""
    access.require(Role.CREATOR)
    album = access.album
    if album.plan == Plan.PREMIUM:
        raise HTTPException(status.HTTP_409_CONFLICT, "This album is already Premium")
    _require_premium_available()
    album.plan = Plan.PREMIUM
    album.storage_limit_bytes = max(_storage_bytes(body.storage_gb), album.storage_limit_bytes)
    album.paid_until = utcnow() + timedelta(days=settings.premium_period_days)
    # the queue stays on; the creator can turn it off in album settings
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


@router.patch("/{album_id}/members/{user_id}", response_model=MemberOut)
async def change_member_role(user_id: str, body: MemberRoleChange, access: Access, session: Session) -> MemberOut:
    """Creator only: make a viewer an admin, or an admin a viewer (Premium albums have viewers)."""
    access.require(Role.CREATOR)
    target = await session.get(Membership, (access.album.id, user_id))
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not a member")
    if target.role == Role.CREATOR:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The creator's role can't change")
    if body.role == Role.VIEWER and access.album.plan == Plan.FREE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Free albums don't have viewers")
    target.role = body.role
    await session.commit()
    return MemberOut(user=UserOut.model_validate(target.user), role=target.role, joined_at=target.joined_at)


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

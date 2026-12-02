from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select

from ..config import settings
from ..deps import Access, CurrentUser, Session
from ..models import Album, Folder, Photo, PhotoStatus, Plan, Role, Tag, photo_tags, utcnow
from ..schemas import BulkTags, BulkTagsResult, PhotoCreate, PhotoOut, PhotoPage, PhotoUpdate, UploadTicket
from ..services import delete_photo, get_or_create_tags, prune_unused_tags
from ..storage import get_storage, photo_key, thumb_key
from ..tags import normalize_tag

router = APIRouter(prefix="/albums/{album_id}", tags=["photos"])

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"}


def photo_out(photo: Photo) -> PhotoOut:
    ready = photo.status != PhotoStatus.UPLOADING
    url = get_storage().presign_get(photo.storage_key) if ready else None
    thumb_url = get_storage().presign_get(photo.thumb_key) if ready and photo.thumb_key else None
    return PhotoOut(
        id=photo.id,
        folder_id=photo.folder_id,
        uploader_id=photo.uploader_id,
        status=photo.status,
        content_type=photo.content_type,
        size_bytes=photo.size_bytes,
        width=photo.width,
        height=photo.height,
        title=photo.title,
        description=photo.description,
        tags=[t.name for t in photo.tags],
        taken_at=photo.taken_at,
        created_at=photo.created_at,
        updated_at=photo.updated_at,
        url=url,
        thumb_url=thumb_url,
    )


async def _get_photo(session, album_id: str, photo_id: str) -> Photo:
    photo = await session.get(Photo, photo_id)
    if photo is None or photo.album_id != album_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found")
    return photo


async def _check_folder(session, album_id: str, folder_id: str | None) -> None:
    if folder_id is not None:
        folder = await session.get(Folder, folder_id)
        if folder is None or folder.album_id != album_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Folder not found in this album")


def _full_message(album: Album) -> str:
    limit_mb = album.storage_limit_bytes // (1024 * 1024)
    if album.plan == Plan.FREE:
        return f"Album is full ({limit_mb} MB). Delete or reject photos to make room."
    return f"Album storage is full ({limit_mb} MB). Buy more storage to keep uploading."


# ---------- upload: 1) reserve + get signed URL, 2) client PUTs bytes, 3) complete ----------


@router.post("/photos", response_model=UploadTicket, status_code=status.HTTP_201_CREATED)
async def start_upload(body: PhotoCreate, access: Access, user: CurrentUser, session: Session) -> UploadTicket:
    access.require(Role.ADMIN)
    album = access.album
    if body.content_type not in ALLOWED_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only photos can be uploaded")
    if body.size_bytes > settings.max_photo_bytes:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"Photos can be at most {settings.max_photo_bytes // (1024 * 1024)} MB",
        )
    if body.thumb_size_bytes is not None and body.thumb_size_bytes > settings.max_thumb_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Thumbnail too large")
    await _check_folder(session, album.id, body.folder_id)

    duplicate = await session.scalar(select(Photo.id).where(Photo.album_id == album.id, Photo.sha256 == body.sha256))
    if duplicate:
        raise HTTPException(status.HTTP_409_CONFLICT, {"message": "Photo already in album", "photo_id": duplicate})

    reserved = await session.scalar(
        select(func.coalesce(func.sum(Photo.size_bytes), 0)).where(
            Photo.album_id == album.id, Photo.status == PhotoStatus.UPLOADING
        )
    )
    if album.storage_used_bytes + reserved + body.size_bytes > album.storage_limit_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, _full_message(album))

    photo = Photo(
        album_id=album.id,
        folder_id=body.folder_id,
        uploader_id=user.id,
        status=PhotoStatus.UPLOADING,
        storage_key="",
        content_type=body.content_type,
        size_bytes=body.size_bytes,
        sha256=body.sha256,
        width=body.width,
        height=body.height,
        title=body.title.strip(),
        description=body.description.strip(),
        taken_at=body.taken_at,
        tags=await get_or_create_tags(session, album.id, body.tags),
    )
    session.add(photo)
    await session.flush()
    photo.storage_key = photo_key(album.id, photo.id)
    await session.commit()

    return UploadTicket(
        photo=photo_out(photo),
        upload_url=get_storage().presign_put(photo.storage_key, photo.content_type, photo.size_bytes),
        upload_headers={"Content-Type": photo.content_type},
        thumb_upload_url=(
            get_storage().presign_put(thumb_key(album.id, photo.id), "image/jpeg", body.thumb_size_bytes)
            if body.thumb_size_bytes
            else None
        ),
    )


@router.post("/photos/{photo_id}/complete", response_model=PhotoOut)
async def complete_upload(photo_id: str, access: Access, user: CurrentUser, session: Session) -> PhotoOut:
    album = access.album
    photo = await _get_photo(session, album.id, photo_id)
    if photo.uploader_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the uploader can complete this upload")
    if photo.status != PhotoStatus.UPLOADING:
        return photo_out(photo)  # idempotent: retries after a network error are fine

    stored_size = await get_storage().head(photo.storage_key)
    if stored_size is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Upload not found. Upload the file first.")
    if stored_size != photo.size_bytes:
        await delete_photo(session, album, photo)
        await session.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Uploaded file size does not match. Try again.")

    # The thumbnail is optional: if the app couldn't make or upload one, the grid uses the original.
    tkey = thumb_key(album.id, photo.id)
    tsize = await get_storage().head(tkey)
    if tsize is not None and tsize <= settings.max_thumb_bytes:
        photo.thumb_key = tkey
    elif tsize is not None:
        await get_storage().delete(tkey)

    skips_queue = not album.queue_enabled or access.role == Role.CREATOR
    now = utcnow()
    photo.status = PhotoStatus.APPROVED if skips_queue else PhotoStatus.PENDING
    photo.approved_at = now if skips_queue else None
    photo.created_at = now  # "date uploaded" = when the upload finished
    photo.updated_at = now
    album.storage_used_bytes += photo.size_bytes
    await session.commit()
    return photo_out(photo)


# ---------- gallery ----------

SortField = Literal["taken", "uploaded", "title", "edited"]


@router.get("/photos", response_model=PhotoPage)
async def list_photos(
    access: Access,
    session: Session,
    q: str | None = Query(None, max_length=100, description="Searches titles and tags"),
    tags: list[str] = Query(default=[]),
    tag_mode: Literal["all", "any"] = "all",
    folder_id: str | None = None,
    sort: SortField = "taken",
    order: Literal["asc", "desc"] | None = None,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
) -> PhotoPage:
    album = access.album
    conds = [Photo.album_id == album.id, Photo.status == PhotoStatus.APPROVED]

    if folder_id is not None:
        conds.append(Photo.folder_id == folder_id)

    def has_tag(*names: str):
        return (
            select(photo_tags.c.photo_id)
            .join(Tag, Tag.id == photo_tags.c.tag_id)
            .where(photo_tags.c.photo_id == Photo.id, Tag.name.in_(names))
            .exists()
        )

    if tags:
        try:
            names = list(dict.fromkeys(normalize_tag(t) for t in tags))
        except ValueError as e:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
        conds.append(and_(*(has_tag(n) for n in names)) if tag_mode == "all" else has_tag(*names))

    if q and q.strip():
        needle = q.strip()
        try:
            tag_needle = normalize_tag(needle)
        except ValueError:
            tag_needle = needle.casefold()
        tag_match = (
            select(photo_tags.c.photo_id)
            .join(Tag, Tag.id == photo_tags.c.tag_id)
            .where(photo_tags.c.photo_id == Photo.id, Tag.name.contains(tag_needle, autoescape=True))
            .exists()
        )
        conds.append(or_(Photo.title.icontains(needle, autoescape=True), tag_match))

    sort_col = {
        "taken": func.coalesce(Photo.taken_at, Photo.created_at),
        "uploaded": Photo.created_at,
        "title": func.lower(Photo.title),
        "edited": Photo.updated_at,
    }[sort]
    direction = order or ("asc" if sort == "title" else "desc")
    order_by = [sort_col.asc(), Photo.id.asc()] if direction == "asc" else [sort_col.desc(), Photo.id.desc()]

    total = await session.scalar(select(func.count()).select_from(Photo).where(*conds))
    rows = await session.scalars(select(Photo).where(*conds).order_by(*order_by).limit(limit).offset(offset))
    await session.commit()
    return PhotoPage(items=[photo_out(p) for p in rows], total=total)


@router.get("/photos/{photo_id}", response_model=PhotoOut)
async def get_photo(photo_id: str, access: Access, session: Session) -> PhotoOut:
    photo = await _get_photo(session, access.album.id, photo_id)
    if photo.status != PhotoStatus.APPROVED and access.role == Role.VIEWER:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found")
    return photo_out(photo)


@router.patch("/photos/{photo_id}", response_model=PhotoOut)
async def update_photo(photo_id: str, body: PhotoUpdate, access: Access, session: Session) -> PhotoOut:
    access.require(Role.ADMIN)
    album = access.album
    photo = await _get_photo(session, album.id, photo_id)
    if body.title is not None:
        photo.title = body.title.strip()
    if body.description is not None:
        photo.description = body.description.strip()
    if body.move_to_root:
        photo.folder_id = None
    elif body.folder_id is not None:
        await _check_folder(session, album.id, body.folder_id)
        photo.folder_id = body.folder_id
    if body.tags is not None:
        photo.tags = await get_or_create_tags(session, album.id, body.tags)
        await prune_unused_tags(session, album.id)
    photo.updated_at = utcnow()
    await session.commit()
    await session.refresh(photo, ["tags"])
    return photo_out(photo)


@router.post("/photos/bulk-tags", response_model=BulkTagsResult)
async def bulk_tags(body: BulkTags, access: Access, session: Session) -> BulkTagsResult:
    """Creator and admins: add/remove tags on several photos in one go. All or nothing."""
    access.require(Role.ADMIN)
    album = access.album
    ids = list(dict.fromkeys(body.photo_ids))
    photos = list(await session.scalars(select(Photo).where(Photo.album_id == album.id, Photo.id.in_(ids))))
    if len(photos) != len(ids):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Some photos aren't in this album anymore")
    remove = set(body.remove)
    adding = await get_or_create_tags(session, album.id, [t for t in body.add if t not in remove])
    updated = 0
    for photo in photos:
        names = [t.name for t in photo.tags]
        kept = [t for t in photo.tags if t.name not in remove]
        new = kept + [t for t in adding if t.name not in names]
        if len(new) > 50:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "A photo can have at most 50 tags")
        if [t.name for t in new] != names:
            photo.tags = new
            photo.updated_at = utcnow()
            updated += 1
    await prune_unused_tags(session, album.id)
    await session.commit()
    return BulkTagsResult(updated=updated)


@router.delete("/photos/{photo_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_photo(photo_id: str, access: Access, session: Session) -> None:
    access.require(Role.ADMIN)
    photo = await _get_photo(session, access.album.id, photo_id)
    await delete_photo(session, access.album, photo)
    await prune_unused_tags(session, access.album.id)
    await session.commit()


# ---------- approval queue ----------


@router.get("/queue", response_model=list[PhotoOut])
async def list_queue(access: Access, session: Session) -> list[PhotoOut]:
    access.require(Role.ADMIN)
    rows = await session.scalars(
        select(Photo)
        .where(Photo.album_id == access.album.id, Photo.status == PhotoStatus.PENDING)
        .order_by(Photo.created_at)
    )
    return [photo_out(p) for p in rows]


async def _pending_for_review(session, access, user, photo_id: str) -> Photo:
    access.require(Role.ADMIN)
    photo = await _get_photo(session, access.album.id, photo_id)
    if photo.status != PhotoStatus.PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, "Photo is not waiting for review")
    if photo.uploader_id == user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Someone else must review your upload")
    return photo


@router.post("/photos/{photo_id}/approve", response_model=PhotoOut)
async def approve_photo(photo_id: str, access: Access, user: CurrentUser, session: Session) -> PhotoOut:
    photo = await _pending_for_review(session, access, user, photo_id)
    photo.status = PhotoStatus.APPROVED
    photo.approved_at = utcnow()
    await session.commit()
    return photo_out(photo)


@router.post("/photos/{photo_id}/reject", status_code=status.HTTP_204_NO_CONTENT)
async def reject_photo(photo_id: str, access: Access, user: CurrentUser, session: Session) -> None:
    photo = await _pending_for_review(session, access, user, photo_id)
    await delete_photo(session, access.album, photo)
    await prune_unused_tags(session, access.album.id)
    await session.commit()

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select, update

from ..config import settings
from ..deps import Access, Session, touch_activity
from ..models import Folder, Photo, Role
from ..schemas import FolderCreate, FolderOut, FolderUpdate

router = APIRouter(prefix="/albums/{album_id}/folders", tags=["folders"])


async def _get_folder(session, album_id: str, folder_id: str) -> Folder:
    folder = await session.get(Folder, folder_id)
    if folder is None or folder.album_id != album_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Folder not found")
    return folder


async def _ensure_unique_name(session, album_id: str, parent_id: str | None, name: str) -> None:
    clash = await session.scalar(
        select(Folder.id).where(
            Folder.album_id == album_id,
            Folder.parent_id.is_(None) if parent_id is None else Folder.parent_id == parent_id,
            Folder.name == name,
        )
    )
    if clash:
        raise HTTPException(status.HTTP_409_CONFLICT, "A folder with this name already exists here")


@router.get("", response_model=list[FolderOut])
async def list_folders(access: Access, session: Session) -> list[Folder]:
    rows = await session.scalars(
        select(Folder).where(Folder.album_id == access.album.id).order_by(Folder.depth, Folder.name)
    )
    return list(rows)


@router.post("", response_model=FolderOut, status_code=status.HTTP_201_CREATED)
async def create_folder(body: FolderCreate, access: Access, session: Session) -> Folder:
    access.require(Role.ADMIN)
    depth = 1
    if body.parent_id:
        parent = await _get_folder(session, access.album.id, body.parent_id)
        depth = parent.depth + 1
    if depth > settings.max_folder_depth:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, f"Folders can only be {settings.max_folder_depth} levels deep"
        )
    name = body.name.strip()
    await _ensure_unique_name(session, access.album.id, body.parent_id, name)
    folder = Folder(album_id=access.album.id, parent_id=body.parent_id, name=name, depth=depth)
    session.add(folder)
    touch_activity(access.album)
    await session.commit()
    return folder


@router.patch("/{folder_id}", response_model=FolderOut)
async def rename_folder(folder_id: str, body: FolderUpdate, access: Access, session: Session) -> Folder:
    access.require(Role.ADMIN)
    folder = await _get_folder(session, access.album.id, folder_id)
    name = body.name.strip()
    if name != folder.name:
        await _ensure_unique_name(session, access.album.id, folder.parent_id, name)
        folder.name = name
    touch_activity(access.album)
    await session.commit()
    return folder


@router.delete("/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_folder(folder_id: str, access: Access, session: Session) -> None:
    """Deletes the folder and its subfolders. Photos inside are kept and moved up to the parent folder."""
    access.require(Role.ADMIN)
    folder = await _get_folder(session, access.album.id, folder_id)

    subtree, frontier = [folder.id], [folder.id]
    while frontier:  # depth is at most 3, so this loops at most 3 times
        frontier = list(await session.scalars(select(Folder.id).where(Folder.parent_id.in_(frontier))))
        subtree += frontier

    await session.execute(update(Photo).where(Photo.folder_id.in_(subtree)).values(folder_id=folder.parent_id))
    await session.delete(folder)
    touch_activity(access.album)
    await session.commit()

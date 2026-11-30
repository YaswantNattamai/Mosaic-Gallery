"""Dev-only stand-in for R2: accepts signed PUTs and serves signed GETs from disk.
Mounted only when MOSAIC_STORAGE_BACKEND=local."""

import hmac
import time

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import FileResponse, Response

from ..config import settings
from ..storage import LocalStorage, get_storage

router = APIRouter(prefix="/_storage", include_in_schema=False)


def _storage() -> LocalStorage:
    storage = get_storage()
    assert isinstance(storage, LocalStorage)
    return storage


def _check(expected: str, given: str, exp: int) -> None:
    if exp < time.time() or not hmac.compare_digest(expected, given):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Invalid or expired link")


@router.put("/{key:path}", status_code=status.HTTP_200_OK)
async def put_object(key: str, request: Request, exp: int, ct: str, size: int, sig: str) -> Response:
    storage = _storage()
    _check(storage.signature("put", key, exp, ct, size), sig, exp)
    if request.headers.get("content-type") != ct:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Content-Type does not match")

    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > min(size, settings.max_photo_bytes):
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "File larger than declared")
    if len(data) != size:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File size does not match")

    path = storage.path(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return Response(status_code=status.HTTP_200_OK)


@router.get("/{key:path}")
async def get_object(key: str, exp: int, sig: str) -> FileResponse:
    storage = _storage()
    _check(storage.signature("get", key, exp), sig, exp)
    path = storage.path(key)
    if not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return FileResponse(path)

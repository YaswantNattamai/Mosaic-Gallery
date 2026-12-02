"""Object storage. Photos go straight from the client to storage via signed URLs,
so photo bytes never pass through the API server.

- R2Storage: Cloudflare R2 (S3-compatible) for real deployments.
- LocalStorage: files on disk, served by /_storage routes. For dev and tests, no cloud account needed.
"""

import asyncio
import re
import time
from pathlib import Path
from typing import Protocol
from urllib.parse import urlencode

from .config import settings
from .security import sign

_KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9/_.-]*$")


def photo_key(album_id: str, photo_id: str) -> str:
    return f"albums/{album_id}/photos/{photo_id}"


def thumb_key(album_id: str, photo_id: str) -> str:
    return f"albums/{album_id}/thumbs/{photo_id}"


def cover_key(album_id: str, token: str) -> str:
    return f"albums/{album_id}/cover/{token}"


def valid_key(key: str) -> bool:
    return bool(_KEY_RE.match(key)) and ".." not in key


class Storage(Protocol):
    def presign_put(self, key: str, content_type: str, size: int, ttl: int = 900) -> str: ...
    def presign_get(self, key: str, ttl: int = 3600) -> str: ...
    async def head(self, key: str) -> int | None: ...
    async def delete(self, key: str) -> None: ...


class LocalStorage:
    def __init__(self, root: str, base_url: str):
        self.root = Path(root).resolve()
        self.base_url = base_url.rstrip("/")

    def path(self, key: str) -> Path:
        if not valid_key(key):
            raise ValueError("bad key")
        return self.root / key

    @staticmethod
    def signature(op: str, key: str, exp: int, content_type: str = "", size: int = 0) -> str:
        return sign(f"{op}|{key}|{exp}|{content_type}|{size}")

    def presign_put(self, key: str, content_type: str, size: int, ttl: int = 900) -> str:
        exp = int(time.time()) + ttl
        sig = self.signature("put", key, exp, content_type, size)
        query = urlencode({"exp": exp, "ct": content_type, "size": size, "sig": sig})
        return f"{self.base_url}/_storage/{key}?{query}"

    def presign_get(self, key: str, ttl: int = 3600) -> str:
        exp = int(time.time()) + ttl
        sig = self.signature("get", key, exp)
        return f"{self.base_url}/_storage/{key}?{urlencode({'exp': exp, 'sig': sig})}"

    async def head(self, key: str) -> int | None:
        p = self.path(key)
        return p.stat().st_size if p.is_file() else None

    async def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)


class R2Storage:
    def __init__(self):
        import boto3
        from botocore.config import Config

        self.bucket = settings.r2_bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.r2_endpoint_url,
            aws_access_key_id=settings.r2_access_key_id,
            aws_secret_access_key=settings.r2_secret_access_key,
            region_name="auto",
            config=Config(signature_version="s3v4"),
        )

    def presign_put(self, key: str, content_type: str, size: int, ttl: int = 900) -> str:
        return self.client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type, "ContentLength": size},
            ExpiresIn=ttl,
        )

    def presign_get(self, key: str, ttl: int = 3600) -> str:
        return self.client.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=ttl
        )

    async def head(self, key: str) -> int | None:
        from botocore.exceptions import ClientError

        try:
            resp = await asyncio.to_thread(self.client.head_object, Bucket=self.bucket, Key=key)
        except ClientError:
            return None
        return resp["ContentLength"]

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self.client.delete_object, Bucket=self.bucket, Key=key)


_storage: Storage | None = None


def get_storage() -> Storage:
    global _storage
    if _storage is None:
        if settings.storage_backend == "r2":
            _storage = R2Storage()
        else:
            _storage = LocalStorage(settings.local_storage_dir, settings.public_base_url)
    return _storage


def set_storage(storage: Storage | None) -> None:
    global _storage
    _storage = storage

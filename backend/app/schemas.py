from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from .tags import normalize_tags


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth ----------
class OtpRequest(BaseModel):
    email: EmailStr


class OtpVerify(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class UserOut(ORM):
    id: str
    email: str
    name: str | None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


# ---------- albums ----------
class AlbumCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    plan: Literal["free", "premium"]
    queue_enabled: bool = False  # premium only; free always has the queue on
    storage_gb: int | None = None  # premium only: one of the storage steps (default: the smallest)


class AlbumUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    queue_enabled: bool | None = None
    ad_free: bool | None = None  # premium only, creator only (billing)


class CoverUploadStart(BaseModel):
    content_type: str = Field(max_length=100)
    size_bytes: int = Field(gt=0)


class CoverUploadTicket(BaseModel):
    token: str
    upload_url: str
    upload_method: str = "PUT"
    upload_headers: dict[str, str]


class CoverSet(BaseModel):
    """Either a photo from the album, or a finished upload (the token from the upload ticket)."""

    photo_id: str | None = None
    upload_token: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{16,64}$")


class StorageChange(BaseModel):
    storage_gb: int


class PlansOut(BaseModel):
    """What the create/upgrade screens offer."""

    premium_available: bool
    storage_steps_gb: list[int]
    premium_period_days: int
    free_album_limit_bytes: int
    free_album_max_members: int
    free_album_lifetime_days: int


class MemberRoleChange(BaseModel):
    role: Literal["admin", "viewer"]


class AlbumOut(ORM):
    id: str
    name: str
    plan: str
    queue_enabled: bool
    storage_limit_bytes: int
    storage_used_bytes: int
    ad_free: bool
    paid_until: datetime | None
    created_at: datetime
    expires_at: datetime  # free: 7 days after creation; premium: end of the paid period
    role: str
    member_count: int
    photo_count: int
    pending_count: int
    cover_url: str | None
    preview_urls: list[str]
    cover_kind: Literal["auto", "photo", "image"] = "auto"  # newest photos / a chosen photo / an uploaded image
    cover_photo_id: str | None = None


class MemberOut(BaseModel):
    user: UserOut
    role: str
    joined_at: datetime


# ---------- folders ----------
class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    parent_id: str | None = None


class FolderUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class FolderOut(ORM):
    id: str
    parent_id: str | None
    name: str
    depth: int


# ---------- photos ----------
class _TagsMixin(BaseModel):
    @field_validator("tags", check_fields=False)
    @classmethod
    def _norm(cls, v):
        return None if v is None else normalize_tags(v)


class PhotoCreate(_TagsMixin):
    content_type: str = Field(max_length=100)
    size_bytes: int = Field(gt=0)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    width: int = Field(gt=0, le=100_000)
    height: int = Field(gt=0, le=100_000)
    folder_id: str | None = None
    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=5000)
    tags: list[str] = Field(default_factory=list, max_length=50)
    taken_at: datetime | None = None
    thumb_size_bytes: int | None = Field(default=None, gt=0)  # the app's small JPEG for the grid, if it made one


class PhotoUpdate(_TagsMixin):
    title: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    tags: list[str] | None = Field(default=None, max_length=50)
    folder_id: str | None = None
    move_to_root: bool = False  # folder_id=None is ambiguous, so moving to the root is explicit


class BulkTags(BaseModel):
    """Add and/or remove tags on many photos at once (multi-select in the album grid)."""

    photo_ids: list[str] = Field(min_length=1, max_length=500)
    add: list[str] = Field(default_factory=list, max_length=50)
    remove: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("add", "remove")
    @classmethod
    def _norm(cls, v):
        return normalize_tags(v)


class BulkTagsResult(BaseModel):
    updated: int


class PhotoOut(BaseModel):
    id: str
    folder_id: str | None
    uploader_id: str | None
    status: str
    content_type: str
    size_bytes: int
    width: int
    height: int
    title: str
    description: str
    tags: list[str]
    taken_at: datetime | None
    created_at: datetime
    updated_at: datetime
    url: str | None  # signed, short-lived
    thumb_url: str | None = None  # small copy for the grid; None for photos uploaded before thumbnails


class UploadTicket(BaseModel):
    photo: PhotoOut
    upload_url: str
    upload_method: str = "PUT"
    upload_headers: dict[str, str]
    thumb_upload_url: str | None = None  # PUT the thumbnail here (image/jpeg) before completing


REPORT_REASONS = {
    "sexual": "Nudity or sexual content",
    "violence": "Violence or threats",
    "harassment": "Harassment or bullying",
    "hate": "Hate speech",
    "illegal": "Something illegal",
    "spam": "Spam or scam",
    "other": "Something else",
}


class ReportCreate(BaseModel):
    """Report a photo (photo_id) or a person (user_id) in this album."""

    photo_id: str | None = None
    user_id: str | None = None
    reason: Literal["sexual", "violence", "harassment", "hate", "illegal", "spam", "other"]
    note: str = Field(default="", max_length=1000)


class ReportOut(BaseModel):
    id: str


class PhotoPage(BaseModel):
    items: list[PhotoOut]
    total: int


# ---------- tags ----------
class TagOut(BaseModel):
    name: str
    count: int


class TagMerge(BaseModel):
    source: str
    target: str


# ---------- invites ----------
class InviteCreate(BaseModel):
    role: Literal["admin", "viewer"]
    password: str | None = Field(default=None, min_length=4, max_length=100)
    expires_at: datetime | None = None
    max_uses: int | None = Field(default=None, gt=0)


class InviteOut(BaseModel):
    id: str
    token: str
    url: str  # the client renders this as a QR code
    role: str
    has_password: bool
    expires_at: datetime | None
    max_uses: int | None
    uses: int
    revoked: bool


class InvitePreview(BaseModel):
    album_name: str
    plan: str
    role: str
    needs_password: bool


class InviteJoin(BaseModel):
    password: str | None = None


class JoinResult(BaseModel):
    album_id: str
    role: str

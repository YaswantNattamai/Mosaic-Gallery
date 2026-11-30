from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .db import get_session
from .models import ROLE_RANK, Album, Membership, Plan, Role, User, utcnow
from .security import decode_access_token

Session = Annotated[AsyncSession, Depends(get_session)]
_bearer = HTTPBearer(auto_error=False)


async def get_current_user(
    session: Session, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> User:
    user_id = decode_access_token(creds.credentials) if creds else None
    user = await session.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


@dataclass
class AlbumAccess:
    album: Album
    membership: Membership

    @property
    def role(self) -> Role:
        return Role(self.membership.role)

    def require(self, minimum: Role) -> None:
        if ROLE_RANK[self.role] < ROLE_RANK[minimum]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires {minimum.value} role")


async def album_access(album_id: str, user: CurrentUser, session: Session) -> AlbumAccess:
    """404 (not 403) for non-members so album ids can't be probed."""
    row = (
        await session.execute(
            select(Album, Membership)
            .join(Membership, Membership.album_id == Album.id)
            .where(Album.id == album_id, Membership.user_id == user.id)
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Album not found")
    return AlbumAccess(album=row[0], membership=row[1])


Access = Annotated[AlbumAccess, Depends(album_access)]


def touch_activity(album: Album) -> None:
    """Any member opening a free album resets its inactivity timer."""
    if album.plan == Plan.FREE:
        album.last_activity_at = utcnow()

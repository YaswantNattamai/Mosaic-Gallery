from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from ..config import settings
from ..deps import Access, CurrentUser, Session, touch_activity
from ..models import ROLE_RANK, Album, InviteAttempt, InviteLink, Membership, Plan, Role, utcnow
from ..schemas import InviteCreate, InviteJoin, InviteOut, InvitePreview, JoinResult
from ..security import hash_password, new_token, verify_password
from ..services import member_count

router = APIRouter(tags=["invites"])


def invite_out(link: InviteLink) -> InviteOut:
    return InviteOut(
        id=link.id,
        token=link.token,
        url=f"{settings.app_base_url}/join/{link.token}",
        role=link.role,
        has_password=link.password_hash is not None,
        expires_at=link.expires_at,
        max_uses=link.max_uses,
        uses=link.uses,
        revoked=link.revoked,
    )


@router.post("/albums/{album_id}/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED)
async def create_invite(body: InviteCreate, access: Access, user: CurrentUser, session: Session) -> InviteOut:
    access.require(Role.ADMIN)
    if body.role == Role.VIEWER and access.album.plan == Plan.FREE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Free albums don't have viewers. Invite admins instead.")
    if body.expires_at is not None and body.expires_at <= utcnow():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Expiry must be in the future")
    link = InviteLink(
        album_id=access.album.id,
        token=new_token(),
        role=body.role,
        password_hash=hash_password(body.password) if body.password else None,
        expires_at=body.expires_at,
        max_uses=body.max_uses,
        created_by=user.id,
    )
    session.add(link)
    touch_activity(access.album)
    await session.commit()
    return invite_out(link)


@router.get("/albums/{album_id}/invites", response_model=list[InviteOut])
async def list_invites(access: Access, session: Session) -> list[InviteOut]:
    access.require(Role.ADMIN)
    rows = await session.scalars(
        select(InviteLink).where(InviteLink.album_id == access.album.id).order_by(InviteLink.created_at.desc())
    )
    return [invite_out(link) for link in rows]


@router.delete("/albums/{album_id}/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_invite(invite_id: str, access: Access, session: Session) -> None:
    access.require(Role.ADMIN)
    link = await session.get(InviteLink, invite_id)
    if link is None or link.album_id != access.album.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invite not found")
    link.revoked = True
    await session.commit()


async def _usable_link(session, token: str) -> tuple[InviteLink, Album]:
    link = await session.scalar(select(InviteLink).where(InviteLink.token == token))
    usable = (
        link is not None
        and not link.revoked
        and (link.expires_at is None or link.expires_at > utcnow())
        and (link.max_uses is None or link.uses < link.max_uses)
    )
    if not usable:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This invite link is invalid or has expired")
    return link, await session.get(Album, link.album_id)


@router.get("/invites/{token}", response_model=InvitePreview)
async def preview_invite(token: str, user: CurrentUser, session: Session) -> InvitePreview:
    link, album = await _usable_link(session, token)
    return InvitePreview(
        album_name=album.name, plan=album.plan, role=link.role, needs_password=link.password_hash is not None
    )


@router.post("/invites/{token}/join", response_model=JoinResult)
async def join(token: str, body: InviteJoin, user: CurrentUser, session: Session) -> JoinResult:
    link, album = await _usable_link(session, token)

    existing = await session.get(Membership, (album.id, user.id))
    if existing is not None:
        if ROLE_RANK[Role(existing.role)] >= ROLE_RANK[Role(link.role)]:
            return JoinResult(album_id=album.id, role=existing.role)  # already in, never downgrade

    if link.password_hash is not None:
        window_start = utcnow() - timedelta(minutes=settings.invite_attempt_window_minutes)
        failures = await session.scalar(
            select(func.count()).where(
                InviteAttempt.invite_id == link.id,
                InviteAttempt.user_id == user.id,
                InviteAttempt.created_at > window_start,
            )
        )
        if failures >= settings.invite_max_password_attempts:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many wrong passwords. Try again later.")
        if not body.password or not verify_password(body.password, link.password_hash):
            session.add(InviteAttempt(invite_id=link.id, user_id=user.id))
            await session.commit()
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Wrong password")

    if existing is not None:
        existing.role = link.role  # upgrade, e.g. viewer -> admin
    else:
        if album.plan == Plan.FREE and await member_count(session, album.id) >= settings.free_album_max_members:
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"This album already has {settings.free_album_max_members} members"
            )
        session.add(Membership(album_id=album.id, user_id=user.id, role=link.role))

    link.uses += 1
    touch_activity(album)
    await session.commit()
    return JoinResult(album_id=album.id, role=link.role)

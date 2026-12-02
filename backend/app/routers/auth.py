from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, func, select

from ..config import settings
from ..deps import SUSPENDED, CurrentUser, Session
from ..mailer import get_mailer
from ..models import Album, OtpCode, User, utcnow
from ..services import delete_album
from ..schemas import OtpRequest, OtpVerify, TokenOut, UserOut, UserUpdate
from ..security import create_access_token, hash_otp, new_otp_code

router = APIRouter(tags=["auth"])


@router.post("/auth/otp/request", status_code=status.HTTP_204_NO_CONTENT)
async def request_otp(body: OtpRequest, session: Session) -> None:
    email = body.email.lower()
    now = utcnow()
    if await session.scalar(select(User.id).where(User.email == email, User.banned_at.is_not(None))):
        raise HTTPException(status.HTTP_403_FORBIDDEN, SUSPENDED)
    recent = await session.scalar(
        select(func.count()).where(OtpCode.email == email, OtpCode.created_at > now - timedelta(hours=1))
    )
    if recent >= settings.otp_max_requests_per_hour:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many codes requested. Try again later.")

    code = new_otp_code()
    session.add(
        OtpCode(
            email=email,
            code_hash=hash_otp(email, code),
            expires_at=now + timedelta(minutes=settings.otp_ttl_minutes),
        )
    )
    await session.commit()
    await get_mailer().send(
        email,
        "Your Mosaic Gallery sign-in code",
        f"Your code is {code}. It expires in {settings.otp_ttl_minutes} minutes.",
    )


@router.post("/auth/otp/verify", response_model=TokenOut)
async def verify_otp(body: OtpVerify, session: Session) -> TokenOut:
    email = body.email.lower()
    otp = await session.scalar(
        select(OtpCode)
        .where(OtpCode.email == email, OtpCode.consumed.is_(False), OtpCode.expires_at > utcnow())
        .order_by(OtpCode.created_at.desc())
        .limit(1)
    )
    if otp is None or otp.attempts >= settings.otp_max_attempts:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Code expired. Request a new one.")

    otp.attempts += 1
    if otp.code_hash != hash_otp(email, body.code):
        await session.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Wrong code")

    otp.consumed = True
    user = await session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email)
        session.add(user)
    await session.commit()
    return TokenOut(access_token=create_access_token(user.id), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> User:
    return user


@router.patch("/me", response_model=UserOut)
async def update_me(body: UserUpdate, user: CurrentUser, session: Session) -> User:
    user.name = body.name.strip()
    await session.commit()
    return user


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(user: CurrentUser, session: Session) -> None:
    """Deletes the account (required by Google Play). Albums the user created are deleted with all
    their photos. In other albums, their photos stay and are shown as uploaded by a deleted user."""
    for album in await session.scalars(select(Album).where(Album.creator_id == user.id)):
        await delete_album(session, album)
    await session.execute(delete(OtpCode).where(OtpCode.email == user.email))
    await session.execute(delete(User).where(User.id == user.id))  # memberships cascade
    await session.commit()

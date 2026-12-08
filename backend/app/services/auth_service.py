from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.core.config import Settings
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.models.auth import RefreshToken, User, UserProfile
from app.models.finance import Account
from app.schemas.auth import (
    PasswordChangeRequest,
    ProfileUpdateRequest,
    RegisterRequest,
)


def _issue_tokens(
    db: Session,
    user: User,
    settings: Settings,
) -> tuple[str, int, str]:
    """Create a new access token and persisted refresh token."""
    access_token, expires_in = create_access_token(user.id, user.role, settings)
    raw_refresh, refresh_digest = generate_refresh_token()
    expires_at = datetime.now(timezone.utc) + timedelta(
        days=settings.refresh_token_expire_days
    )
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=refresh_digest,
            expires_at=expires_at,
        )
    )
    db.commit()
    return access_token, expires_in, raw_refresh


def register_user(
    db: Session,
    payload: RegisterRequest,
    settings: Settings,
) -> tuple[User, str, int, str]:
    """Register a new user, profile, default checking account, and session tokens."""
    email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "EMAIL_EXISTS", "message": "An account with this email already exists."},
        )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        is_active=True,
        role="user",
    )
    db.add(user)
    db.flush()

    db.add(UserProfile(user_id=user.id, full_name=payload.full_name.strip()))
    db.add(
        Account(
            user_id=user.id,
            name="Primary Checking",
            account_type="checking",
            currency="$",
            balance=Decimal("0.00"),
        )
    )
    db.flush()

    access_token, expires_in, raw_refresh = _issue_tokens(db, user, settings)
    user_loaded = db.scalar(
        select(User).options(selectinload(User.profile)).where(User.id == user.id)
    )
    return user_loaded, access_token, expires_in, raw_refresh


def authenticate_user(
    db: Session,
    email: str,
    password: str,
    settings: Settings,
) -> tuple[User, str, int, str]:
    """Verify credentials and issue access + refresh tokens."""
    normalized = email.strip().lower()
    user = db.scalar(
        select(User).options(selectinload(User.profile)).where(User.email == normalized)
    )
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "INACTIVE_USER", "message": "Account is deactivated."},
        )

    access_token, expires_in, raw_refresh = _issue_tokens(db, user, settings)
    return user, access_token, expires_in, raw_refresh


def rotate_refresh_token(
    db: Session,
    raw_refresh_token: str,
    settings: Settings,
) -> tuple[User, str, int, str]:
    """Rotate a valid refresh token; revoke all user sessions if reuse is detected."""
    digest = hash_refresh_token(raw_refresh_token)
    token_row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == digest))
    if token_row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_REFRESH_TOKEN", "message": "Invalid refresh token."},
        )

    now = datetime.now(timezone.utc)
    if token_row.revoked_at is not None:
        # Reuse detected: revoke all active refresh tokens for this user
        db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == token_row.user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "REFRESH_TOKEN_REUSED",
                "message": "Refresh token reuse detected. All sessions revoked.",
            },
        )

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "REFRESH_TOKEN_EXPIRED", "message": "Refresh token has expired."},
        )

    user = db.scalar(
        select(User).options(selectinload(User.profile)).where(User.id == token_row.user_id)
    )
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INACTIVE_USER", "message": "User account is inactive."},
        )

    raw_new, new_digest = generate_refresh_token()
    new_expires = now + timedelta(days=settings.refresh_token_expire_days)
    new_row = RefreshToken(
        user_id=user.id,
        token_hash=new_digest,
        expires_at=new_expires,
    )
    db.add(new_row)
    db.flush()

    token_row.revoked_at = now
    token_row.replaced_by_id = new_row.id
    access_token, expires_in = create_access_token(user.id, user.role, settings)
    db.commit()
    return user, access_token, expires_in, raw_new


def revoke_refresh_token(db: Session, raw_refresh_token: str | None) -> None:
    """Revoke a single refresh token on logout."""
    if not raw_refresh_token:
        return
    digest = hash_refresh_token(raw_refresh_token)
    token_row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == digest))
    if token_row is not None and token_row.revoked_at is None:
        token_row.revoked_at = datetime.now(timezone.utc)
        db.commit()


def update_user_profile(
    db: Session,
    user: User,
    payload: ProfileUpdateRequest,
) -> User:
    """Update profile fields for the authenticated user."""
    profile = user.profile
    if profile is None:
        profile = UserProfile(user_id=user.id)
        db.add(profile)
        db.flush()

    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(user)
    return user


def change_user_password(
    db: Session,
    user: User,
    payload: PasswordChangeRequest,
) -> None:
    """Verify current password, update hash, and revoke existing refresh tokens."""
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_PASSWORD", "message": "Current password is incorrect."},
        )
    user.password_hash = hash_password(payload.new_password)
    now = datetime.now(timezone.utc)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    db.commit()

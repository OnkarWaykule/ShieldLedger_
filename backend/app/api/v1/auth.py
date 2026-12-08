from __future__ import annotations

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.rate_limit import limit_requests
from app.db.session import get_db
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE_NAME = "shieldledger_refresh"


def _set_refresh_cookie(response: Response, raw_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=settings.app_env == "production",
        max_age=settings.refresh_token_expire_days * 86400,
        path=f"{settings.api_v1_prefix}/auth",
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=f"{settings.api_v1_prefix}/auth",
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Register a new user account and issue initial tokens."""
    user, access_token, expires_in, raw_refresh = auth_service.register_user(
        db, payload, settings
    )
    _set_refresh_cookie(response, raw_refresh, settings)
    return TokenResponse(access_token=access_token, expires_in=expires_in, user=user)


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(limit_requests("auth_login", max_requests=15, window_seconds=60))],
)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Authenticate with email and password."""
    user, access_token, expires_in, raw_refresh = auth_service.authenticate_user(
        db, payload.email, payload.password, settings
    )
    _set_refresh_cookie(response, raw_refresh, settings)
    return TokenResponse(access_token=access_token, expires_in=expires_in, user=user)


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    response: Response,
    refresh_cookie: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Rotate refresh token cookie and issue a fresh access token."""
    if not refresh_cookie:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "MISSING_REFRESH_TOKEN", "message": "Refresh cookie missing."},
        )
    user, access_token, expires_in, raw_new = auth_service.rotate_refresh_token(
        db, refresh_cookie, settings
    )
    _set_refresh_cookie(response, raw_new, settings)
    return TokenResponse(access_token=access_token, expires_in=expires_in, user=user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    refresh_cookie: str | None = Cookie(default=None, alias=REFRESH_COOKIE_NAME),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> None:
    """Revoke the active refresh token and clear its cookie."""
    auth_service.revoke_refresh_token(db, refresh_cookie)
    _clear_refresh_cookie(response, settings)

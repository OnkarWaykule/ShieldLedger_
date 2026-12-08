from __future__ import annotations

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db

router = APIRouter(prefix="/health", tags=["health"])


@router.get("", summary="Liveness check")
def health_live(settings: Settings = Depends(get_settings)) -> dict[str, str]:
    """Return service liveness status."""
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
    }


@router.get("/ready", summary="Readiness check (database connectivity)")
def health_ready(db: Session = Depends(get_db)):
    """Verify database connectivity before marking the service ready."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "unavailable", "database": "error"},
        )
    return {"status": "ready", "database": "ok"}

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.auth import User
from app.models.platform import MediaJob
from app.schemas.media import MediaJobCreate, MediaJobOut

router = APIRouter(prefix="/media", tags=["media"])


@router.post("/jobs", response_model=MediaJobOut, status_code=status.HTTP_202_ACCEPTED)
def create_media_job(
    payload: MediaJobCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Queue a background media rendering job for the isolated media-worker."""
    job = MediaJob(
        user_id=current_user.id,
        job_type=payload.job_type,
        status="queued",
        params_json=payload.params,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


@router.get("/jobs", response_model=list[MediaJobOut])
def list_media_jobs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List media rendering jobs owned by the authenticated user."""
    return list(
        db.scalars(
            select(MediaJob)
            .where(MediaJob.user_id == current_user.id)
            .order_by(MediaJob.created_at.desc())
            .limit(50)
        )
    )


@router.get("/jobs/{job_id}", response_model=MediaJobOut)
def get_media_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return status of a specific media job."""
    job = db.scalar(
        select(MediaJob).where(MediaJob.id == job_id, MediaJob.user_id == current_user.id)
    )
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MEDIA_JOB_NOT_FOUND", "message": "Media job not found."},
        )
    return job

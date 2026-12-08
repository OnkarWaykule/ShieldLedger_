from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.core.rate_limit import limit_requests
from app.db.session import get_db
from app.models.auth import User
from app.schemas.fraud import (
    FraudAuditLogOut,
    FraudBatchResponse,
    FraudPredictionListResponse,
    FraudPredictionOut,
    FraudReviewRequest,
    FraudScoreRequest,
)
from app.services import fraud_service

router = APIRouter(prefix="/fraud", tags=["fraud"])


@router.post("/score", response_model=FraudPredictionOut, status_code=status.HTTP_201_CREATED)
def score_transaction(
    payload: FraudScoreRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Score a single transaction with all 6 genuine balance fields."""
    return fraud_service.score_single_transaction(db, current_user, payload, settings)


@router.post(
    "/batch",
    response_model=FraudBatchResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_requests("fraud_batch", max_requests=10, window_seconds=60))],
)
async def score_batch(
    file: UploadFile = File(...),
    threshold: float | None = Form(default=None, ge=0.05, le=0.95),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Score a batch CSV containing the 6 required model columns."""
    raw_bytes = await file.read()
    file_id, total_rows, flagged_count, avg_prob, preview = fraud_service.score_batch_csv(
        db,
        current_user,
        file.filename or "batch.csv",
        raw_bytes,
        threshold,
        settings,
    )
    return FraudBatchResponse(
        batch_file_id=file_id,
        total_rows=total_rows,
        flagged_count=flagged_count,
        avg_probability=round(avg_prob, 6),
        model_version=settings.model_version,
        preview=preview,
    )


@router.get("/predictions", response_model=FraudPredictionListResponse)
def list_predictions(
    is_flagged: bool | None = None,
    review_status: Literal["pending", "confirmed_fraud", "false_positive"] | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items, total = fraud_service.list_predictions(
        db,
        current_user.id,
        is_flagged=is_flagged,
        review_status=review_status,
        limit=limit,
        offset=offset,
    )
    return FraudPredictionListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/predictions/{prediction_id}", response_model=FraudPredictionOut)
def get_prediction(
    prediction_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return fraud_service.get_prediction(db, current_user.id, prediction_id)


@router.patch("/predictions/{prediction_id}/review", response_model=FraudPredictionOut)
def review_prediction(
    prediction_id: UUID,
    payload: FraudReviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return fraud_service.review_prediction(db, current_user.id, prediction_id, payload)


@router.get("/predictions/{prediction_id}/audit", response_model=list[FraudAuditLogOut])
def get_prediction_audit(
    prediction_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return fraud_service.list_audit_logs(db, current_user.id, prediction_id)

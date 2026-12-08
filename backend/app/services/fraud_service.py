from __future__ import annotations

import importlib.util
import io
import sys
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from uuid import UUID

import joblib
import pandas as pd
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import Settings
from app.models.auth import User
from app.models.fraud import FraudAuditLog, FraudPrediction, FraudRiskSignal
from app.models.platform import Notification, UploadedFile
from app.schemas.fraud import FraudReviewRequest, FraudScoreRequest

ML_DIR = Path(__file__).resolve().parents[2] / "ml"
PIPELINE_PATH = ML_DIR / "fraud_detection_pipeline.pkl"
FEATURES_PATH = ML_DIR / "features.py"


def _load_features_module():
    """Load unmodified backend/ml/features.py and register it as 'features' for joblib."""
    if "features" in sys.modules:
        return sys.modules["features"]
    spec = importlib.util.spec_from_file_location("features", FEATURES_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load features module from {FEATURES_PATH}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["features"] = mod
    spec.loader.exec_module(mod)
    return mod


@lru_cache
def get_fraud_model():
    """Load and cache the trained HistGradientBoostingClassifier pipeline."""
    _load_features_module()
    return joblib.load(PIPELINE_PATH)


def compute_balance_warnings(
    tx_type: str,
    amount: float,
    old_orig: float,
    new_orig: float,
    old_dest: float,
    new_dest: float,
) -> list[str]:
    """Return deterministic balance reconciliation warnings separate from ML risk scores."""
    warnings: list[str] = []
    if tx_type in ("CASH_OUT", "TRANSFER", "PAYMENT", "DEBIT"):
        if amount > old_orig:
            warnings.append(
                f"Amount exceeds Sender Old Balance ({amount:,.2f} > {old_orig:,.2f})."
            )
        if new_orig > old_orig:
            warnings.append(
                "Sender New Balance is higher than Old Balance for an outgoing transaction."
            )
    elif tx_type == "CASH_IN" and new_orig < old_orig:
        warnings.append("Sender New Balance decreased during a CASH_IN transaction.")

    if tx_type == "TRANSFER" and new_dest < old_dest:
        warnings.append("Receiver New Balance is lower than Old Balance on a TRANSFER.")
    return warnings


def _to_dec(val: float, places: str = "0.01") -> Decimal:
    return Decimal(str(round(float(val), 6))).quantize(Decimal(places))


def _resolve_threshold(user: User, explicit: float | None) -> float:
    if explicit is not None:
        return explicit
    if user.profile is not None:
        return float(user.profile.default_fraud_threshold)
    return 0.50


def score_single_transaction(
    db: Session,
    user: User,
    payload: FraudScoreRequest,
    settings: Settings,
) -> FraudPrediction:
    """Score a single 6-field transaction and persist prediction, signals, and audit log."""
    features_mod = _load_features_module()
    model = get_fraud_model()
    threshold = _resolve_threshold(user, payload.threshold)

    input_df = pd.DataFrame(
        [
            {
                "type": payload.type,
                "amount": payload.amount,
                "oldbalanceOrg": payload.oldbalanceOrg,
                "newbalanceOrig": payload.newbalanceOrig,
                "oldbalanceDest": payload.oldbalanceDest,
                "newbalanceDest": payload.newbalanceDest,
            }
        ],
        columns=features_mod.REQUIRED_COLUMNS,
    )

    prob = float(model.predict_proba(input_df)[0, 1])
    is_flagged = prob >= threshold
    eng = features_mod.add_engineered_features(input_df).iloc[0]
    warnings = compute_balance_warnings(
        payload.type,
        payload.amount,
        payload.oldbalanceOrg,
        payload.newbalanceOrig,
        payload.oldbalanceDest,
        payload.newbalanceDest,
    )

    pred = FraudPrediction(
        user_id=user.id,
        tx_type=payload.type,
        amount=_to_dec(payload.amount),
        oldbalance_org=_to_dec(payload.oldbalanceOrg),
        newbalance_orig=_to_dec(payload.newbalanceOrig),
        oldbalance_dest=_to_dec(payload.oldbalanceDest),
        newbalance_dest=_to_dec(payload.newbalanceDest),
        fraud_prob=_to_dec(prob, "0.000001"),
        threshold_used=_to_dec(threshold),
        is_flagged=is_flagged,
        review_status="pending",
        model_version=settings.model_version,
        warnings_json=warnings,
    )
    db.add(pred)
    db.flush()

    db.add(
        FraudRiskSignal(
            prediction_id=pred.id,
            balance_diff_orig=_to_dec(float(eng["balanceDiffOrig"])),
            balance_diff_dest=_to_dec(float(eng["balanceDiffDest"])),
            orig_error=_to_dec(float(eng["origError"])),
            dest_error=_to_dec(float(eng["destError"])),
            is_orig_drained=bool(int(eng["isOrigDrained"])),
            amount_to_old_bal_orig=_to_dec(float(eng["amountToOldBalOrig"]), "0.000001"),
        )
    )
    db.add(
        FraudAuditLog(
            prediction_id=pred.id,
            actor_user_id=user.id,
            action="scored",
            new_status="pending",
            notes=f"Single prediction (prob={prob:.4f}, threshold={threshold:.2f})",
        )
    )
    if is_flagged:
        db.add(
            Notification(
                user_id=user.id,
                kind="fraud_alert",
                title=f"High-risk {payload.type} flagged ({prob:.1%})",
                body=f"Transaction of {payload.amount:,.2f} exceeded {threshold:.0%} threshold.",
            )
        )

    db.commit()
    return db.scalar(
        select(FraudPrediction)
        .options(selectinload(FraudPrediction.signals))
        .where(FraudPrediction.id == pred.id)
    )


def score_batch_csv(
    db: Session,
    user: User,
    filename: str,
    raw_bytes: bytes,
    threshold_override: float | None,
    settings: Settings,
) -> tuple[UUID, int, int, float, list[FraudPrediction]]:
    """Score a batch CSV containing REQUIRED_COLUMNS and persist predictions."""
    if len(raw_bytes) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail={
                "code": "FILE_TOO_LARGE",
                "message": f"CSV exceeds {settings.max_upload_mb} MB limit.",
            },
        )

    features_mod = _load_features_module()
    try:
        df = pd.read_csv(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_CSV", "message": f"Could not parse CSV: {exc}"},
        )

    missing = set(features_mod.REQUIRED_COLUMNS) - set(df.columns)
    if missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "MISSING_COLUMNS",
                "message": f"Missing required columns: {', '.join(sorted(missing))}",
            },
        )

    if df.empty:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_CSV", "message": "CSV contains no rows to score."},
        )

    model = get_fraud_model()
    threshold = _resolve_threshold(user, threshold_override)
    ordered_df = df[features_mod.REQUIRED_COLUMNS].copy()
    probs = model.predict_proba(ordered_df)[:, 1]
    eng_df = features_mod.add_engineered_features(ordered_df)

    upload = UploadedFile(
        user_id=user.id,
        purpose="fraud_batch_csv",
        original_filename=filename[:255],
        storage_path=f"memory://{filename[:200]}",
        size_bytes=len(raw_bytes),
        row_count=len(ordered_df),
        status="processed",
    )
    db.add(upload)
    db.flush()

    created_ids: list[UUID] = []
    flagged_count = 0

    for idx in range(len(ordered_df)):
        row = ordered_df.iloc[idx]
        eng = eng_df.iloc[idx]
        prob = float(probs[idx])
        is_flagged = prob >= threshold
        if is_flagged:
            flagged_count += 1

        warnings = compute_balance_warnings(
            str(row["type"]),
            float(row["amount"]),
            float(row["oldbalanceOrg"]),
            float(row["newbalanceOrig"]),
            float(row["oldbalanceDest"]),
            float(row["newbalanceDest"]),
        )
        pred = FraudPrediction(
            user_id=user.id,
            batch_file_id=upload.id,
            tx_type=str(row["type"]),
            amount=_to_dec(float(row["amount"])),
            oldbalance_org=_to_dec(float(row["oldbalanceOrg"])),
            newbalance_orig=_to_dec(float(row["newbalanceOrig"])),
            oldbalance_dest=_to_dec(float(row["oldbalanceDest"])),
            newbalance_dest=_to_dec(float(row["newbalanceDest"])),
            fraud_prob=_to_dec(prob, "0.000001"),
            threshold_used=_to_dec(threshold),
            is_flagged=is_flagged,
            review_status="pending",
            model_version=settings.model_version,
            warnings_json=warnings,
        )
        db.add(pred)
        db.flush()
        created_ids.append(pred.id)

        db.add(
            FraudRiskSignal(
                prediction_id=pred.id,
                balance_diff_orig=_to_dec(float(eng["balanceDiffOrig"])),
                balance_diff_dest=_to_dec(float(eng["balanceDiffDest"])),
                orig_error=_to_dec(float(eng["origError"])),
                dest_error=_to_dec(float(eng["destError"])),
                is_orig_drained=bool(int(eng["isOrigDrained"])),
                amount_to_old_bal_orig=_to_dec(float(eng["amountToOldBalOrig"]), "0.000001"),
            )
        )

    db.commit()

    preview = list(
        db.scalars(
            select(FraudPrediction)
            .options(selectinload(FraudPrediction.signals))
            .where(FraudPrediction.id.in_(created_ids[:50]))
            .order_by(FraudPrediction.created_at.desc())
        )
    )
    avg_prob = float(probs.mean())
    return upload.id, len(ordered_df), flagged_count, avg_prob, preview


def list_predictions(
    db: Session,
    user_id: UUID,
    is_flagged: bool | None = None,
    review_status: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[FraudPrediction], int]:
    stmt = (
        select(FraudPrediction)
        .options(selectinload(FraudPrediction.signals))
        .where(FraudPrediction.user_id == user_id)
    )
    count_stmt = select(func.count(FraudPrediction.id)).where(
        FraudPrediction.user_id == user_id
    )
    if is_flagged is not None:
        stmt = stmt.where(FraudPrediction.is_flagged == is_flagged)
        count_stmt = count_stmt.where(FraudPrediction.is_flagged == is_flagged)
    if review_status is not None:
        stmt = stmt.where(FraudPrediction.review_status == review_status)
        count_stmt = count_stmt.where(FraudPrediction.review_status == review_status)

    total = int(db.scalar(count_stmt) or 0)
    items = list(
        db.scalars(
            stmt.order_by(FraudPrediction.created_at.desc()).limit(limit).offset(offset)
        )
    )
    return items, total


def get_prediction(db: Session, user_id: UUID, prediction_id: UUID) -> FraudPrediction:
    pred = db.scalar(
        select(FraudPrediction)
        .options(selectinload(FraudPrediction.signals))
        .where(FraudPrediction.id == prediction_id, FraudPrediction.user_id == user_id)
    )
    if pred is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "PREDICTION_NOT_FOUND", "message": "Fraud prediction not found."},
        )
    return pred


def review_prediction(
    db: Session, user_id: UUID, prediction_id: UUID, payload: FraudReviewRequest
) -> FraudPrediction:
    pred = get_prediction(db, user_id, prediction_id)
    prev = pred.review_status
    pred.review_status = payload.review_status
    db.add(
        FraudAuditLog(
            prediction_id=pred.id,
            actor_user_id=user_id,
            action="reviewed",
            previous_status=prev,
            new_status=payload.review_status,
            notes=payload.notes.strip(),
        )
    )
    db.commit()
    db.refresh(pred)
    return pred


def list_audit_logs(db: Session, user_id: UUID, prediction_id: UUID) -> list[FraudAuditLog]:
    get_prediction(db, user_id, prediction_id)
    return list(
        db.scalars(
            select(FraudAuditLog)
            .where(FraudAuditLog.prediction_id == prediction_id)
            .order_by(FraudAuditLog.created_at.desc())
        )
    )


def list_notifications(
    db: Session, user_id: UUID, unread_only: bool = False
) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == user_id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    return list(db.scalars(stmt.order_by(Notification.created_at.desc()).limit(100)))


def mark_notification_read(
    db: Session, user_id: UUID, notification_id: UUID
) -> Notification:
    notif = db.scalar(
        select(Notification).where(
            Notification.id == notification_id, Notification.user_id == user_id
        )
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOTIFICATION_NOT_FOUND", "message": "Notification not found."},
        )
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif

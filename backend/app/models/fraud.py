from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_uuid, utcnow

JSONType = JSON().with_variant(JSONB(), "postgresql")


class FraudPrediction(Base):
    """ML fraud prediction record requiring all 6 genuine balance inputs."""

    __tablename__ = "fraud_predictions"
    __table_args__ = (
        CheckConstraint(
            "tx_type IN ('CASH_OUT', 'TRANSFER', 'PAYMENT', 'CASH_IN', 'DEBIT')",
            name="fraud_tx_type_valid",
        ),
        CheckConstraint(
            "review_status IN ('pending', 'confirmed_fraud', 'false_positive')",
            name="fraud_review_status_valid",
        ),
        Index("ix_fraud_predictions_user_created", "user_id", "created_at"),
        Index("ix_fraud_predictions_flagged", "user_id", "is_flagged"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=new_uuid)
    user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    batch_file_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("uploaded_files.id", ondelete="SET NULL"), nullable=True
    )
    tx_type: Mapped[str] = mapped_column(String(16), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    oldbalance_org: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    newbalance_orig: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    oldbalance_dest: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    newbalance_dest: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    fraud_prob: Mapped[Decimal] = mapped_column(Numeric(7, 6), nullable=False)
    threshold_used: Mapped[Decimal] = mapped_column(Numeric(4, 2), nullable=False)
    is_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False)
    review_status: Mapped[str] = mapped_column(
        String(20), default="pending", nullable=False
    )
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    warnings_json: Mapped[list[str]] = mapped_column(JSONType, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    signals: Mapped["FraudRiskSignal"] = relationship(
        back_populates="prediction", uselist=False, cascade="all, delete-orphan"
    )
    audit_logs: Mapped[list["FraudAuditLog"]] = relationship(
        back_populates="prediction", cascade="all, delete-orphan"
    )


class FraudRiskSignal(Base):
    """Derived risk features computed by features.add_engineered_features()."""

    __tablename__ = "fraud_risk_signals"

    prediction_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("fraud_predictions.id", ondelete="CASCADE"), primary_key=True
    )
    balance_diff_orig: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    balance_diff_dest: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    orig_error: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    dest_error: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    is_orig_drained: Mapped[bool] = mapped_column(Boolean, nullable=False)
    amount_to_old_bal_orig: Mapped[Decimal] = mapped_column(Numeric(14, 6), nullable=False)

    prediction: Mapped["FraudPrediction"] = relationship(back_populates="signals")


class FraudAuditLog(Base):
    """Immutable audit trail for fraud scoring and analyst review actions."""

    __tablename__ = "fraud_audit_logs"
    __table_args__ = (
        CheckConstraint(
            "action IN ('scored', 'reviewed', 'exported')",
            name="fraud_audit_action_valid",
        ),
        Index("ix_fraud_audit_logs_pred_created", "prediction_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=new_uuid)
    prediction_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("fraud_predictions.id", ondelete="CASCADE"), nullable=False
    )
    actor_user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(24), nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    new_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

    prediction: Mapped["FraudPrediction"] = relationship(back_populates="audit_logs")

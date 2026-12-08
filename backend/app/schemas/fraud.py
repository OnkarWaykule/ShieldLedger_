from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class FraudScoreRequest(BaseModel):
    """Strict 6-field input contract matching features.REQUIRED_COLUMNS."""

    type: Literal["CASH_OUT", "TRANSFER", "PAYMENT", "CASH_IN", "DEBIT"]
    amount: float = Field(ge=0.0)
    oldbalanceOrg: float = Field(ge=0.0)
    newbalanceOrig: float = Field(ge=0.0)
    oldbalanceDest: float = Field(ge=0.0)
    newbalanceDest: float = Field(ge=0.0)
    threshold: float | None = Field(default=None, ge=0.05, le=0.95)


class FraudSignalsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    balance_diff_orig: Decimal
    balance_diff_dest: Decimal
    orig_error: Decimal
    dest_error: Decimal
    is_orig_drained: bool
    amount_to_old_bal_orig: Decimal


class FraudPredictionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    batch_file_id: UUID | None
    tx_type: str
    amount: Decimal
    oldbalance_org: Decimal
    newbalance_orig: Decimal
    oldbalance_dest: Decimal
    newbalance_dest: Decimal
    fraud_prob: Decimal
    threshold_used: Decimal
    is_flagged: bool
    review_status: str
    model_version: str
    warnings_json: list[str]
    created_at: datetime
    signals: FraudSignalsOut | None = None


class FraudPredictionListResponse(BaseModel):
    items: list[FraudPredictionOut]
    total: int
    limit: int
    offset: int


class FraudBatchResponse(BaseModel):
    batch_file_id: UUID
    total_rows: int
    flagged_count: int
    avg_probability: float
    model_version: str
    preview: list[FraudPredictionOut]


class FraudReviewRequest(BaseModel):
    review_status: Literal["pending", "confirmed_fraud", "false_positive"]
    notes: str = Field(default="", max_length=1000)


class FraudAuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    prediction_id: UUID
    actor_user_id: UUID
    action: str
    previous_status: str | None
    new_status: str | None
    notes: str
    created_at: datetime


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: str
    title: str
    body: str
    is_read: bool
    created_at: datetime

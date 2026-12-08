from __future__ import annotations

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.auth import User
from app.schemas.finance import (
    AnalyticsSummaryOut,
    CashflowPoint,
    CategoryBreakdownPoint,
    HealthScoreOut,
)
from app.services import finance_service

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=AnalyticsSummaryOut)
def get_summary(
    start_date: date | None = None,
    end_date: date | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.get_analytics_summary(db, current_user.id, start_date, end_date)


@router.get("/cashflow", response_model=list[CashflowPoint])
def get_cashflow(
    granularity: Literal["day", "week", "month", "year"] = "month",
    start_date: date | None = None,
    end_date: date | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.get_cashflow_series(
        db, current_user.id, granularity=granularity, start_date=start_date, end_date=end_date
    )


@router.get("/categories", response_model=list[CategoryBreakdownPoint])
def get_categories_breakdown(
    tx_kind: Literal["Income", "Expense"] = "Expense",
    start_date: date | None = None,
    end_date: date | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.get_category_breakdown(
        db, current_user.id, tx_kind=tx_kind, start_date=start_date, end_date=end_date
    )


@router.get("/health-score", response_model=HealthScoreOut)
def get_health_score(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.get_health_score(db, current_user.id)

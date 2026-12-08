from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.auth import User
from app.schemas.finance import BudgetOut, BudgetProgressOut, BudgetUpsert
from app.services import finance_service

router = APIRouter(prefix="/budgets", tags=["budgets"])


@router.get("", response_model=list[BudgetProgressOut])
@router.get("/progress", response_model=list[BudgetProgressOut])
def get_budgets_progress(
    period_month: date | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.list_budgets_with_progress(db, current_user.id, period_month)


@router.put("/{category_id}", response_model=BudgetOut)
def upsert_budget(
    category_id: UUID,
    payload: BudgetUpsert,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.upsert_budget(db, current_user.id, category_id, payload)

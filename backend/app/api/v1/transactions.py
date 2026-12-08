from __future__ import annotations

from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.auth import User
from app.schemas.finance import (
    CsvImportResponse,
    TransactionCreate,
    TransactionListResponse,
    TransactionOut,
    TransactionUpdate,
)
from app.services import finance_service

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("", response_model=TransactionListResponse)
def list_transactions(
    start_date: date | None = None,
    end_date: date | None = None,
    tx_kind: Literal["Income", "Expense"] | None = None,
    category_id: UUID | None = None,
    account_id: UUID | None = None,
    search: str | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items, total = finance_service.list_transactions(
        db,
        current_user.id,
        start_date=start_date,
        end_date=end_date,
        tx_kind=tx_kind,
        category_id=category_id,
        account_id=account_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    return TransactionListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.create_transaction(db, current_user.id, payload)


@router.patch("/{tx_id}", response_model=TransactionOut)
def update_transaction(
    tx_id: UUID,
    payload: TransactionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return finance_service.update_transaction(db, current_user.id, tx_id, payload)


@router.delete("/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    tx_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    finance_service.delete_transaction(db, current_user.id, tx_id)


@router.post("/import-csv", response_model=CsvImportResponse, status_code=status.HTTP_201_CREATED)
async def import_csv(
    account_id: UUID = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    raw_bytes = await file.read()
    count, file_id = finance_service.import_transactions_csv(
        db,
        current_user.id,
        account_id,
        file.filename or "import.csv",
        raw_bytes,
        settings.max_upload_mb,
    )
    return CsvImportResponse(imported_count=count, file_id=file_id)


@router.get("/export-csv")
def export_csv(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    csv_text = finance_service.export_transactions_csv(db, current_user.id)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="shieldledger_transactions.csv"'},
    )

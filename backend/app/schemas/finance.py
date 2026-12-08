from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    account_type: Literal["checking", "savings", "card", "cash", "investment"] = "checking"
    currency: Literal["$", "₹", "€", "£"] = "$"
    balance: Decimal = Field(default=Decimal("0.00"), max_digits=14, decimal_places=2)


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    account_type: Literal["checking", "savings", "card", "cash", "investment"] | None = None
    currency: Literal["$", "₹", "€", "£"] | None = None
    is_archived: bool | None = None


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    account_type: str
    currency: str
    balance: Decimal
    is_archived: bool
    created_at: datetime
    updated_at: datetime


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    kind: Literal["Income", "Expense"]


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    kind: str
    is_system: bool


class TransactionCreate(BaseModel):
    account_id: UUID
    category_id: UUID
    tx_date: date
    tx_kind: Literal["Income", "Expense"]
    amount: Decimal = Field(ge=Decimal("0.00"), max_digits=14, decimal_places=2)
    payment_method: Literal["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"] = "PAYMENT"
    description: str = Field(default="", max_length=500)


class TransactionUpdate(BaseModel):
    account_id: UUID | None = None
    category_id: UUID | None = None
    tx_date: date | None = None
    tx_kind: Literal["Income", "Expense"] | None = None
    amount: Decimal | None = Field(default=None, ge=Decimal("0.00"), max_digits=14, decimal_places=2)
    payment_method: Literal["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"] | None = None
    description: str | None = Field(default=None, max_length=500)


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    account_id: UUID
    category_id: UUID
    tx_date: date
    tx_kind: str
    amount: Decimal
    payment_method: str
    description: str
    created_at: datetime
    updated_at: datetime


class TransactionListResponse(BaseModel):
    items: list[TransactionOut]
    total: int
    limit: int
    offset: int


class CsvImportResponse(BaseModel):
    imported_count: int
    file_id: UUID


class BudgetUpsert(BaseModel):
    period_month: date
    monthly_limit: Decimal = Field(ge=Decimal("0.00"), max_digits=14, decimal_places=2)


class BudgetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    category_id: UUID
    period_month: date
    monthly_limit: Decimal
    created_at: datetime
    updated_at: datetime


class BudgetProgressOut(BaseModel):
    category_id: UUID
    category_name: str
    period_month: date
    monthly_limit: Decimal
    spent: Decimal
    remaining: Decimal
    utilization_pct: float
    status: Literal["ok", "warning", "exceeded"]


class AnalyticsSummaryOut(BaseModel):
    total_income: Decimal
    total_expenses: Decimal
    net_savings: Decimal
    savings_rate_pct: float
    transaction_count: int


class CashflowPoint(BaseModel):
    period: str
    income: Decimal
    expenses: Decimal
    net: Decimal


class CategoryBreakdownPoint(BaseModel):
    category_id: UUID
    category_name: str
    total: Decimal
    share_pct: float


class HealthScoreOut(BaseModel):
    score: int
    savings_rate_pct: float
    budget_adherence_pct: float
    status: Literal["excellent", "good", "fair", "needs_attention"]

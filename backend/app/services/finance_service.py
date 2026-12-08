from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.finance import Account, Budget, Category, Transaction
from app.models.platform import Notification, UploadedFile
from app.schemas.finance import (
    AccountCreate,
    AccountUpdate,
    AnalyticsSummaryOut,
    BudgetProgressOut,
    BudgetUpsert,
    CashflowPoint,
    CategoryBreakdownPoint,
    CategoryCreate,
    HealthScoreOut,
    TransactionCreate,
    TransactionUpdate,
)

DEFAULT_INCOME_CATEGORIES = [
    "Salary",
    "Freelance",
    "Investments",
    "Refunds",
    "Other Income",
]
DEFAULT_EXPENSE_CATEGORIES = [
    "Housing & Rent",
    "Food & Dining",
    "Transportation",
    "Utilities & Bills",
    "Shopping",
    "Healthcare",
    "Entertainment",
    "Transfers & Remittance",
    "Other Expense",
]
VALID_PAYMENT_METHODS = {"PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"}
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _sanitize_csv_cell(value: str) -> str:
    """Neutralize spreadsheet formula injection on CSV export."""
    if value and value[0] in FORMULA_PREFIXES:
        return "'" + value
    return value


def ensure_system_categories(db: Session) -> None:
    """Seed default system categories if none exist."""
    existing = db.scalar(select(func.count(Category.id)).where(Category.is_system.is_(True)))
    if existing and existing > 0:
        return
    for name in DEFAULT_INCOME_CATEGORIES:
        db.add(Category(user_id=None, name=name, kind="Income", is_system=True))
    for name in DEFAULT_EXPENSE_CATEGORIES:
        db.add(Category(user_id=None, name=name, kind="Expense", is_system=True))
    db.commit()


# --- Accounts ---


def list_accounts(db: Session, user_id: UUID) -> list[Account]:
    return list(
        db.scalars(
            select(Account)
            .where(Account.user_id == user_id)
            .order_by(Account.is_archived, Account.created_at)
        )
    )


def get_user_account(db: Session, user_id: UUID, account_id: UUID) -> Account:
    account = db.scalar(
        select(Account).where(Account.id == account_id, Account.user_id == user_id)
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ACCOUNT_NOT_FOUND", "message": "Account not found."},
        )
    return account


def create_account(db: Session, user_id: UUID, payload: AccountCreate) -> Account:
    account = Account(user_id=user_id, **payload.model_dump())
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def update_account(
    db: Session, user_id: UUID, account_id: UUID, payload: AccountUpdate
) -> Account:
    account = get_user_account(db, user_id, account_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(account, field, value)
    db.commit()
    db.refresh(account)
    return account


def delete_account(db: Session, user_id: UUID, account_id: UUID) -> None:
    account = get_user_account(db, user_id, account_id)
    tx_count = db.scalar(
        select(func.count(Transaction.id)).where(Transaction.account_id == account.id)
    )
    if tx_count and tx_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "ACCOUNT_HAS_TRANSACTIONS",
                "message": "Archive the account instead of deleting while transactions exist.",
            },
        )
    db.delete(account)
    db.commit()


# --- Categories ---


def list_categories(db: Session, user_id: UUID) -> list[Category]:
    ensure_system_categories(db)
    return list(
        db.scalars(
            select(Category)
            .where(or_(Category.is_system.is_(True), Category.user_id == user_id))
            .order_by(Category.kind, Category.name)
        )
    )


def get_accessible_category(db: Session, user_id: UUID, category_id: UUID) -> Category:
    ensure_system_categories(db)
    cat = db.scalar(
        select(Category).where(
            Category.id == category_id,
            or_(Category.is_system.is_(True), Category.user_id == user_id),
        )
    )
    if cat is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "CATEGORY_NOT_FOUND", "message": "Category not found."},
        )
    return cat


def create_category(db: Session, user_id: UUID, payload: CategoryCreate) -> Category:
    ensure_system_categories(db)
    name = payload.name.strip()
    existing = db.scalar(
        select(Category).where(
            Category.kind == payload.kind,
            func.lower(Category.name) == name.lower(),
            or_(Category.is_system.is_(True), Category.user_id == user_id),
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "CATEGORY_EXISTS", "message": "Category already exists."},
        )
    cat = Category(user_id=user_id, name=name, kind=payload.kind, is_system=False)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


# --- Transactions ---


def _apply_balance_delta(account: Account, tx_kind: str, amount: Decimal, sign: int = 1) -> None:
    delta = amount if tx_kind == "Income" else -amount
    account.balance = account.balance + (delta * sign)


def _check_budget_alert(
    db: Session, user_id: UUID, category: Category, tx_date: date
) -> None:
    if category.kind != "Expense":
        return
    month_start = tx_date.replace(day=1)
    budget = db.scalar(
        select(Budget).where(
            Budget.user_id == user_id,
            Budget.category_id == category.id,
            Budget.period_month == month_start,
        )
    )
    if budget is None or budget.monthly_limit <= 0:
        return

    next_month = (month_start + timedelta(days=32)).replace(day=1)
    spent = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount), 0)).where(
            Transaction.user_id == user_id,
            Transaction.category_id == category.id,
            Transaction.tx_kind == "Expense",
            Transaction.tx_date >= month_start,
            Transaction.tx_date < next_month,
        )
    )
    spent_dec = Decimal(str(spent))
    ratio = spent_dec / budget.monthly_limit
    if ratio >= Decimal("1.0"):
        db.add(
            Notification(
                user_id=user_id,
                kind="budget_warning",
                title=f"Budget exceeded: {category.name}",
                body=f"Spent {spent_dec:.2f} of {budget.monthly_limit:.2f} for {month_start:%B %Y}.",
            )
        )
    elif ratio >= Decimal("0.8"):
        db.add(
            Notification(
                user_id=user_id,
                kind="budget_warning",
                title=f"Approaching budget: {category.name}",
                body=f"Reached {ratio * 100:.0f}% of your {category.name} budget.",
            )
        )


def list_transactions(
    db: Session,
    user_id: UUID,
    start_date: date | None = None,
    end_date: date | None = None,
    tx_kind: str | None = None,
    category_id: UUID | None = None,
    account_id: UUID | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Transaction], int]:
    stmt = select(Transaction).where(Transaction.user_id == user_id)
    count_stmt = select(func.count(Transaction.id)).where(Transaction.user_id == user_id)

    filters = []
    if start_date is not None:
        filters.append(Transaction.tx_date >= start_date)
    if end_date is not None:
        filters.append(Transaction.tx_date <= end_date)
    if tx_kind is not None:
        filters.append(Transaction.tx_kind == tx_kind)
    if category_id is not None:
        filters.append(Transaction.category_id == category_id)
    if account_id is not None:
        filters.append(Transaction.account_id == account_id)
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(Transaction.description.ilike(pattern))

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    items = list(
        db.scalars(
            stmt.order_by(Transaction.tx_date.desc(), Transaction.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    )
    return items, total


def create_transaction(
    db: Session, user_id: UUID, payload: TransactionCreate
) -> Transaction:
    account = get_user_account(db, user_id, payload.account_id)
    category = get_accessible_category(db, user_id, payload.category_id)
    if category.kind != payload.tx_kind:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "CATEGORY_KIND_MISMATCH",
                "message": f"Category '{category.name}' is for {category.kind}, not {payload.tx_kind}.",
            },
        )

    tx = Transaction(user_id=user_id, **payload.model_dump())
    db.add(tx)
    _apply_balance_delta(account, tx.tx_kind, tx.amount, sign=1)
    db.flush()
    _check_budget_alert(db, user_id, category, tx.tx_date)
    db.commit()
    db.refresh(tx)
    return tx


def update_transaction(
    db: Session, user_id: UUID, tx_id: UUID, payload: TransactionUpdate
) -> Transaction:
    tx = db.scalar(
        select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id)
    )
    if tx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "TRANSACTION_NOT_FOUND", "message": "Transaction not found."},
        )

    old_account = get_user_account(db, user_id, tx.account_id)
    _apply_balance_delta(old_account, tx.tx_kind, tx.amount, sign=-1)

    updates = payload.model_dump(exclude_unset=True)
    new_account_id = updates.get("account_id", tx.account_id)
    new_category_id = updates.get("category_id", tx.category_id)
    new_kind = updates.get("tx_kind", tx.tx_kind)

    new_account = get_user_account(db, user_id, new_account_id)
    new_category = get_accessible_category(db, user_id, new_category_id)
    if new_category.kind != new_kind:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "CATEGORY_KIND_MISMATCH",
                "message": f"Category '{new_category.name}' is for {new_category.kind}, not {new_kind}.",
            },
        )

    for field, value in updates.items():
        setattr(tx, field, value)

    _apply_balance_delta(new_account, tx.tx_kind, tx.amount, sign=1)
    db.commit()
    db.refresh(tx)
    return tx


def delete_transaction(db: Session, user_id: UUID, tx_id: UUID) -> None:
    tx = db.scalar(
        select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id)
    )
    if tx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "TRANSACTION_NOT_FOUND", "message": "Transaction not found."},
        )
    account = get_user_account(db, user_id, tx.account_id)
    _apply_balance_delta(account, tx.tx_kind, tx.amount, sign=-1)
    db.delete(tx)
    db.commit()


def import_transactions_csv(
    db: Session,
    user_id: UUID,
    account_id: UUID,
    filename: str,
    raw_bytes: bytes,
    max_upload_mb: int,
) -> tuple[int, UUID]:
    if len(raw_bytes) > max_upload_mb * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail={"code": "FILE_TOO_LARGE", "message": f"CSV exceeds {max_upload_mb} MB limit."},
        )

    account = get_user_account(db, user_id, account_id)
    ensure_system_categories(db)
    text_stream = io.StringIO(raw_bytes.decode("utf-8-sig"))
    reader = csv.DictReader(text_stream)
    required = {"tx_date", "tx_kind", "category", "amount", "payment_method"}
    if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_CSV_HEADER",
                "message": "CSV must include: tx_date, tx_kind, category, amount, payment_method.",
            },
        )

    cats = list_categories(db, user_id)
    cat_map = {(c.kind, c.name.lower()): c for c in cats}
    imported = 0

    for row in reader:
        kind = row["tx_kind"].strip()
        if kind not in ("Income", "Expense"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_TX_KIND", "message": f"Invalid tx_kind: {kind}"},
            )
        method = row["payment_method"].strip()
        if method not in VALID_PAYMENT_METHODS:
            method = "PAYMENT"
        cat_name = row["category"].strip()
        cat = cat_map.get((kind, cat_name.lower()))
        if cat is None:
            cat = Category(user_id=user_id, name=cat_name, kind=kind, is_system=False)
            db.add(cat)
            db.flush()
            cat_map[(kind, cat_name.lower())] = cat

        amt = Decimal(str(row["amount"]).strip()).quantize(Decimal("0.01"))
        if amt < 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "NEGATIVE_AMOUNT", "message": "CSV amounts must be non-negative."},
            )
        tx = Transaction(
            user_id=user_id,
            account_id=account.id,
            category_id=cat.id,
            tx_date=date.fromisoformat(row["tx_date"].strip()[:10]),
            tx_kind=kind,
            amount=amt,
            payment_method=method,
            description=(row.get("description") or "").strip()[:500],
        )
        db.add(tx)
        _apply_balance_delta(account, kind, amt, sign=1)
        imported += 1

    upload = UploadedFile(
        user_id=user_id,
        purpose="finance_csv",
        original_filename=filename[:255],
        storage_path=f"memory://{filename[:200]}",
        size_bytes=len(raw_bytes),
        row_count=imported,
        status="processed",
    )
    db.add(upload)
    db.commit()
    db.refresh(upload)
    return imported, upload.id


def export_transactions_csv(db: Session, user_id: UUID) -> str:
    items, _ = list_transactions(db, user_id, limit=10000, offset=0)
    cats = {c.id: c.name for c in list_categories(db, user_id)}
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["tx_date", "tx_kind", "category", "amount", "payment_method", "description"])
    for tx in items:
        writer.writerow(
            [
                tx.tx_date.isoformat(),
                _sanitize_csv_cell(tx.tx_kind),
                _sanitize_csv_cell(cats.get(tx.category_id, "")),
                f"{tx.amount:.2f}",
                _sanitize_csv_cell(tx.payment_method),
                _sanitize_csv_cell(tx.description),
            ]
        )
    return buf.getvalue()


# --- Budgets ---


def upsert_budget(
    db: Session, user_id: UUID, category_id: UUID, payload: BudgetUpsert
) -> Budget:
    category = get_accessible_category(db, user_id, category_id)
    if category.kind != "Expense":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_BUDGET_CATEGORY", "message": "Budgets apply only to Expense categories."},
        )
    month_start = payload.period_month.replace(day=1)
    budget = db.scalar(
        select(Budget).where(
            Budget.user_id == user_id,
            Budget.category_id == category_id,
            Budget.period_month == month_start,
        )
    )
    if budget is None:
        budget = Budget(
            user_id=user_id,
            category_id=category_id,
            period_month=month_start,
            monthly_limit=payload.monthly_limit,
        )
        db.add(budget)
    else:
        budget.monthly_limit = payload.monthly_limit
    db.commit()
    db.refresh(budget)
    return budget


def list_budgets_with_progress(
    db: Session, user_id: UUID, period_month: date | None = None
) -> list[BudgetProgressOut]:
    month_start = (period_month or date.today()).replace(day=1)
    next_month = (month_start + timedelta(days=32)).replace(day=1)

    budgets = list(
        db.scalars(
            select(Budget).where(
                Budget.user_id == user_id,
                Budget.period_month == month_start,
            )
        )
    )
    if not budgets:
        return []

    cats = {c.id: c.name for c in list_categories(db, user_id)}
    spent_rows = db.execute(
        select(Transaction.category_id, func.coalesce(func.sum(Transaction.amount), 0))
        .where(
            Transaction.user_id == user_id,
            Transaction.tx_kind == "Expense",
            Transaction.tx_date >= month_start,
            Transaction.tx_date < next_month,
        )
        .group_by(Transaction.category_id)
    ).all()
    spent_map = {cid: Decimal(str(total)).quantize(Decimal("0.01")) for cid, total in spent_rows}

    out: list[BudgetProgressOut] = []
    for b in budgets:
        spent = spent_map.get(b.category_id, Decimal("0.00"))
        remaining = b.monthly_limit - spent
        pct = float((spent / b.monthly_limit) * 100) if b.monthly_limit > 0 else 0.0
        if pct >= 100.0:
            b_status = "exceeded"
        elif pct >= 80.0:
            b_status = "warning"
        else:
            b_status = "ok"
        out.append(
            BudgetProgressOut(
                category_id=b.category_id,
                category_name=cats.get(b.category_id, "Unknown"),
                period_month=b.period_month,
                monthly_limit=b.monthly_limit,
                spent=spent,
                remaining=remaining,
                utilization_pct=round(pct, 1),
                status=b_status,
            )
        )
    return out


# --- Analytics ---


def _period_key(d: date, granularity: str) -> str:
    if granularity == "day":
        return d.isoformat()
    if granularity == "week":
        iso = d.isocalendar()
        return f"{iso.year}-W{iso.week:02d}"
    if granularity == "year":
        return f"{d.year}"
    return f"{d.year}-{d.month:02d}"


def get_analytics_summary(
    db: Session, user_id: UUID, start_date: date | None = None, end_date: date | None = None
) -> AnalyticsSummaryOut:
    items, total_count = list_transactions(
        db, user_id, start_date=start_date, end_date=end_date, limit=100000, offset=0
    )
    income = sum((t.amount for t in items if t.tx_kind == "Income"), Decimal("0.00"))
    expenses = sum((t.amount for t in items if t.tx_kind == "Expense"), Decimal("0.00"))
    net = income - expenses
    rate = float((net / income) * 100) if income > 0 else 0.0
    return AnalyticsSummaryOut(
        total_income=income,
        total_expenses=expenses,
        net_savings=net,
        savings_rate_pct=round(rate, 2),
        transaction_count=total_count,
    )


def get_cashflow_series(
    db: Session,
    user_id: UUID,
    granularity: str = "month",
    start_date: date | None = None,
    end_date: date | None = None,
) -> list[CashflowPoint]:
    items, _ = list_transactions(
        db, user_id, start_date=start_date, end_date=end_date, limit=100000, offset=0
    )
    buckets: dict[str, dict[str, Decimal]] = defaultdict(
        lambda: {"Income": Decimal("0.00"), "Expense": Decimal("0.00")}
    )
    for tx in items:
        key = _period_key(tx.tx_date, granularity)
        buckets[key][tx.tx_kind] += tx.amount

    return [
        CashflowPoint(
            period=k,
            income=v["Income"],
            expenses=v["Expense"],
            net=v["Income"] - v["Expense"],
        )
        for k, v in sorted(buckets.items())
    ]


def get_category_breakdown(
    db: Session,
    user_id: UUID,
    tx_kind: str = "Expense",
    start_date: date | None = None,
    end_date: date | None = None,
) -> list[CategoryBreakdownPoint]:
    items, _ = list_transactions(
        db, user_id, start_date=start_date, end_date=end_date, tx_kind=tx_kind, limit=100000, offset=0
    )
    cats = {c.id: c.name for c in list_categories(db, user_id)}
    totals: dict[UUID, Decimal] = defaultdict(lambda: Decimal("0.00"))
    for tx in items:
        totals[tx.category_id] += tx.amount
    grand = sum(totals.values(), Decimal("0.00"))
    return [
        CategoryBreakdownPoint(
            category_id=cid,
            category_name=cats.get(cid, "Unknown"),
            total=amt,
            share_pct=round(float((amt / grand) * 100) if grand > 0 else 0.0, 2),
        )
        for cid, amt in sorted(totals.items(), key=lambda kv: kv[1], reverse=True)
    ]


def get_health_score(db: Session, user_id: UUID) -> HealthScoreOut:
    summary = get_analytics_summary(db, user_id)
    budgets = list_budgets_with_progress(db, user_id)
    if budgets:
        on_track = sum(1 for b in budgets if b.status != "exceeded")
        adherence = (on_track / len(budgets)) * 100.0
    else:
        adherence = 100.0

    savings_component = max(0.0, min(50.0, summary.savings_rate_pct * 1.5))
    budget_component = (adherence / 100.0) * 50.0
    score = int(round(savings_component + budget_component))
    if score >= 80:
        h_status = "excellent"
    elif score >= 60:
        h_status = "good"
    elif score >= 40:
        h_status = "fair"
    else:
        h_status = "needs_attention"

    return HealthScoreOut(
        score=score,
        savings_rate_pct=summary.savings_rate_pct,
        budget_adherence_pct=round(adherence, 1),
        status=h_status,
    )

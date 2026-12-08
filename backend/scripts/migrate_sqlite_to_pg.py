from __future__ import annotations

import argparse
import hashlib
import shutil
import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from uuid import UUID

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.models import (
    Account,
    Budget,
    Category,
    FraudAuditLog,
    FraudPrediction,
    FraudRiskSignal,
    Transaction,
    User,
    UserProfile,
)


@dataclass
class MigrationReport:
    """Summary of migrated records and parity checks."""

    backup_path: Path
    backup_sha256: str
    transactions_migrated: int
    budgets_migrated: int
    fraud_logs_migrated: int
    tx_total_source: Decimal
    tx_total_target: Decimal
    budget_total_source: Decimal
    budget_total_target: Decimal


def backup_sqlite(source_db: Path, backup_dir: Path) -> tuple[Path, str]:
    """Create a timestamped backup of the source SQLite file and return (path, sha256)."""
    if not source_db.exists():
        raise FileNotFoundError(f"Source SQLite database not found: {source_db}")
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dest = backup_dir / f"{source_db.stem}_{stamp}{source_db.suffix}"
    shutil.copy2(source_db, dest)
    digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    (dest.with_suffix(dest.suffix + ".sha256")).write_text(f"{digest}  {dest.name}\n", encoding="utf-8")
    return dest, digest


def _to_decimal(val: float | int | str, places: str = "0.01") -> Decimal:
    return Decimal(str(val)).quantize(Decimal(places))


def _compute_signals(
    amount: Decimal,
    old_orig: Decimal,
    new_orig: Decimal,
    old_dest: Decimal,
    new_dest: Decimal,
) -> dict[str, Decimal | bool]:
    diff_orig = old_orig - new_orig
    diff_dest = new_dest - old_dest
    orig_err = diff_orig - amount
    dest_err = diff_dest - amount
    drained = old_orig > Decimal("0") and new_orig == Decimal("0")
    ratio = (
        (amount / old_orig).quantize(Decimal("0.000001"))
        if old_orig > Decimal("0")
        else Decimal("0.000000")
    )
    return {
        "balance_diff_orig": diff_orig,
        "balance_diff_dest": diff_dest,
        "orig_error": orig_err,
        "dest_error": dest_err,
        "is_orig_drained": drained,
        "amount_to_old_bal_orig": ratio,
    }


def migrate_sqlite_to_target(
    source_db: Path,
    target_url: str,
    owner_email: str = "migrated@shieldledger.local",
    backup_dir: Path | None = None,
    model_version: str = "legacy-hgb-v1",
) -> MigrationReport:
    """Migrate legacy SQLite finance_tracker.db into target SQLAlchemy database with parity checks."""
    bkp_dir = backup_dir or (source_db.parent / "backups")
    backup_path, backup_sha256 = backup_sqlite(source_db, bkp_dir)

    src_conn = sqlite3.connect(f"file:{source_db.resolve()}?mode=ro", uri=True)
    src_conn.row_factory = sqlite3.Row

    try:
        tx_rows = src_conn.execute(
            "SELECT id, tx_date, tx_kind, category, amount, payment_method, description FROM transactions"
        ).fetchall()
        budget_rows = src_conn.execute(
            "SELECT category, monthly_limit FROM budgets"
        ).fetchall()
        fraud_rows = src_conn.execute(
            "SELECT id, checked_at, tx_type, amount, oldbalanceOrg, newbalanceOrig, "
            "oldbalanceDest, newbalanceDest, fraud_prob, threshold, is_fraud FROM fraud_logs"
        ).fetchall()
    finally:
        src_conn.close()

    src_tx_sum = sum((_to_decimal(r["amount"]) for r in tx_rows), Decimal("0.00"))
    src_budget_sum = sum((_to_decimal(r["monthly_limit"]) for r in budget_rows), Decimal("0.00"))

    engine = create_engine(target_url)
    current_month = date.today().replace(day=1)

    with Session(engine) as session:
        user = session.scalar(select(User).where(User.email == owner_email))
        if user is None:
            user = User(
                email=owner_email,
                password_hash="!MIGRATED_ACCOUNT_RESET_REQUIRED",
                is_active=True,
                role="user",
            )
            session.add(user)
            session.flush()
            session.add(UserProfile(user_id=user.id, full_name="Migrated User"))

        account = session.scalar(
            select(Account).where(Account.user_id == user.id, Account.name == "Primary Account")
        )
        if account is None:
            account = Account(
                user_id=user.id,
                name="Primary Account",
                account_type="checking",
                currency="$",
                balance=Decimal("0.00"),
            )
            session.add(account)
            session.flush()

        cat_cache: dict[tuple[str, str], UUID] = {}

        def get_or_create_category(name: str, kind: str) -> UUID:
            key = (kind, name)
            if key in cat_cache:
                return cat_cache[key]
            existing = session.scalar(
                select(Category).where(
                    Category.user_id == user.id,
                    Category.kind == kind,
                    Category.name == name,
                )
            )
            if existing is None:
                existing = Category(user_id=user.id, name=name, kind=kind, is_system=False)
                session.add(existing)
                session.flush()
            cat_cache[key] = existing.id
            return existing.id

        for r in tx_rows:
            cat_id = get_or_create_category(r["category"], r["tx_kind"])
            session.add(
                Transaction(
                    user_id=user.id,
                    account_id=account.id,
                    category_id=cat_id,
                    tx_date=date.fromisoformat(str(r["tx_date"])[:10]),
                    tx_kind=r["tx_kind"],
                    amount=_to_decimal(r["amount"]),
                    payment_method=r["payment_method"],
                    description=r["description"] or "",
                )
            )

        for r in budget_rows:
            cat_id = get_or_create_category(r["category"], "Expense")
            session.add(
                Budget(
                    user_id=user.id,
                    category_id=cat_id,
                    period_month=current_month,
                    monthly_limit=_to_decimal(r["monthly_limit"]),
                )
            )

        for r in fraud_rows:
            amt = _to_decimal(r["amount"])
            old_o = _to_decimal(r["oldbalanceOrg"])
            new_o = _to_decimal(r["newbalanceOrig"])
            old_d = _to_decimal(r["oldbalanceDest"])
            new_d = _to_decimal(r["newbalanceDest"])
            pred = FraudPrediction(
                user_id=user.id,
                tx_type=r["tx_type"],
                amount=amt,
                oldbalance_org=old_o,
                newbalance_orig=new_o,
                oldbalance_dest=old_d,
                newbalance_dest=new_d,
                fraud_prob=_to_decimal(r["fraud_prob"], "0.000001"),
                threshold_used=_to_decimal(r["threshold"], "0.01"),
                is_flagged=bool(r["is_fraud"]),
                review_status="pending",
                model_version=model_version,
                warnings_json=[],
            )
            session.add(pred)
            session.flush()
            sig = _compute_signals(amt, old_o, new_o, old_d, new_d)
            session.add(FraudRiskSignal(prediction_id=pred.id, **sig))
            session.add(
                FraudAuditLog(
                    prediction_id=pred.id,
                    actor_user_id=user.id,
                    action="scored",
                    new_status="pending",
                    notes=f"Migrated from legacy fraud_logs id={r['id']}",
                )
            )

        session.flush()

        tgt_tx_count = session.scalar(
            select(func.count(Transaction.id)).where(Transaction.user_id == user.id)
        )
        tgt_tx_sum = session.scalar(
            select(func.coalesce(func.sum(Transaction.amount), 0)).where(Transaction.user_id == user.id)
        )
        tgt_budget_count = session.scalar(
            select(func.count(Budget.id)).where(Budget.user_id == user.id)
        )
        tgt_budget_sum = session.scalar(
            select(func.coalesce(func.sum(Budget.monthly_limit), 0)).where(Budget.user_id == user.id)
        )
        tgt_fraud_count = session.scalar(
            select(func.count(FraudPrediction.id)).where(FraudPrediction.user_id == user.id)
        )

        if tgt_tx_count != len(tx_rows) or _to_decimal(tgt_tx_sum) != src_tx_sum:
            raise ValueError("Transaction count or sum parity mismatch during migration")
        if tgt_budget_count != len(budget_rows) or _to_decimal(tgt_budget_sum) != src_budget_sum:
            raise ValueError("Budget count or sum parity mismatch during migration")
        if tgt_fraud_count != len(fraud_rows):
            raise ValueError("Fraud log count parity mismatch during migration")

        session.commit()

    return MigrationReport(
        backup_path=backup_path,
        backup_sha256=backup_sha256,
        transactions_migrated=len(tx_rows),
        budgets_migrated=len(budget_rows),
        fraud_logs_migrated=len(fraud_rows),
        tx_total_source=src_tx_sum,
        tx_total_target=_to_decimal(tgt_tx_sum),
        budget_total_source=src_budget_sum,
        budget_total_target=_to_decimal(tgt_budget_sum),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Migrate legacy finance_tracker.db to PostgreSQL.")
    parser.add_argument("--source", type=Path, required=True, help="Path to legacy finance_tracker.db")
    parser.add_argument("--target-url", required=True, help="Target SQLAlchemy database URL")
    parser.add_argument("--owner-email", default="migrated@shieldledger.local")
    args = parser.parse_args()

    report = migrate_sqlite_to_target(
        source_db=args.source,
        target_url=args.target_url,
        owner_email=args.owner_email,
    )
    print(f"Backup created: {report.backup_path} (sha256={report.backup_sha256})")
    print(
        f"Migrated transactions={report.transactions_migrated} (sum={report.tx_total_target}), "
        f"budgets={report.budgets_migrated} (sum={report.budget_total_target}), "
        f"fraud_logs={report.fraud_logs_migrated}"
    )


if __name__ == "__main__":
    main()

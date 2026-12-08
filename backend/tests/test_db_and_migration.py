from __future__ import annotations

import os
import sqlite3
from decimal import Decimal
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect

from scripts.migrate_sqlite_to_pg import migrate_sqlite_to_target


def _create_legacy_sqlite(db_path: Path) -> None:
    """Populate a realistic legacy SQLite DB matching database.py schema."""
    conn = sqlite3.connect(db_path)
    conn.execute(
        """
        CREATE TABLE transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tx_date TEXT NOT NULL,
            tx_kind TEXT NOT NULL,
            category TEXT NOT NULL,
            amount REAL NOT NULL,
            payment_method TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            fraud_prob REAL,
            is_flagged INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE budgets (
            category TEXT PRIMARY KEY,
            monthly_limit REAL NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE fraud_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            checked_at TEXT NOT NULL,
            tx_type TEXT NOT NULL,
            amount REAL NOT NULL,
            oldbalanceOrg REAL NOT NULL,
            newbalanceOrig REAL NOT NULL,
            oldbalanceDest REAL NOT NULL,
            newbalanceDest REAL NOT NULL,
            fraud_prob REAL NOT NULL,
            threshold REAL NOT NULL,
            is_fraud INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        INSERT INTO transactions (tx_date, tx_kind, category, amount, payment_method, description, created_at)
        VALUES
            ('2026-12-01', 'Income', 'Salary', 5200.00, 'CASH_IN', 'Payroll', '2026-12-01T00:00:00Z'),
            ('2026-12-02', 'Expense', 'Food & Dining', 94.50, 'DEBIT', 'Groceries', '2026-12-02T00:00:00Z')
        """
    )
    conn.execute("INSERT INTO budgets (category, monthly_limit) VALUES ('Food & Dining', 500.00)")
    conn.execute(
        """
        INSERT INTO fraud_logs (
            checked_at, tx_type, amount, oldbalanceOrg, newbalanceOrig,
            oldbalanceDest, newbalanceDest, fraud_prob, threshold, is_fraud
        ) VALUES ('2026-12-03T00:00:00Z', 'TRANSFER', 181000.0, 181000.0, 0.0, 0.0, 0.0, 0.99, 0.5, 1)
        """
    )
    conn.commit()
    conn.close()


def test_alembic_upgrade_creates_all_13_tables(tmp_path: Path, monkeypatch) -> None:
    target_db = tmp_path / "target.db"
    target_url = f"sqlite:///{target_db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", target_url)

    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(cfg, "head")

    engine = create_engine(target_url)
    tables = set(inspect(engine).get_table_names())
    expected = {
        "users",
        "user_profiles",
        "refresh_tokens",
        "accounts",
        "categories",
        "transactions",
        "budgets",
        "fraud_predictions",
        "fraud_risk_signals",
        "fraud_audit_logs",
        "uploaded_files",
        "notifications",
        "media_jobs",
    }
    assert expected.issubset(tables)


def test_sqlite_migration_preserves_counts_and_financial_totals(tmp_path: Path, monkeypatch) -> None:
    legacy_db = tmp_path / "finance_tracker.db"
    _create_legacy_sqlite(legacy_db)

    target_db = tmp_path / "target.db"
    target_url = f"sqlite:///{target_db.as_posix()}"
    monkeypatch.setenv("DATABASE_URL", target_url)

    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(cfg, "head")

    report = migrate_sqlite_to_target(
        source_db=legacy_db,
        target_url=target_url,
        backup_dir=tmp_path / "backups",
    )

    assert report.backup_path.exists()
    assert len(report.backup_sha256) == 64
    assert report.transactions_migrated == 2
    assert report.budgets_migrated == 1
    assert report.fraud_logs_migrated == 1
    assert report.tx_total_source == Decimal("5294.50")
    assert report.tx_total_target == Decimal("5294.50")
    assert report.budget_total_source == Decimal("500.00")
    assert report.budget_total_target == Decimal("500.00")

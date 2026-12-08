from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

import pandas as pd

DB_PATH = Path(__file__).resolve().parent / "finance_tracker.db"

INCOME_CATEGORIES = ["Salary", "Freelance", "Investments", "Refunds", "Other Income"]
EXPENSE_CATEGORIES = [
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
PAYMENT_METHODS = ["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"]


@contextmanager
def get_connection(db_path: Path = DB_PATH) -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection with row factory enabled and commit on exit."""
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db(db_path: Path = DB_PATH) -> None:
    """Create application tables if they do not already exist."""
    with get_connection(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                tx_date TEXT NOT NULL,
                tx_kind TEXT NOT NULL CHECK(tx_kind IN ('Income', 'Expense')),
                category TEXT NOT NULL,
                amount REAL NOT NULL CHECK(amount >= 0),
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
            CREATE TABLE IF NOT EXISTS budgets (
                category TEXT PRIMARY KEY,
                monthly_limit REAL NOT NULL CHECK(monthly_limit >= 0)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS fraud_logs (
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


def add_transaction(
    tx_date: str,
    tx_kind: str,
    category: str,
    amount: float,
    payment_method: str,
    description: str = "",
    fraud_prob: float | None = None,
    is_flagged: bool = False,
    db_path: Path = DB_PATH,
) -> int:
    """Insert a finance transaction and return its new row ID."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with get_connection(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO transactions (
                tx_date, tx_kind, category, amount, payment_method,
                description, fraud_prob, is_flagged, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tx_date,
                tx_kind,
                category,
                float(amount),
                payment_method,
                description.strip(),
                fraud_prob,
                int(is_flagged),
                now,
            ),
        )
        return int(cur.lastrowid)


def get_transactions(db_path: Path = DB_PATH) -> pd.DataFrame:
    """Return all finance transactions ordered by date descending."""
    with get_connection(db_path) as conn:
        df = pd.read_sql_query(
            """
            SELECT id, tx_date, tx_kind, category, amount, payment_method,
                   description, fraud_prob, is_flagged, created_at
            FROM transactions
            ORDER BY tx_date DESC, id DESC
            """,
            conn,
        )
    if not df.empty:
        df["tx_date"] = pd.to_datetime(df["tx_date"]).dt.date
        df["is_flagged"] = df["is_flagged"].astype(bool)
    return df


def delete_transactions(tx_ids: list[int], db_path: Path = DB_PATH) -> None:
    """Delete transactions matching the provided IDs."""
    if not tx_ids:
        return
    placeholders = ",".join("?" for _ in tx_ids)
    with get_connection(db_path) as conn:
        conn.execute(f"DELETE FROM transactions WHERE id IN ({placeholders})", tx_ids)


def upsert_budget(category: str, monthly_limit: float, db_path: Path = DB_PATH) -> None:
    """Create or update a monthly spending budget for a category."""
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO budgets (category, monthly_limit)
            VALUES (?, ?)
            ON CONFLICT(category) DO UPDATE SET monthly_limit = excluded.monthly_limit
            """,
            (category, float(monthly_limit)),
        )


def get_budgets(db_path: Path = DB_PATH) -> pd.DataFrame:
    """Return all configured category budgets."""
    with get_connection(db_path) as conn:
        return pd.read_sql_query(
            "SELECT category, monthly_limit FROM budgets ORDER BY category",
            conn,
        )


def add_fraud_log(
    tx_type: str,
    amount: float,
    oldbalance_org: float,
    newbalance_orig: float,
    oldbalance_dest: float,
    newbalance_dest: float,
    fraud_prob: float,
    threshold: float,
    is_fraud: bool,
    db_path: Path = DB_PATH,
) -> int:
    """Persist a fraud detection prediction in the audit log."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with get_connection(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO fraud_logs (
                checked_at, tx_type, amount, oldbalanceOrg, newbalanceOrig,
                oldbalanceDest, newbalanceDest, fraud_prob, threshold, is_fraud
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                now,
                tx_type,
                float(amount),
                float(oldbalance_org),
                float(newbalance_orig),
                float(oldbalance_dest),
                float(newbalance_dest),
                float(fraud_prob),
                float(threshold),
                int(is_fraud),
            ),
        )
        return int(cur.lastrowid)


def get_fraud_logs(limit: int = 100, db_path: Path = DB_PATH) -> pd.DataFrame:
    """Return recent fraud detection predictions."""
    with get_connection(db_path) as conn:
        df = pd.read_sql_query(
            """
            SELECT id, checked_at, tx_type, amount, oldbalanceOrg, newbalanceOrig,
                   oldbalanceDest, newbalanceDest, fraud_prob, threshold, is_fraud
            FROM fraud_logs
            ORDER BY id DESC
            LIMIT ?
            """,
            conn,
            params=(limit,),
        )
    if not df.empty:
        df["is_fraud"] = df["is_fraud"].astype(bool)
    return df


def seed_demo_data(db_path: Path = DB_PATH) -> int:
    """Populate realistic sample transactions and budgets if empty; return rows added."""
    existing = get_transactions(db_path)
    if not existing.empty:
        return 0

    today = datetime.now().date()
    month_start = today.replace(day=1)

    sample_rows = [
        (month_start.isoformat(), "Income", "Salary", 5200.00, "CASH_IN", "Monthly payroll deposit", 0.01, False),
        ((month_start.replace(day=min(3, today.day))).isoformat(), "Expense", "Housing & Rent", 1650.00, "TRANSFER", "Apartment rent", 0.03, False),
        ((month_start.replace(day=min(5, today.day))).isoformat(), "Expense", "Utilities & Bills", 145.80, "PAYMENT", "Electricity & fiber internet", 0.01, False),
        ((month_start.replace(day=min(6, today.day))).isoformat(), "Expense", "Food & Dining", 94.50, "DEBIT", "Grocery run", 0.01, False),
        ((month_start.replace(day=min(8, today.day))).isoformat(), "Income", "Freelance", 850.00, "TRANSFER", "UI consulting milestone", 0.04, False),
        ((month_start.replace(day=min(10, today.day))).isoformat(), "Expense", "Transportation", 62.00, "PAYMENT", "Transit pass & fuel", 0.01, False),
        ((month_start.replace(day=min(12, today.day))).isoformat(), "Expense", "Shopping", 210.40, "PAYMENT", "Workstation accessories", 0.02, False),
        (today.isoformat(), "Expense", "Transfers & Remittance", 1200.00, "TRANSFER", "External wire transfer", 0.78, True),
    ]
    for row in sample_rows:
        add_transaction(*row, db_path=db_path)

    default_budgets = {
        "Housing & Rent": 1700.0,
        "Food & Dining": 500.0,
        "Transportation": 250.0,
        "Utilities & Bills": 300.0,
        "Shopping": 350.0,
        "Entertainment": 200.0,
    }
    for cat, limit in default_budgets.items():
        upsert_budget(cat, limit, db_path=db_path)

    return len(sample_rows)

from __future__ import annotations

from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    db_file = tmp_path / "test_finance.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    engine = get_engine(db_url)
    Base.metadata.create_all(bind=engine)
    session_factory = get_session_factory(db_url)

    app = create_app(
        Settings(
            database_url=db_url,
            app_env="test",
            jwt_secret_key="test-secret-key-with-sufficient-length-123456",
        )
    )

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def _register_and_headers(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_accounts_categories_transactions_and_balance_updates(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    headers = _register_and_headers(client, "fin1@example.com")

    accounts = client.get("/api/v1/accounts", headers=headers).json()
    assert len(accounts) == 1
    account_id = accounts[0]["id"]

    cats = client.get("/api/v1/categories", headers=headers).json()
    salary_cat = next(c for c in cats if c["name"] == "Salary" and c["kind"] == "Income")
    food_cat = next(c for c in cats if c["name"] == "Food & Dining" and c["kind"] == "Expense")

    today = date.today().isoformat()
    inc = client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": account_id,
            "category_id": salary_cat["id"],
            "tx_date": today,
            "tx_kind": "Income",
            "amount": "2000.00",
            "payment_method": "CASH_IN",
            "description": "Salary",
        },
    )
    assert inc.status_code == 201

    exp = client.post(
        "/api/v1/transactions",
        headers=headers,
        json={
            "account_id": account_id,
            "category_id": food_cat["id"],
            "tx_date": today,
            "tx_kind": "Expense",
            "amount": "150.50",
            "payment_method": "DEBIT",
            "description": "Groceries",
        },
    )
    assert exp.status_code == 201
    exp_id = exp.json()["id"]

    updated_acc = client.get("/api/v1/accounts", headers=headers).json()[0]
    assert updated_acc["balance"] == "1849.50"

    # Delete expense restores balance
    del_resp = client.delete(f"/api/v1/transactions/{exp_id}", headers=headers)
    assert del_resp.status_code == 204
    restored_acc = client.get("/api/v1/accounts", headers=headers).json()[0]
    assert restored_acc["balance"] == "2000.00"


def test_user_data_isolation_prevents_idor(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    h_a = _register_and_headers(client, "usera@example.com")
    h_b = _register_and_headers(client, "userb@example.com")

    acc_a = client.get("/api/v1/accounts", headers=h_a).json()[0]["id"]
    # User B cannot update or delete User A's account
    assert client.patch(
        f"/api/v1/accounts/{acc_a}", headers=h_b, json={"name": "Hacked"}
    ).status_code == 404
    assert client.delete(f"/api/v1/accounts/{acc_a}", headers=h_b).status_code == 404


def test_csv_import_export_formula_neutralization_and_analytics(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    headers = _register_and_headers(client, "csv@example.com")
    account_id = client.get("/api/v1/accounts", headers=headers).json()[0]["id"]

    today = date.today().isoformat()
    csv_payload = (
        "tx_date,tx_kind,category,amount,payment_method,description\n"
        f"{today},Income,Salary,4000.00,CASH_IN,Monthly Pay\n"
        f"{today},Expense,Food & Dining,420.00,PAYMENT,=CMD('calc')\n"
    ).encode("utf-8")

    imp = client.post(
        "/api/v1/transactions/import-csv",
        headers=headers,
        data={"account_id": account_id},
        files={"file": ("ledger.csv", csv_payload, "text/csv")},
    )
    assert imp.status_code == 201
    assert imp.json()["imported_count"] == 2

    exp_csv = client.get("/api/v1/transactions/export-csv", headers=headers)
    assert exp_csv.status_code == 200
    # Formula injection neutralized with leading apostrophe
    assert "'=CMD('calc')" in exp_csv.text

    # Budget & Analytics
    cats = client.get("/api/v1/categories", headers=headers).json()
    food_id = next(c for c in cats if c["name"] == "Food & Dining")["id"]
    month_start = date.today().replace(day=1).isoformat()
    b_resp = client.put(
        f"/api/v1/budgets/{food_id}",
        headers=headers,
        json={"period_month": month_start, "monthly_limit": "500.00"},
    )
    assert b_resp.status_code == 200

    prog = client.get("/api/v1/budgets/progress", headers=headers).json()
    assert len(prog) == 1
    assert prog[0]["spent"] == "420.00"
    assert prog[0]["status"] == "warning"

    summary = client.get("/api/v1/analytics/summary", headers=headers).json()
    assert summary["total_income"] == "4000.00"
    assert summary["total_expenses"] == "420.00"
    assert summary["net_savings"] == "3580.00"

    health = client.get("/api/v1/analytics/health-score", headers=headers).json()
    assert health["score"] == 100

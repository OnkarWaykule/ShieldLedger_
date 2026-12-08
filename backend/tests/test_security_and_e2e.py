from __future__ import annotations

from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.rate_limit import rate_limiter
from app.db.base import Base
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app


def _make_client(tmp_path: Path, max_upload_mb: int = 10) -> TestClient:
    db_file = tmp_path / "test_sec.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    engine = get_engine(db_url)
    Base.metadata.create_all(bind=engine)
    session_factory = get_session_factory(db_url)

    app = create_app(
        Settings(
            database_url=db_url,
            app_env="test",
            jwt_secret_key="test-secret-key-with-sufficient-length-123456",
            max_upload_mb=max_upload_mb,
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


def _register(client: TestClient, email: str) -> dict[str, str]:
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_rate_limiter_enforces_429_and_security_headers(tmp_path: Path) -> None:
    rate_limiter.reset()
    client = _make_client(tmp_path)
    _register(client, "rl@example.com")

    for _ in range(15):
        r = client.post(
            "/api/v1/auth/login",
            headers={"X-Enforce-Rate-Limit": "1"},
            json={"email": "rl@example.com", "password": "wrong"},
        )
        assert r.status_code == 401
        assert r.headers["Cache-Control"] == "no-store"
        assert r.headers["Permissions-Policy"] == "camera=(), microphone=(), geolocation=()"

    blocked = client.post(
        "/api/v1/auth/login",
        headers={"X-Enforce-Rate-Limit": "1"},
        json={"email": "rl@example.com", "password": "wrong"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
    rate_limiter.reset()


def test_cross_user_idor_on_fraud_notifications_and_media(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    h_a = _register(client, "alice_sec@example.com")
    h_b = _register(client, "bob_sec@example.com")

    pred = client.post(
        "/api/v1/fraud/score",
        headers=h_a,
        json={
            "type": "TRANSFER",
            "amount": 181000.0,
            "oldbalanceOrg": 181000.0,
            "newbalanceOrig": 0.0,
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
    ).json()
    pred_id = pred["id"]

    notifs = client.get("/api/v1/notifications", headers=h_a).json()
    assert len(notifs) >= 1
    notif_id = notifs[0]["id"]

    job = client.post(
        "/api/v1/media/jobs",
        headers=h_a,
        json={"job_type": "manim_explainer", "params": {}},
    ).json()
    job_id = job["id"]

    # User B cannot access or mutate any of User A's resources
    assert client.get(f"/api/v1/fraud/predictions/{pred_id}", headers=h_b).status_code == 404
    assert (
        client.patch(
            f"/api/v1/fraud/predictions/{pred_id}/review",
            headers=h_b,
            json={"review_status": "false_positive"},
        ).status_code
        == 404
    )
    assert client.patch(f"/api/v1/notifications/{notif_id}/read", headers=h_b).status_code == 404
    assert client.get(f"/api/v1/media/jobs/{job_id}", headers=h_b).status_code == 404


def test_end_to_end_fullstack_workflow(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    headers = _register(client, "e2e@example.com")

    acc_id = client.get("/api/v1/accounts", headers=headers).json()[0]["id"]
    cats = client.get("/api/v1/categories", headers=headers).json()
    food_id = next(c for c in cats if c["name"] == "Food & Dining")["id"]
    today = date.today().isoformat()

    assert (
        client.post(
            "/api/v1/transactions",
            headers=headers,
            json={
                "account_id": acc_id,
                "category_id": food_id,
                "tx_date": today,
                "tx_kind": "Expense",
                "amount": "95.00",
                "payment_method": "PAYMENT",
                "description": "E2E Meal",
            },
        ).status_code
        == 201
    )

    assert (
        client.put(
            f"/api/v1/budgets/{food_id}",
            headers=headers,
            json={"period_month": date.today().replace(day=1).isoformat(), "monthly_limit": "300.00"},
        ).status_code
        == 200
    )

    score = client.post(
        "/api/v1/fraud/score",
        headers=headers,
        json={
            "type": "TRANSFER",
            "amount": 181000.0,
            "oldbalanceOrg": 181000.0,
            "newbalanceOrig": 0.0,
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
    )
    assert score.status_code == 201
    assert score.json()["is_flagged"] is True

    media_job = client.post(
        "/api/v1/media/jobs",
        headers=headers,
        json={"job_type": "manim_explainer", "params": {"scene": "FraudSignalsExplainer"}},
    )
    assert media_job.status_code == 202

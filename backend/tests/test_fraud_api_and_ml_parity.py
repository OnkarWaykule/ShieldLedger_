from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import joblib
import pandas as pd
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    db_file = tmp_path / "test_fraud.db"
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


def _auth_headers(client: TestClient, email: str = "fraud@example.com") -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _direct_streamlit_predict(row: dict) -> float:
    repo_root = Path(__file__).resolve().parents[2]
    features_path = repo_root / "features.py"
    spec = importlib.util.spec_from_file_location("features", features_path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["features"] = mod
    spec.loader.exec_module(mod)
    model = joblib.load(repo_root / "fraud_detection_pipeline.pkl")
    df = pd.DataFrame([row], columns=mod.REQUIRED_COLUMNS)
    return float(model.predict_proba(df)[0, 1])


def test_ml_parity_with_original_streamlit_pipeline(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    headers = _auth_headers(client)

    cases = [
        {
            "type": "PAYMENT",
            "amount": 9839.64,
            "oldbalanceOrg": 170136.0,
            "newbalanceOrig": 160296.36,
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
        {
            "type": "TRANSFER",
            "amount": 181000.0,
            "oldbalanceOrg": 181000.0,
            "newbalanceOrig": 0.0,
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
        {
            "type": "CASH_OUT",
            "amount": 5000.0,
            "oldbalanceOrg": 1000.0,
            "newbalanceOrig": 0.0,
            "oldbalanceDest": 100.0,
            "newbalanceDest": 5100.0,
        },
    ]

    for case in cases:
        expected_prob = _direct_streamlit_predict(case)
        resp = client.post("/api/v1/fraud/score", headers=headers, json=case)
        assert resp.status_code == 201
        body = resp.json()
        assert abs(float(body["fraud_prob"]) - expected_prob) < 1e-5
        assert body["model_version"] == "hgb-paysim-v1"
        assert body["signals"] is not None

    # The suspicious transfer must trigger a fraud_alert notification
    notifs = client.get("/api/v1/notifications?unread_only=true", headers=headers).json()
    assert any(n["kind"] == "fraud_alert" for n in notifs)


def test_batch_csv_scoring_and_review_workflow(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    headers = _auth_headers(client, "batch@example.com")

    csv_bytes = (
        "type,amount,oldbalanceOrg,newbalanceOrig,oldbalanceDest,newbalanceDest\n"
        "PAYMENT,9839.64,170136.0,160296.36,0.0,0.0\n"
        "TRANSFER,181000.0,181000.0,0.0,0.0,0.0\n"
    ).encode("utf-8")

    batch = client.post(
        "/api/v1/fraud/batch",
        headers=headers,
        files={"file": ("txs.csv", csv_bytes, "text/csv")},
    )
    assert batch.status_code == 201
    b_data = batch.json()
    assert b_data["total_rows"] == 2
    assert b_data["flagged_count"] == 1

    flagged = client.get("/api/v1/fraud/predictions?is_flagged=true", headers=headers).json()
    assert flagged["total"] == 1
    pred_id = flagged["items"][0]["id"]

    rev = client.patch(
        f"/api/v1/fraud/predictions/{pred_id}/review",
        headers=headers,
        json={"review_status": "confirmed_fraud", "notes": "Verified account drain"},
    )
    assert rev.status_code == 200
    assert rev.json()["review_status"] == "confirmed_fraud"

    audit = client.get(f"/api/v1/fraud/predictions/{pred_id}/audit", headers=headers).json()
    assert len(audit) >= 1
    assert audit[0]["action"] == "reviewed"

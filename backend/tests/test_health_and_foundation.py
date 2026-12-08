from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app


def _make_test_client(tmp_path: Path) -> TestClient:
    db_file = tmp_path / "test_f5.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    engine = get_engine(db_url)
    Base.metadata.create_all(bind=engine)
    session_factory = get_session_factory(db_url)

    app = create_app(Settings(database_url=db_url, app_env="test"))

    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_health_live_returns_ok_and_security_headers(tmp_path: Path) -> None:
    client = _make_test_client(tmp_path)
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"


def test_health_ready_verifies_database(tmp_path: Path) -> None:
    client = _make_test_client(tmp_path)
    resp = client.get("/api/v1/health/ready")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ready", "database": "ok"}


def test_openapi_schema_exposed(tmp_path: Path) -> None:
    client = _make_test_client(tmp_path)
    resp = client.get("/openapi.json")
    assert resp.status_code == 200
    data = resp.json()
    assert "/api/v1/health" in data["paths"]
    assert "/api/v1/health/ready" in data["paths"]


def test_not_found_uses_consistent_error_envelope(tmp_path: Path) -> None:
    client = _make_test_client(tmp_path)
    resp = client.get("/api/v1/nonexistent")
    assert resp.status_code == 404
    body = resp.json()
    assert "error" in body
    assert body["error"]["code"] == "HTTP_404"

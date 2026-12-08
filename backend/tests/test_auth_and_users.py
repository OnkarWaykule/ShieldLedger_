from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    db_file = tmp_path / "test_auth.db"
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


def test_register_login_and_me_flow(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Alice@Example.com",
            "password": "StrongPassword123!",
            "full_name": "Alice Analyst",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["profile"]["full_name"] == "Alice Analyst"
    assert "shieldledger_refresh" in reg.cookies

    # Duplicate registration fails with 409
    dup = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "password": "StrongPassword123!"},
    )
    assert dup.status_code == 409

    # Login with wrong password fails with 401
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    # Access /users/me with bearer token
    token = data["access_token"]
    me = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"


def test_profile_update_and_password_change(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "bob@example.com", "password": "InitialPass123!"},
    )
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    patch = client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={"preferred_currency": "₹", "theme": "dark", "default_fraud_threshold": 0.65},
    )
    assert patch.status_code == 200
    assert patch.json()["profile"]["preferred_currency"] == "₹"
    assert patch.json()["profile"]["theme"] == "dark"

    pw = client.patch(
        "/api/v1/users/me/password",
        headers=headers,
        json={"current_password": "InitialPass123!", "new_password": "NewStrongPass456!"},
    )
    assert pw.status_code == 204

    login_new = client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "NewStrongPass456!"},
    )
    assert login_new.status_code == 200


def test_refresh_rotation_and_reuse_detection(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "carol@example.com", "password": "CarolPassword123!"},
    )
    old_cookie = reg.cookies.get("shieldledger_refresh")
    assert old_cookie

    # First refresh succeeds and rotates cookie
    ref1 = client.post("/api/v1/auth/refresh")
    assert ref1.status_code == 200
    new_cookie = ref1.cookies.get("shieldledger_refresh")
    assert new_cookie and new_cookie != old_cookie

    # Presenting the old (revoked) cookie triggers reuse detection and revokes all sessions
    client.cookies.set("shieldledger_refresh", old_cookie)
    reused = client.post("/api/v1/auth/refresh")
    assert reused.status_code == 401
    assert reused.json()["error"]["code"] == "REFRESH_TOKEN_REUSED"

    # Even the previously valid rotated cookie is now revoked
    client.cookies.set("shieldledger_refresh", new_cookie)
    after_revoke = client.post("/api/v1/auth/refresh")
    assert after_revoke.status_code == 401


def test_logout_revokes_refresh_token(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    client.post(
        "/api/v1/auth/register",
        json={"email": "dave@example.com", "password": "DavePassword123!"},
    )
    out = client.post("/api/v1/auth/logout")
    assert out.status_code == 204

    ref = client.post("/api/v1/auth/refresh")
    assert ref.status_code == 401

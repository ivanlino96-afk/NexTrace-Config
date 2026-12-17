import pytest
from fastapi.testclient import TestClient

from app.core.security import AuthenticatedUser, get_authenticated_identity
from app.data import user_roles_store
from app.main import app


@pytest.fixture(autouse=True)
def isolated_store(tmp_path, monkeypatch):
    monkeypatch.setattr(user_roles_store, "_FILE", str(tmp_path / "user_roles.json"))
    user_roles_store._cache.update(mtime=None, rows=[])
    yield
    app.dependency_overrides.pop(get_authenticated_identity, None)


def _as(email, entra_admin=False):
    def identity():
        role = "admin" if entra_admin else user_roles_store.get_role(email)
        return AuthenticatedUser(oid="x", name="N", email=email, is_admin=role == "admin", role=role)
    app.dependency_overrides[get_authenticated_identity] = identity
    return TestClient(app)


def test_unregistered_user_gets_me_with_null_role_and_is_blocked_elsewhere():
    c = _as("new@nexteer.com")
    assert c.get("/api/v1/access/me").json()["role"] is None
    r = c.get("/api/v1/users")
    assert r.status_code == 403 and "ROLE_NOT_ASSIGNED" in r.json()["detail"]
    assert c.get("/api/v1/access/users").status_code == 403


def test_admin_assigns_roles_case_insensitive_and_viewer_cannot_manage():
    admin = _as("boss@nexteer.com", entra_admin=True)
    r = admin.post("/api/v1/access/users", json={"email": " Viewer@Nexteer.com ", "role": "viewer"})
    assert r.status_code == 200 and r.json()["email"] == "viewer@nexteer.com"
    assert [u["email"] for u in admin.get("/api/v1/access/users").json()] == ["viewer@nexteer.com"]

    viewer = _as("VIEWER@nexteer.com")
    assert viewer.get("/api/v1/access/me").json()["role"] == "viewer"
    assert viewer.get("/api/v1/users").status_code == 200
    assert viewer.get("/api/v1/access/users").status_code == 403
    assert viewer.post("/api/v1/access/users", json={"email": "a@b.com", "role": "admin"}).status_code == 403


def test_change_role_revoke_and_self_protection():
    admin = _as("boss@nexteer.com", entra_admin=True)
    admin.post("/api/v1/access/users", json={"email": "u@nexteer.com", "role": "viewer"})
    admin.post("/api/v1/access/users", json={"email": "u@nexteer.com", "role": "admin"})
    assert admin.get("/api/v1/access/users").json()[0]["role"] == "admin"

    assert admin.post("/api/v1/access/users", json={"email": "boss@nexteer.com", "role": "viewer"}).status_code == 400
    assert admin.delete("/api/v1/access/users", params={"email": "boss@nexteer.com"}).status_code == 400
    assert admin.post("/api/v1/access/users", json={"email": "not-an-email", "role": "viewer"}).status_code == 400

    assert admin.delete("/api/v1/access/users", params={"email": "u@nexteer.com"}).status_code == 204
    assert admin.delete("/api/v1/access/users", params={"email": "u@nexteer.com"}).status_code == 404
    assert _as("u@nexteer.com").get("/api/v1/users").status_code == 403

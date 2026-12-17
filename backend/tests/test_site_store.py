import json

from app.data import site_store

SITES = [
    {"name": "Cd. Juarez", "host": "10.0.0.1", "user": "u1", "pass": "p1", "databases": ["NexTrace_CD6", "NexTrace_P702"]},
    {"id": "qro", "name": "Queretaro", "host": "10.0.0.2", "user": "u2", "pass": "p2", "databases": "NexTrace_QRO"},
]


def _seed(monkeypatch, tmp_path, sites, existing=None):
    path = tmp_path / "db_config.json"
    if existing is not None:
        path.write_text(json.dumps(existing))
    monkeypatch.setattr(site_store, "CONFIG_PATH", path)
    monkeypatch.setattr(site_store, "SITES_JSON", json.dumps(sites))
    site_store.seed_sites_from_env()
    return json.loads(path.read_text())


def test_seed_activates_first_site_when_no_config(monkeypatch, tmp_path):
    data = _seed(monkeypatch, tmp_path, SITES)
    assert data["host"] == "10.0.0.1"
    assert data["database"] == "NexTrace_CD6"
    assert data["available_databases"] == "NexTrace_CD6, NexTrace_P702"
    assert [s["id"] for s in data["sites"]] == ["cd-juarez", "qro"]


def test_seed_keeps_working_active_connection_but_refreshes_credentials(monkeypatch, tmp_path):
    existing = {"host": "10.0.0.2", "port": "1433", "database": "NexTrace_QRO", "user": "old", "pass": "old"}
    data = _seed(monkeypatch, tmp_path, SITES, existing)
    assert data["host"] == "10.0.0.2"
    assert data["user"] == "u2"
    assert data["database"] == "NexTrace_QRO"


def test_seed_does_not_override_unrelated_active_server(monkeypatch, tmp_path):
    existing = {"host": "other-server", "port": "1433", "database": "X", "user": "a", "pass": "b"}
    data = _seed(monkeypatch, tmp_path, SITES, existing)
    assert data["host"] == "other-server"
    assert len(data["sites"]) == 2


def test_invalid_json_is_ignored(monkeypatch, tmp_path):
    path = tmp_path / "db_config.json"
    monkeypatch.setattr(site_store, "CONFIG_PATH", path)
    monkeypatch.setattr(site_store, "SITES_JSON", "{not json")
    site_store.seed_sites_from_env()
    assert not path.exists()

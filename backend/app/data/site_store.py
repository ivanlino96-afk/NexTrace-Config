import json
import re
from typing import Any, Dict, List

from app.core.config import DATA_DIR, SITES_JSON

CONFIG_PATH = DATA_DIR / "db_config.json"
DEFAULT_DRIVER = "ODBC Driver 17 for SQL Server"


def _read() -> Dict[str, Any]:
    if not CONFIG_PATH.exists():
        return {}
    try:
        with open(CONFIG_PATH, "r") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write(data: Dict[str, Any]) -> None:
    with open(CONFIG_PATH, "w") as f:
        json.dump(data, f, indent=4)


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def _normalize(raw: Any) -> Dict[str, str] | None:
    if not isinstance(raw, dict):
        return None
    host = str(raw.get("host", "")).strip()
    user = str(raw.get("user", "")).strip()
    if not host or not user:
        return None
    name = str(raw.get("name") or host).strip()
    databases = raw.get("databases", "")
    if isinstance(databases, list):
        databases = ", ".join(str(d).strip() for d in databases if str(d).strip())
    return {
        "id": str(raw.get("id") or _slug(name) or _slug(host)),
        "name": name,
        "host": host,
        "port": str(raw.get("port") or "1433"),
        "user": user,
        "pass": str(raw.get("pass", "")),
        "driver": str(raw.get("driver") or DEFAULT_DRIVER),
        "databases": str(databases).strip(),
        "default_database": str(raw.get("default_database", "")).strip(),
    }


def same_server(cfg: Dict[str, Any], site: Dict[str, Any]) -> bool:
    return (
        str(cfg.get("host", "")).strip().lower() == site["host"].lower()
        and str(cfg.get("port") or "1433") == site["port"]
    )


def initial_database(site: Dict[str, Any]) -> str:
    names = [d.strip() for d in site["databases"].split(",") if d.strip()]
    if site["default_database"]:
        return site["default_database"]
    return names[0] if names else "NexTrace_CD6"


def load_sites() -> List[Dict[str, str]]:
    sites = []
    for raw in _read().get("sites", []):
        site = _normalize(raw)
        if site:
            sites.append(site)
    return sites


def apply_site(data: Dict[str, Any], site: Dict[str, str], database: str) -> None:
    data.update({
        "host": site["host"],
        "port": site["port"],
        "database": database,
        "user": site["user"],
        "pass": site["pass"],
        "driver": site["driver"],
        "status": "connected",
        "is_simulation": False,
        "available_databases": site["databases"],
    })


def seed_sites_from_env() -> None:
    """NHC_SITES_JSON is the source of truth for the site list; it never replaces a working active connection."""
    raw = SITES_JSON.strip()
    if not raw:
        return
    try:
        incoming = json.loads(raw)
    except json.JSONDecodeError as exc:
        print(f"NHC_SITES_JSON is not valid JSON: {exc}")
        return
    if not isinstance(incoming, list):
        print("NHC_SITES_JSON must be a JSON array of sites.")
        return
    sites = [s for s in (_normalize(item) for item in incoming) if s]
    if not sites:
        return

    data = _read()
    data["sites"] = sites
    active = next((s for s in sites if same_server(data, s)), None)
    if active is None and not data.get("host"):
        apply_site(data, sites[0], initial_database(sites[0]))
    elif active is not None:
        current_db = data.get("database", "")
        names = [d.strip() for d in active["databases"].split(",") if d.strip()]
        apply_site(data, active, current_db if current_db in names else initial_database(active))
    _write(data)
    print(f"Loaded {len(sites)} site(s) from NHC_SITES_JSON.")

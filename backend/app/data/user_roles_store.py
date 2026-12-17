import json
import os
import threading
from datetime import datetime, timezone
from typing import Dict, List, Optional

from ..core.config import DATA_DIR

ROLES = ("admin", "viewer")
_FILE = str(DATA_DIR / "user_roles.json")
_lock = threading.Lock()
_cache: Dict[str, object] = {"mtime": None, "rows": []}


def _normalize(email: str) -> str:
    return (email or "").strip().lower()


def _read_rows() -> List[dict]:
    # Lo consulta cada petición autenticada: se relee solo si el archivo cambió.
    try:
        mtime = os.path.getmtime(_FILE)
    except OSError:
        return []
    if _cache["mtime"] != mtime:
        with open(_FILE, "r", encoding="utf-8") as f:
            _cache["rows"] = json.load(f)
        _cache["mtime"] = mtime
    return _cache["rows"]  # type: ignore[return-value]


def _write_rows(rows: List[dict]) -> None:
    tmp = _FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=2, ensure_ascii=False)
    os.replace(tmp, _FILE)
    _cache["mtime"] = None


def list_assignments() -> List[dict]:
    with _lock:
        return sorted((dict(r) for r in _read_rows()), key=lambda r: r["email"])


def get_role(email: Optional[str]) -> Optional[str]:
    key = _normalize(email or "")
    if not key:
        return None
    with _lock:
        for row in _read_rows():
            if row["email"] == key:
                return row["role"]
    return None


def upsert_assignment(email: str, role: str, assigned_by: Optional[str]) -> dict:
    key = _normalize(email)
    if role not in ROLES:
        raise ValueError(f"Rol inválido: {role}")
    if "@" not in key or key.startswith("@") or key.endswith("@"):
        raise ValueError("Correo inválido.")
    with _lock:
        rows = [dict(r) for r in _read_rows()]
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        for row in rows:
            if row["email"] == key:
                row.update(role=role, updated_at=now, assigned_by=_normalize(assigned_by or "") or None)
                entry = row
                break
        else:
            entry = {
                "email": key,
                "role": role,
                "assigned_by": _normalize(assigned_by or "") or None,
                "created_at": now,
                "updated_at": now,
            }
            rows.append(entry)
        _write_rows(rows)
        return dict(entry)


def remove_assignment(email: str) -> bool:
    key = _normalize(email)
    with _lock:
        rows = [dict(r) for r in _read_rows()]
        kept = [r for r in rows if r["email"] != key]
        if len(kept) == len(rows):
            return False
        _write_rows(kept)
        return True

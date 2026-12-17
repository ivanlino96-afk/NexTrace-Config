import asyncio
import json
import os
import re
from datetime import datetime, timezone

from ..data.database import db_manager
from ..core.config import DATA_DIR

CRITICAL_FRAG_PCT = 50.0
WARNING_FRAG_PCT = 30.0
MIN_PAGE_COUNT = 1000


def _cache_filename(db_name: str) -> str:
    safe_name = re.sub(r'[^A-Za-z0-9_-]+', '_', (db_name or "unknown").strip())
    return str(DATA_DIR / f"index_health_cache_{safe_name}.json")


def _build_alerts(rows: list[dict]) -> list[dict]:
    alerts = []
    for row in rows:
        page_count = row.get("page_count") or 0
        frag_pct = row.get("frag_pct") or 0
        if page_count <= MIN_PAGE_COUNT or frag_pct < WARNING_FRAG_PCT:
            continue
        severity = "critical" if frag_pct >= CRITICAL_FRAG_PCT else "warning"
        alerts.append({
            "tabla": row.get("tabla"),
            "indice": row.get("indice"),
            "frag_pct": float(frag_pct),
            "page_count": int(page_count),
            "severity": severity,
            "suggested_action": "REBUILD" if severity == "critical" else "REORGANIZE",
        })
    return alerts


def run_index_health_check() -> dict:
    """
    Corre la query de fragmentación para la DB actualmente activa y persiste el
    resultado en index_health_cache_<db>.json. Síncrono — se invoca desde el loop
    en main.py vía asyncio.to_thread (pyodbc/SQLAlchemy bloquean el hilo).
    """
    db_name = db_manager.current_config.get("database") or ""
    result = {
        "db": db_name,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "total_indexes_checked": 0,
        "alerts": [],
    }
    if db_manager.is_simulation:
        result["skipped"] = "simulation_mode"
    else:
        rows = db_manager.get_index_fragmentation()
        result["total_indexes_checked"] = len(rows)
        result["alerts"] = _build_alerts(rows)

    try:
        with open(_cache_filename(db_name), "w") as cf:
            json.dump(result, cf, indent=4)
    except Exception as ce:
        print(f"Error writing index health cache file: {ce}")

    return result


def read_index_health_cache(db_name: str) -> dict:
    """Último resultado cacheado para la DB dada. Sin cache previo -> alerts vacío."""
    filename = _cache_filename(db_name)
    if not os.path.exists(filename):
        return {"db": db_name, "checked_at": None, "total_indexes_checked": 0, "alerts": []}
    try:
        with open(filename, "r") as cf:
            return json.load(cf)
    except Exception as ce:
        print(f"Error reading index health cache file: {ce}")
        return {"db": db_name, "checked_at": None, "total_indexes_checked": 0, "alerts": []}


async def index_health_loop(interval_hours: float):
    """Corre el chequeo cada interval_hours (primera corrida inmediata). Se cancela en shutdown."""
    while True:
        try:
            await asyncio.to_thread(run_index_health_check)
        except Exception as e:
            print(f"Error en index_health_loop: {e}")
        await asyncio.sleep(interval_hours * 3600)

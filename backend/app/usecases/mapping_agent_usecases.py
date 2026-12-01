import json
import logging
import os
import re
import tempfile

logger = logging.getLogger(__name__)

_SCAN_TARGETS_FILE = "mapping_scan_targets.json"


def load_scan_targets() -> list[str]:
    try:
        with open(_SCAN_TARGETS_FILE, "r", encoding="utf-8") as f:
            return list(json.load(f).get("databases", []))
    except FileNotFoundError:
        return []
    except Exception as e:
        logger.error("Failed to load scan targets from %s: %s", _SCAN_TARGETS_FILE, e)
        return []


def save_scan_targets(targets: list[str]) -> None:
    try:
        with open(_SCAN_TARGETS_FILE, "w", encoding="utf-8") as f:
            json.dump({"databases": targets}, f, indent=4)
    except Exception as e:
        logger.error("Failed to save scan targets to %s: %s", _SCAN_TARGETS_FILE, e)


def _proposals_cache_filename(db_name: str) -> str:
    safe_name = re.sub(r'[^A-Za-z0-9_-]+', '_', (db_name or "unknown").strip())
    return f"mapping_proposals_{safe_name}.json"


def _empty_proposals(db_name: str) -> dict:
    return {"db": db_name, "generated_at": None, "operations": []}


def read_mapping_proposals(db_name: str) -> dict:
    filename = _proposals_cache_filename(db_name)
    if not os.path.exists(filename):
        return _empty_proposals(db_name)
    try:
        with open(filename, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.error("Failed to read mapping proposals cache %s: %s", filename, e)
        return _empty_proposals(db_name)


def _write_mapping_proposals(db_name: str, cache: dict) -> None:
    # Temp file + os.replace: a crash mid-write must not leave a truncated cache,
    # because read_mapping_proposals would then return empty and drop every dismissal.
    filename = _proposals_cache_filename(db_name)
    directory = os.path.dirname(os.path.abspath(filename))
    fd, tmp_path = tempfile.mkstemp(dir=directory, prefix=".mapping_proposals_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(cache, f, indent=4)
        os.replace(tmp_path, filename)
    except BaseException:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise


def dismiss_mapping_proposal(db_name: str, station_op: int, header: str) -> dict:
    cache = read_mapping_proposals(db_name)
    op = next((o for o in cache["operations"] if o.get("station_op") == station_op), None)
    if op is None:
        op = {"station_op": station_op, "dismissed_headers": [], "proposals": []}
        cache["operations"].append(op)
    if header not in op.setdefault("dismissed_headers", []):
        op["dismissed_headers"].append(header)
    op["proposals"] = [p for p in op.get("proposals", []) if p.get("name_in_header") != header]
    _write_mapping_proposals(db_name, cache)
    return cache

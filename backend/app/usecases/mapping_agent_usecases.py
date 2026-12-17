import asyncio
import json
import logging
import os
import re
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone

from app.data.database import db_manager
from app.data.llm import anthropic_client
from app.presentation.api.v1.trace_audit_router import _rows_to_dicts, _extract_signature, _repair_glued_tokens, _get_pyodbc_conn
from app.core.config import DATA_DIR

logger = logging.getLogger(__name__)

_SCAN_TARGETS_FILE = str(DATA_DIR / "mapping_scan_targets.json")
_EXCLUDED_KEYWORDS = ["RECOVERY", "RECUPERACION", "PRUEBA", "PRUEBAS", "TEST", "CALIDAD", "LANZAMIENTO", "ANALISIS", "ANÁLISIS"]

# Only recent buffer data matters for "what is failing to map today", and bounding
# the window keeps the per-op comma-count scan cheap on the shared SQL Server.
_BUCKET_LOOKBACK_DAYS = 90
# Small pause between operations so a nightly scan never monopolises the shared
# server (~30 DBs with their own Parse Results jobs every minute).
_OP_DELAY_SECONDS = 0.5
_OP_RETRY_DELAY_SECONDS = 5.0

# Guards every read-modify-write of a mapping_proposals_<db>.json cache: dismiss runs
# in FastAPI's threadpool and the scan in asyncio.to_thread, both in this process.
_cache_lock = threading.Lock()


def load_scan_targets() -> list[str]:
    try:
        with open(_SCAN_TARGETS_FILE, "r", encoding="utf-8") as f:
            return list(json.load(f).get("databases", []))
    except FileNotFoundError:
        active_db = db_manager.current_config.get("database")
        if active_db:
            logger.warning(
                "No %s found; mapping scan defaulting to the active DB only (%s).",
                _SCAN_TARGETS_FILE, active_db,
            )
            return [active_db]
        logger.warning("No %s found and no active DB configured; mapping scan has nothing to scan.", _SCAN_TARGETS_FILE)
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


_CANDIDATE_OPERATIONS_SQL = """
SELECT o.StationOP, o.StationName, o.id_GROUP, g.AssemblyName
FROM dbo.TA_LINE_OPERATION o WITH (NOLOCK)
JOIN dbo.TA_LINE_GROUP g WITH (NOLOCK) ON g.id = o.id_GROUP
WHERE o.id_GROUP IS NOT NULL AND ISNULL(o.Deleted, 0) = 0
ORDER BY o.StationOP, o.ID
"""


def _is_excluded_station(station_name: str | None) -> bool:
    return any(k in (station_name or "").upper() for k in _EXCLUDED_KEYWORDS)


def get_candidate_operations(conn) -> list[dict]:
    cur = conn.cursor()
    cur.execute(_CANDIDATE_OPERATIONS_SQL)
    # Parallel stations share a StationOP (one TA_LINE_OPERATION row per physical
    # station). The buffer and the cache are keyed by StationOP, so keep one entry
    # per op — exclusion runs per row first, so an op survives if ANY of its
    # stations is a real production station.
    by_op: dict = {}
    for r in _rows_to_dicts(cur):
        if _is_excluded_station(r["StationName"]):
            continue
        by_op.setdefault(r["StationOP"], {
            "station_op": r["StationOP"],
            "station_name": r["StationName"],
            "id_group": r["id_GROUP"],
            "assembly_name": r["AssemblyName"],
        })
    return list(by_op.values())


def _proposals_cache_filename(db_name: str) -> str:
    safe_name = re.sub(r'[^A-Za-z0-9_-]+', '_', (db_name or "unknown").strip())
    return str(DATA_DIR / f"mapping_proposals_{safe_name}.json")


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


def _index_operations(operations: list[dict]) -> dict:
    """
    station_op -> single op entry. Duplicate entries for one station_op (possible in
    caches written before candidate ops were deduplicated) are unioned rather than
    letting the last one silently discard the others' dismissals.
    """
    by_op: dict = {}
    for o in operations:
        sop = o.get("station_op")
        merged = by_op.setdefault(sop, {"station_op": sop, "dismissed_headers": [], "proposals": []})
        for h in o.get("dismissed_headers", []):
            if h not in merged["dismissed_headers"]:
                merged["dismissed_headers"].append(h)
        known = {p.get("name_in_header") for p in merged["proposals"]}
        merged["proposals"].extend(p for p in o.get("proposals", []) if p.get("name_in_header") not in known)
    for merged in by_op.values():
        dismissed = set(merged["dismissed_headers"])
        merged["proposals"] = [p for p in merged["proposals"] if p.get("name_in_header") not in dismissed]
    return by_op


def dismiss_mapping_proposal(db_name: str, station_op: int, header: str) -> dict:
    with _cache_lock:
        cache = read_mapping_proposals(db_name)
        matching = [o for o in cache["operations"] if o.get("station_op") == station_op]
        if not matching:
            op = {"station_op": station_op, "dismissed_headers": [], "proposals": []}
            cache["operations"].append(op)
            matching = [op]
        for op in matching:
            if header not in op.setdefault("dismissed_headers", []):
                op["dismissed_headers"].append(header)
            op["proposals"] = [p for p in op.get("proposals", []) if p.get("name_in_header") != header]
        _write_mapping_proposals(db_name, cache)
        return cache


# Same cheap bucket query `get_structure_timeline` uses (trace_audit_router.py) to
# group TA_BUFFER_TABLE by month + comma-count without parsing DATA for every row —
# bounded to the last _BUCKET_LOOKBACK_DAYS so it reflects current structures only.
_STRUCTURE_BUCKETS_SQL = """
SELECT YEAR([Timestamp]) AS yr, MONTH([Timestamp]) AS mo, cc,
       COUNT(*) AS cnt, MIN(ID) AS sample_id
FROM (
    SELECT ID, [Timestamp],
           LEN(CAST(DATA AS NVARCHAR(MAX))) - LEN(REPLACE(CAST(DATA AS NVARCHAR(MAX)), ',', '')) AS cc
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = ? AND [Timestamp] >= DATEADD(DAY, ?, GETDATE())
) x
GROUP BY YEAR([Timestamp]), MONTH([Timestamp]), cc
OPTION (MAXDOP 4)
"""


def get_unmapped_headers_with_samples(conn, station_op: int) -> list[dict]:
    """
    Raises on any DB error — callers must be able to tell "no unmapped headers"
    ([]) apart from "this op's scan failed" so a failure never wipes prior proposals.
    """
    cur = conn.cursor()

    cur.execute(_STRUCTURE_BUCKETS_SQL, station_op, -_BUCKET_LOOKBACK_DAYS)
    buckets = _rows_to_dicts(cur)
    if not buckets:
        return []

    # Most recent month first, then its most common shape: a schema change that
    # added columns recently must win over a bigger but older structure.
    latest_month = max((b["yr"], b["mo"]) for b in buckets)
    dominant = max(
        (b for b in buckets if (b["yr"], b["mo"]) == latest_month),
        key=lambda b: b["cnt"],
    )

    cur.execute(
        "SELECT ID, CAST(DATA AS NVARCHAR(MAX)) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?",
        dominant["sample_id"],
    )
    sample_rows = cur.fetchall()
    raw = sample_rows[0][1] if sample_rows else ""

    cur.execute(
        "SELECT TOP 1 id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP = ? AND ISNULL(Deleted, 0) = 0",
        station_op,
    )
    row = cur.fetchone()
    group_id = row[0] if row else None

    mapped_headers: set[str] = set()
    if group_id is not None:
        cur.execute(
            "SELECT NAME_IN_HEADER FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) WHERE id_GROUP = ?",
            group_id,
        )
        mapped_headers = {r[0] for r in cur.fetchall() if r[0]}

    _, headers, _, _ = _extract_signature(raw)
    unmapped = [h for h in headers if h and h not in mapped_headers]
    if not unmapped:
        return []

    # Reuse the exact repaired token sequence _extract_signature itself builds
    # `headers` from (glued header+value tokens split first) — pairing against a
    # naive raw.split(',') would desync whenever a glued token shifts positions,
    # silently handing later headers the wrong (or an empty) sample value.
    tokens, _ = _repair_glued_tokens(raw or "")
    values_by_header: dict[str, str] = {}
    for i in range(0, len(tokens) - 1, 2):
        values_by_header.setdefault(tokens[i], tokens[i + 1])

    return [
        {
            "name_in_header": h,
            "sample_values": [values_by_header.get(h, "")],
            "record_count": dominant["cnt"],
        }
        for h in unmapped
    ]


def _scan_operation_with_retry(conn, station_op: int) -> list[dict]:
    # One retry is enough for the transient contention seen on the shared server;
    # a second failure propagates so the caller keeps this op's prior proposals.
    try:
        return get_unmapped_headers_with_samples(conn, station_op)
    except Exception as e:
        logger.warning("Scan of station_op %s failed, retrying once: %s", station_op, e)
        time.sleep(_OP_RETRY_DELAY_SECONDS)
        return get_unmapped_headers_with_samples(conn, station_op)


_ASSEMBLY_CANDIDATES_SQL = """
SELECT DISTINCT Parent FROM dbo.TA_ASSEMBLY_DEF WITH (NOLOCK)
UNION
SELECT DISTINCT Child FROM dbo.TA_ASSEMBLY_DEF WITH (NOLOCK)
"""


def get_assembly_candidates(conn) -> list[str]:
    cur = conn.cursor()
    cur.execute(_ASSEMBLY_CANDIDATES_SQL)
    names = {row[0] for row in cur.fetchall() if row[0]}
    return sorted(names)


def _is_fallback_proposal(proposal: dict) -> bool:
    return str(proposal.get("rationale", "")).startswith(anthropic_client.CLASSIFICATION_FAILED_PREFIX)


def _is_cache_fresh(cache: dict, min_age_hours: float) -> bool:
    generated_at = cache.get("generated_at")
    if not generated_at or min_age_hours <= 0:
        return False
    try:
        generated = datetime.fromisoformat(generated_at.replace("Z", "+00:00"))
    except ValueError:
        return False
    if generated.tzinfo is None:
        generated = generated.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - generated < timedelta(hours=min_age_hours)


def _write_merged_with_disk_dismissals(db_name: str, ops_by_id: dict) -> dict:
    """
    Re-reads the on-disk cache under the lock and unions its dismissals into what
    the scan built: a dismiss that landed while the scan was classifying (minutes,
    with the scan holding a stale in-memory copy) must not be lost.
    """
    with _cache_lock:
        disk_ops = _index_operations(read_mapping_proposals(db_name).get("operations", []))
        for sop, disk_op in disk_ops.items():
            if not disk_op["dismissed_headers"]:
                continue
            target = ops_by_id.setdefault(sop, {"station_op": sop, "dismissed_headers": [], "proposals": []})
            for h in disk_op["dismissed_headers"]:
                if h not in target["dismissed_headers"]:
                    target["dismissed_headers"].append(h)
            dismissed = set(target["dismissed_headers"])
            target["proposals"] = [p for p in target["proposals"] if p.get("name_in_header") not in dismissed]

        cache = {
            "db": db_name,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "operations": list(ops_by_id.values()),
        }
        _write_mapping_proposals(db_name, cache)
        return cache


def _scan_database(db_name: str, prior_cache: dict) -> dict:
    conn = None
    try:
        conn = _get_pyodbc_conn(db_name=db_name)
        candidate_ops = get_candidate_operations(conn)
        prior_ops_by_id = _index_operations(prior_cache.get("operations", []))

        # Only touch TA_ASSEMBLY_DEF when there's actually something to classify.
        candidate_components = get_assembly_candidates(conn) if candidate_ops else []

        new_ops_by_id: dict = {}
        stats = {"proposals_written": 0, "proposals_classified": 0, "proposals_reused": 0, "operations_failed": 0}
        for i, op in enumerate(candidate_ops):
            if i > 0:
                time.sleep(_OP_DELAY_SECONDS)
            station_op = op["station_op"]
            prior_op = prior_ops_by_id.get(station_op)
            dismissed_headers = list(prior_op["dismissed_headers"]) if prior_op else []
            prior_by_header = {p.get("name_in_header"): p for p in prior_op["proposals"]} if prior_op else {}

            try:
                headers = _scan_operation_with_retry(conn, station_op)
            except Exception as e:
                logger.error("Mapping scan of station_op %s in %s failed: %s", station_op, db_name, e)
                stats["operations_failed"] += 1
                if prior_op is not None:
                    new_ops_by_id[station_op] = prior_op
                continue

            proposals = []
            for header in headers:
                name_in_header = header["name_in_header"]
                if name_in_header in dismissed_headers:
                    # Never pay for an LLM call on a header already dismissed.
                    continue
                prior_proposal = prior_by_header.get(name_in_header)
                if prior_proposal is not None and not _is_fallback_proposal(prior_proposal):
                    # Incremental merge: a real prior classification is kept as-is so
                    # suggestions stay stable night to night and cost stays flat.
                    proposals.append({**prior_proposal, "record_count": header["record_count"]})
                    stats["proposals_reused"] += 1
                else:
                    classification = anthropic_client.classify_mapping_header(
                        name_in_header, header["sample_values"], candidate_components,
                    )
                    proposals.append({
                        **classification,
                        "name_in_header": name_in_header,
                        "sample_values": header["sample_values"],
                        "record_count": header["record_count"],
                    })
                    stats["proposals_classified"] += 1

            stats["proposals_written"] += len(proposals)
            new_ops_by_id[station_op] = {
                "station_op": station_op,
                "dismissed_headers": dismissed_headers,
                "proposals": proposals,
            }

        _write_merged_with_disk_dismissals(db_name, new_ops_by_id)
        return {"operations_scanned": len(candidate_ops), **stats}
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception as close_err:
                logger.error("Failed to close connection for %s: %s", db_name, close_err)


def run_mapping_scan(min_cache_age_hours: float = 0.0) -> dict:
    """
    Composition root: for each configured DB, open a connection, find candidate
    operations, classify their newly-unmapped headers via the LLM (reusing prior
    real classifications, skipping anything dismissed), and persist the merged
    proposals cache. One DB's failure is recorded and never stops the others.
    DBs whose cache is younger than min_cache_age_hours are skipped.
    """
    result: dict = {
        "scanned_at": datetime.now(timezone.utc).isoformat(),
        "databases": {},
    }

    if db_manager.is_simulation:
        result["skipped"] = "simulation_mode"
        return result

    targets = load_scan_targets()
    if not anthropic_client.is_available():
        # Without a key every call would fail and fill the cache with fallback
        # proposals that look real — leave the existing caches untouched instead.
        logger.warning("Mapping scan skipped: LLM unavailable (no ANTHROPIC_API_KEY).")
        for db_name in targets:
            result["databases"][db_name] = {"skipped": "llm_unavailable"}
        return result

    for db_name in targets:
        try:
            prior_cache = read_mapping_proposals(db_name)
            if _is_cache_fresh(prior_cache, min_cache_age_hours):
                result["databases"][db_name] = {"skipped": "recently_scanned"}
                continue
            result["databases"][db_name] = _scan_database(db_name, prior_cache)
        except Exception as e:
            logger.error("Mapping scan failed for %s: %s", db_name, e)
            result["databases"][db_name] = {"error": str(e)}

    logger.info("Mapping scan finished: %s", result["databases"])
    return result


def _seconds_until_next_run(scan_hour: int, now: datetime | None = None) -> float:
    now = now or datetime.now()
    next_run = now.replace(hour=scan_hour, minute=0, second=0, microsecond=0)
    if next_run <= now:
        next_run += timedelta(days=1)
    return (next_run - now).total_seconds()


async def mapping_scan_loop(scan_hour: int, interval_hours: float):
    """
    Sleeps until the next scan_hour:00 local time, scans, repeats. No run at boot:
    the auto-heal task restarts the backend during working hours. Cancelled on shutdown.
    """
    # Half the interval: a daily run's previous cache is ~24h minus the scan's own
    # duration old, so the full interval would skip legitimate runs. Half still
    # blocks a same-night re-run (e.g. two backend instances).
    min_cache_age_hours = interval_hours / 2
    while True:
        await asyncio.sleep(_seconds_until_next_run(scan_hour))
        try:
            await asyncio.to_thread(run_mapping_scan, min_cache_age_hours)
        except Exception as e:
            logger.error("Error en mapping_scan_loop: %s", e)

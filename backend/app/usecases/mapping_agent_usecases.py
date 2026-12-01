import asyncio
import json
import logging
import os
import re
import tempfile
from datetime import datetime, timezone

from app.data.database import db_manager
from app.data.llm import anthropic_client
from app.presentation.api.v1.trace_audit_router import _rows_to_dicts, _extract_signature, _repair_glued_tokens, _get_pyodbc_conn

logger = logging.getLogger(__name__)

_SCAN_TARGETS_FILE = "mapping_scan_targets.json"
_EXCLUDED_KEYWORDS = ["RECOVERY", "RECUPERACION", "PRUEBA", "PRUEBAS", "TEST", "CALIDAD", "LANZAMIENTO", "ANALISIS", "ANÁLISIS"]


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


_CANDIDATE_OPERATIONS_SQL = """
SELECT o.StationOP, o.StationName, o.id_GROUP, g.AssemblyName
FROM dbo.TA_LINE_OPERATION o WITH (NOLOCK)
JOIN dbo.TA_LINE_GROUP g WITH (NOLOCK) ON g.id = o.id_GROUP
WHERE o.id_GROUP IS NOT NULL
"""


def get_candidate_operations(conn) -> list[dict]:
    cur = conn.cursor()
    cur.execute(_CANDIDATE_OPERATIONS_SQL)
    rows = [
        {
            "station_op": r["StationOP"],
            "station_name": r["StationName"],
            "id_group": r["id_GROUP"],
            "assembly_name": r["AssemblyName"],
        }
        for r in _rows_to_dicts(cur)
    ]
    return [
        r for r in rows
        if not any(k in (r["station_name"] or "").upper() for k in _EXCLUDED_KEYWORDS)
    ]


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


# Same cheap bucket query `get_structure_timeline` uses (trace_audit_router.py) to
# group TA_BUFFER_TABLE by month + comma-count without parsing DATA for every row —
# simplified here to the single most common structure across the whole buffer,
# since this only needs today's current mapping gaps, not a full historical timeline.
_STRUCTURE_BUCKETS_SQL = """
SELECT YEAR([Timestamp]) AS yr, MONTH([Timestamp]) AS mo, cc,
       COUNT(*) AS cnt, MIN(ID) AS sample_id
FROM (
    SELECT ID, [Timestamp],
           LEN(CAST(DATA AS NVARCHAR(MAX))) - LEN(REPLACE(CAST(DATA AS NVARCHAR(MAX)), ',', '')) AS cc
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = ?
) x
GROUP BY YEAR([Timestamp]), MONTH([Timestamp]), cc
OPTION (MAXDOP 4)
"""


def get_unmapped_headers_with_samples(conn, station_op: int) -> list[dict]:
    try:
        cur = conn.cursor()

        cur.execute(_STRUCTURE_BUCKETS_SQL, station_op)
        buckets = _rows_to_dicts(cur)
        if not buckets:
            return []

        dominant = max(buckets, key=lambda b: b["cnt"])

        cur.execute(
            "SELECT ID, CAST(DATA AS NVARCHAR(MAX)) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?",
            dominant["sample_id"],
        )
        sample_rows = cur.fetchall()
        raw = sample_rows[0][1] if sample_rows else ""

        cur.execute("SELECT TOP 1 id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP = ?", station_op)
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
    except Exception as e:
        print(f"Error scanning station_op {station_op}: {e}")
        return []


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


def run_mapping_scan() -> dict:
    """
    Composition root: for each configured DB, open a connection, find candidate
    operations, classify their unmapped headers via the LLM (skipping anything
    already dismissed), and persist the merged proposals cache. One DB's failure
    is recorded and never stops the scan of the others.
    """
    result: dict = {
        "scanned_at": datetime.now(timezone.utc).isoformat(),
        "databases": {},
    }

    if db_manager.is_simulation:
        result["skipped"] = "simulation_mode"
        return result

    for db_name in load_scan_targets():
        conn = None
        try:
            conn = _get_pyodbc_conn(db_name=db_name)
            candidate_ops = get_candidate_operations(conn)
            prior_cache = read_mapping_proposals(db_name)
            prior_ops_by_id = {
                o.get("station_op"): o for o in prior_cache.get("operations", [])
            }

            # Only touch TA_ASSEMBLY_DEF when there's actually something to classify.
            candidate_components = get_assembly_candidates(conn) if candidate_ops else []

            new_operations = []
            proposals_written = 0
            for op in candidate_ops:
                station_op = op["station_op"]
                prior_op = prior_ops_by_id.get(station_op)
                dismissed_headers = list(prior_op.get("dismissed_headers", [])) if prior_op else []

                headers = get_unmapped_headers_with_samples(conn, station_op)
                proposals = []
                for header in headers:
                    name_in_header = header["name_in_header"]
                    if name_in_header in dismissed_headers:
                        # Never pay for an LLM call on a header already dismissed.
                        continue
                    classification = anthropic_client.classify_mapping_header(
                        name_in_header, header["sample_values"], candidate_components,
                    )
                    proposals.append({
                        **classification,
                        "name_in_header": name_in_header,
                        "sample_values": header["sample_values"],
                        "record_count": header["record_count"],
                    })
                    proposals_written += 1

                new_operations.append({
                    "station_op": station_op,
                    "dismissed_headers": dismissed_headers,
                    "proposals": proposals,
                })

            cache = {
                "db": db_name,
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "operations": new_operations,
            }
            _write_mapping_proposals(db_name, cache)
            result["databases"][db_name] = {
                "operations_scanned": len(candidate_ops),
                "proposals_written": proposals_written,
            }
        except Exception as e:
            logger.error("Mapping scan failed for %s: %s", db_name, e)
            result["databases"][db_name] = {"error": str(e)}
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception as close_err:
                    logger.error("Failed to close connection for %s: %s", db_name, close_err)

    return result


async def mapping_scan_loop(interval_hours: float):
    """Corre el scan cada interval_hours (primera corrida inmediata). Se cancela en shutdown."""
    while True:
        try:
            await asyncio.to_thread(run_mapping_scan)
        except Exception as e:
            logger.error("Error en mapping_scan_loop: %s", e)
        await asyncio.sleep(interval_hours * 3600)

from fastapi import APIRouter, HTTPException, Query, status, Depends
from pydantic import BaseModel
from typing import Optional, List
import re as _re
import bisect

from ....data.database import db_manager, get_db_session
from ....data.repositories.sql_repositories import TraceRepositoryImpl
from ....usecases.hierarchy_usecases import TraceAuditUseCase
from ....presentation.schemas.hierarchy_schemas import (
    TraceBufferRecord, SerialFlowNode, SerialFlowEdge, SerialFlowResponse,
)
from sqlalchemy.orm import Session
from sqlalchemy import text
from .endpoints import handle_exception
from ....core.security import require_admin

router = APIRouter()

# Dependency factory for TraceAuditUseCase
def get_trace_audit_usecase(session: Session = Depends(get_db_session)) -> TraceAuditUseCase:
    repo = TraceRepositoryImpl(session)
    return TraceAuditUseCase(repo)


# ── GET /buffer-records ────────────────────────────────────────────────────────

@router.get("/buffer-records", response_model=List[TraceBufferRecord])
def get_buffer_records(
    top: int = Query(50000, ge=1, le=50000),
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    """Get the most recent TA_BUFFER_TABLE records with payload and error information"""
    _sim_check()
    try:
        records = use_case.get_buffer_records(top)
        return [TraceBufferRecord(**record) for record in records]
    except Exception as e:
        handle_exception(e)


def _get_pyodbc_conn(autocommit: bool = True):
    """Fresh pyodbc connection built from the engine URL. Retries once on timeout."""
    import pyodbc
    engine = db_manager.engine
    url = engine.url
    drv_raw = url.query.get('driver') or 'ODBC Driver 17 for SQL Server'
    drv = (drv_raw[0] if isinstance(drv_raw, (list, tuple)) else drv_raw).replace('+', ' ')
    srv = f"{url.host},{url.port}" if url.port else url.host
    cs = (
        f"DRIVER={{{drv}}};"
        f"SERVER={srv};"
        f"DATABASE={url.database};"
        f"UID={url.username};"
        f"PWD={url.password or ''};"
    )
    # Retry once: first attempt with 20 s timeout, retry with 60 s
    for timeout in (20, 60):
        try:
            return pyodbc.connect(cs, autocommit=autocommit, timeout=timeout)
        except pyodbc.OperationalError as e:
            if timeout == 60:
                raise
            if "timeout" not in str(e).lower():
                raise

def _sim_check():
    if db_manager.is_simulation:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sin conexión a SQL Server. Configure la base de datos primero."
        )

def _rows_to_dicts(cursor) -> list[dict]:
    if not cursor.description:
        return []
    cols = [d[0] for d in cursor.description]
    return [dict(zip(cols, row)) for row in cursor.fetchall()]

def _fetch_all_rs(cursor) -> list[list[dict]]:
    """Collect every result set from a stored procedure."""
    results = []
    while True:
        if cursor.description is not None:
            cols = [d[0] for d in cursor.description]
            rows = cursor.fetchall()
            results.append([dict(zip(cols, row)) for row in rows])
        try:
            has_more = cursor.nextset()
        except Exception:
            break
        if not has_more:
            break
    return results


# ── GET /traceability-count ────────────────────────────────────────────────────

@router.get("/traceability-count")
def get_traceability_count():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM dbo._TRACEABILITY WITH (NOLOCK)")
        row = cur.fetchone()
        conn.close()
        return {"count": row[0] if row else 0}
    except Exception as e:
        handle_exception(e)


# ── GET /totals ────────────────────────────────────────────────────────────────

@router.get("/totals")
def get_buffer_totals():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) AS no_error,
                SUM(CASE WHEN PROCESSING_ERROR > 0 THEN 1 ELSE 0 END) AS with_error,
                CAST(MIN(CASE WHEN PROCESSING_ERROR > 0 THEN Timestamp END) AS varchar(23)) AS oldest_error
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
        """)
        row = cur.fetchone()
        conn.close()
        if not row:
            return {"total": 0, "no_error": 0, "with_error": 0, "oldest_error": None}
        return {
            "total": row[0] or 0,
            "no_error": row[1] or 0,
            "with_error": row[2] or 0,
            "oldest_error": str(row[3]) if row[3] else None,
        }
    except Exception as e:
        handle_exception(e)


# ── GET /by-station ────────────────────────────────────────────────────────────

@router.get("/by-station")
def get_buffer_by_station():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            WITH ConfiguredStations AS (
                SELECT DISTINCT
                    CAST(COALESCE(o.StationOP, g.OP) AS varchar(50)) AS StationOP,
                    COALESCE(NULLIF(LTRIM(RTRIM(o.StationID)), ''), '—') AS StationID
                FROM dbo.TA_LINE_GROUP g WITH (NOLOCK)
                FULL OUTER JOIN dbo.TA_LINE_OPERATION o WITH (NOLOCK)
                    ON g.id = o.id_GROUP AND ISNULL(o.Deleted, 0) = 0
                WHERE COALESCE(o.StationOP, g.OP) IS NOT NULL
            ),
            BufferStats AS (
                SELECT
                    ISNULL(CAST(StationOP AS varchar(50)), 'NULL') AS StationOP,
                    COALESCE(NULLIF(LTRIM(RTRIM(StationID)), ''), '—') AS StationID,
                    SUM(CASE WHEN PROCESSING_ERROR > 0 THEN 1 ELSE 0 END) AS With_Error,
                    SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) AS No_Error,
                    CAST(MIN(CASE WHEN PROCESSING_ERROR > 0 THEN Timestamp END) AS varchar(23)) AS Oldest,
                    CAST(MAX(CASE WHEN PROCESSING_ERROR > 0 THEN Timestamp END) AS varchar(23)) AS Most_Recent
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                GROUP BY StationOP, StationID
            )
            SELECT
                COALESCE(c.StationOP, b.StationOP, 'NULL') AS StationOP,
                COALESCE(c.StationID, b.StationID, '—')    AS StationID,
                ISNULL(b.With_Error, 0)                   AS With_Error,
                ISNULL(b.No_Error, 0)                     AS No_Error,
                b.Oldest,
                b.Most_Recent
            FROM ConfiguredStations c
            FULL OUTER JOIN BufferStats b
                ON c.StationOP = b.StationOP AND c.StationID = b.StationID
            ORDER BY
                CASE WHEN ISNULL(b.With_Error, 0) > 0 THEN 0 ELSE 1 END,
                ISNULL(b.With_Error, 0) DESC,
                TRY_CAST(COALESCE(c.StationOP, b.StationOP) AS int) ASC,
                COALESCE(c.StationOP, b.StationOP) ASC
            OPTION (MAXDOP 4)
        """)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /serial-flow/{station_id} ───────────────────────────────────────────────

@router.get("/serial-flow/{station_id}", response_model=SerialFlowResponse)
def get_serial_flow(
    station_id: str,
    sample_size: int = Query(30, ge=5, le=100),
    days_back: int = Query(30, ge=7, le=180),
):
    """Reconstruye el flujo real estación→estación a partir de varios seriales
    vistos en `station_id` con al menos `days_back` días de antigüedad (para
    asegurar que ya terminaron de recorrer el resto de las estaciones)."""
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()

        cur.execute(f"""
            SELECT TOP ({sample_size}) Serial
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationID = ?
              AND Timestamp <= DATEADD(DAY, ?, GETDATE())
              AND Serial IS NOT NULL AND LTRIM(RTRIM(Serial)) <> ''
            GROUP BY Serial
            ORDER BY MAX(Timestamp) DESC
            OPTION (MAXDOP 4)
        """, station_id, -days_back)
        serials = [r[0] for r in cur.fetchall()]

        if not serials:
            conn.close()
            return SerialFlowResponse(
                anchor_station_id=station_id, serials_sampled=0, days_back=days_back, nodes=[], edges=[],
            )

        placeholders = ",".join("?" for _ in serials)
        cur.execute(f"""
            SELECT Serial, StationID, StationOP, MIN(Timestamp) AS FirstSeen
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE Serial IN ({placeholders})
              AND StationID IS NOT NULL AND LTRIM(RTRIM(StationID)) <> ''
            GROUP BY Serial, StationID, StationOP
            OPTION (MAXDOP 4)
        """, *serials)
        buffer_rows = cur.fetchall()

        by_serial: dict[str, list[tuple]] = {}
        for serial, sid, sop, first_seen in buffer_rows:
            by_serial.setdefault(serial, []).append((first_seen, sid, sop))

        visits: dict[str, int] = {}
        op_by_station: dict[str, Optional[int]] = {}
        edge_counts: dict[tuple[str, str], int] = {}

        for rows in by_serial.values():
            rows.sort(key=lambda r: r[0])
            sequence: list[str] = []
            for _, sid, sop in rows:
                if not sequence or sequence[-1] != sid:
                    sequence.append(sid)
                op_by_station.setdefault(sid, sop)
            for sid in set(sequence):
                visits[sid] = visits.get(sid, 0) + 1
            for a, b in zip(sequence, sequence[1:]):
                key = (a, b)
                edge_counts[key] = edge_counts.get(key, 0) + 1

        station_ids = list(visits.keys())
        names: dict[str, str] = {}
        if station_ids:
            name_placeholders = ",".join("?" for _ in station_ids)
            cur.execute(f"""
                SELECT StationID, StationName
                FROM dbo.TA_LINE_OPERATION WITH (NOLOCK)
                WHERE StationID IN ({name_placeholders})
            """, *station_ids)
            names = {r[0]: r[1] for r in cur.fetchall()}

        conn.close()

        nodes = [
            SerialFlowNode(
                station_id=sid,
                station_name=names.get(sid),
                op_number=op_by_station.get(sid),
                visits=count,
            )
            for sid, count in visits.items()
        ]
        edges = [
            SerialFlowEdge(source=a, target=b, count=count)
            for (a, b), count in edge_counts.items()
        ]

        return SerialFlowResponse(
            anchor_station_id=station_id,
            serials_sampled=len(serials),
            days_back=days_back,
            nodes=nodes,
            edges=edges,
        )
    except Exception as e:
        handle_exception(e)


# ── GET /error-codes ──────────────────────────────────────────────────────────

@router.get("/error-codes")
def get_error_codes():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                PROCESSING_ERROR AS Error_Code,
                COUNT(*)         AS Records
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE PROCESSING_ERROR > 0
            GROUP BY PROCESSING_ERROR
            ORDER BY Records DESC
            OPTION (MAXDOP 4)
        """)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


_GLUED_TOKEN_RE = _re.compile(r'^([A-Za-z_][A-Za-z0-9_\- ]*?)(-?\d+(?:\.\d+)?)$')


def _repair_glued_tokens(raw: str) -> tuple[list[str], set[int]]:
    """
    Un token puede venir sin la coma que separa header de valor (dato de origen mal formado).
    Se detecta y se parte antes del pareo posicional normal.
    Returns (parts, repaired_idx) where repaired_idx has the header-position indices
    (in `parts`) that came from a split token.
    """
    original = raw.split(',')
    parts: list[str] = []
    repaired_idx: set[int] = set()
    for raw_token in original:
        token = raw_token.strip()
        m = _GLUED_TOKEN_RE.match(token)
        if m:
            repaired_idx.add(len(parts))
            parts.append(m.group(1).strip())
            parts.append(m.group(2))
        else:
            parts.append(token)
    return parts, repaired_idx


def _extract_signature(data_str: str) -> tuple:
    """Return (sig_str, headers, first_header, comma_count) for a DATA string."""
    tokens, _ = _repair_glued_tokens(data_str)
    headers = [tokens[i] for i in range(0, len(tokens) - 1, 2) if tokens[i]]
    sig = '|'.join(headers)
    comma_count = data_str.count(',')
    return sig, headers, headers[0] if headers else '', comma_count


def _build_variant_discriminator(sig_groups: dict, current_sig: str) -> tuple[str | None, list[str], list[str]]:
    """
    Build a SQL condition that uniquely identifies records of current_sig's DATA structure.

    Uses CHARINDEX to detect presence/absence of headers that differentiate variants,
    anchored by surrounding commas so partial substring matches are avoided.
    Returns (filter_sql, unique_headers, absent_headers).
    filter_sql is None only when all variants share identical header sets.
    """
    current_set = set(current_sig.split('|')) if current_sig else set()

    other_union: set = set()
    for key in sig_groups:
        if key != current_sig:
            other_union.update(key.split('|') if key else [])

    unique_to_me   = current_set - other_union   # headers only this variant has
    only_in_others = other_union  - current_set  # headers this variant lacks

    conditions: list[str] = []

    # ISNULL guards against NULL DATA (CHARINDEX on NULL returns NULL, not 0/1)
    _data_expr = "ISNULL(CAST(DATA AS NVARCHAR(MAX)), '')"

    if unique_to_me:
        h = next(iter(sorted(unique_to_me)))
        he = h.replace("'", "''")
        conditions.append(f"CHARINDEX(',{he},', ',' + {_data_expr} + ',') > 0")

    if only_in_others:
        for h in sorted(only_in_others):
            he = h.replace("'", "''")
            conditions.append(f"CHARINDEX(',{he},', ',' + {_data_expr} + ',') = 0")

    filter_sql = ' AND '.join(conditions) if conditions else None
    return filter_sql, sorted(unique_to_me), sorted(only_in_others)


# ── Per-record classification helpers ─────────────────────────────────────────

def _parse_data_string(raw: str) -> list[dict]:
    """
    Python port of the frontend parseDataString().
    Splits a comma-separated DATA string into header/value pairs
    and detects issues: Empty header, Numeric header, Duplicate.
    """
    parts, repaired_idx = _repair_glued_tokens(raw)
    rows: list[dict] = []
    seen_headers: dict[str, int] = {}  # header -> count of occurrences so far
    i = 0
    pos = 1
    while i < len(parts) - 1:
        header = parts[i]
        value  = parts[i + 1] if i + 1 < len(parts) else ''
        if not header:
            issue = 'Empty header'
        elif header.isdigit():
            issue = 'Numeric header'
        elif header in seen_headers:
            issue = 'Duplicate'
        elif i in repaired_idx:
            issue = 'Coma faltante (auto-reparado)'
        else:
            issue = None
        seen_headers[header] = seen_headers.get(header, 0) + 1
        rows.append({'pos': pos, 'header': header, 'value': value, 'issue': issue})
        i += 2
        pos += 1
    # Detect trailing comma (odd token count with empty last element — missed by the loop)
    if len(parts) % 2 == 1 and parts and not parts[-1]:
        rows.append({'pos': pos, 'header': '', 'value': '', 'issue': 'Empty header'})
    return rows


def _detect_variant_from_rows(data_rows: list[dict]) -> str:
    """
    Python port of the frontend detectError12Variant().
    Returns one of: trailing_empty_tokens | empty_headers | no_headers |
                    duplicate_columns | no_mapping (fallback)
    NOTE: 'missing_columns' requires mapping comparison — callers handle that separately.
    """
    real_indices = [i for i, r in enumerate(data_rows) if r['header'].strip()]
    last_real = real_indices[-1] if real_indices else -1

    # Empty headers embebidos tienen prioridad sobre trailing tokens
    has_empty_with_value = any(r['issue'] == 'Empty header' and r['value'].strip() for r in data_rows)
    has_embedded_empty   = any(r['issue'] == 'Empty header' and i <= last_real for i, r in enumerate(data_rows))
    if has_empty_with_value or has_embedded_empty:
        return 'empty_headers'

    # Solo trailing puro (sin empty headers embebidos)
    if last_real >= 0:
        trailing = data_rows[last_real + 1:]
        if trailing and all(not r['header'].strip() and not r['value'].strip() for r in trailing):
            return 'trailing_empty_tokens'

    # All headers are empty or numeric → no_headers (data_rows vacío también cae aquí: all() en [] es vacuously true)
    if all(r['issue'] in ('Empty header', 'Numeric header') for r in data_rows):
        return 'no_headers'

    # Any duplicate header
    if any(r['issue'] == 'Duplicate' for r in data_rows):
        return 'duplicate_columns'

    # Fallback — caller decides between missing_columns / no_mapping
    return 'no_mapping'


def _build_dup_pattern_sql(dup_headers: list[str]) -> str | None:
    """
    Build a SQL CASE/WHEN condition that is TRUE when every dup_header
    appears at least twice in the DATA string (i.e. the 2nd CHARINDEX > 0).
    """
    if not dup_headers:
        return None
    clauses = []
    for h in dup_headers:
        he = h.replace("'", "''")
        token = f"'{he},'"
        clauses.append(
            f"CHARINDEX({token}, DATA, CHARINDEX({token}, DATA) + LEN({token})) > 0"
        )
    return ' AND '.join(clauses)


def _get_error_message_variants(station_op: int, error_code: int) -> list[dict]:
    """
    Exact counts per unique ERROR_MESSAGE using GROUP BY.
    Replaces the DATA-parsing approach — NexTrace already classified every record.
    """
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                ISNULL(ERROR_MESSAGE, '')           AS Message,
                COUNT(*)                            AS Records,
                MIN(ID)                             AS Sample_ID,
                CAST(MIN(Timestamp) AS varchar(23)) AS Date_From,
                CAST(MAX(Timestamp) AS varchar(23)) AS Date_To
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
            GROUP BY ISNULL(ERROR_MESSAGE, '')
            ORDER BY MIN(Timestamp) ASC
            OPTION (MAXDOP 4)
        """, station_op, error_code)
        rows = cur.fetchall()
        conn.close()
        result = []
        for r in rows:
            if not r[1]:
                continue
            msg = r[0]
            msg_esc = msg.replace("'", "''")
            result.append({
                'variant': 'no_mapping',
                'message': msg,
                'Records': r[1],
                'sample_id': r[2],
                'dup_headers': [],
                'pattern_sql': f"ISNULL(ERROR_MESSAGE, '') = '{msg_esc}'",
                'sample_message': msg,
                'headers': [],
                'date_from': r[3],
                'date_to': r[4],
            })
        return result
    except Exception:
        return []


def _compress_id_ranges(ids: list[int]) -> str:
    """
    Collapse a sorted list of IDs into contiguous BETWEEN ranges.
    IDs from the same failure burst are IDENTITY-sequential and arrive in
    contiguous runs, so this keeps the filter tiny regardless of record count
    while still matching the exact ID set (unlike a header-based heuristic).
    A literal `ID IN (...)` with thousands of values makes SQL Server's plan
    compilation blow past the query governor cost/time limit and get canceled.
    Always parenthesized so it's safe to splice into `AND {filter}` call sites
    that don't add their own wrapping parens.
    """
    if not ids:
        return "(1 = 0)"
    clauses = []
    start = prev = ids[0]
    for i in ids[1:]:
        if i == prev + 1:
            prev = i
            continue
        clauses.append(f"ID = {start}" if start == prev else f"ID BETWEEN {start} AND {prev}")
        start = prev = i
    clauses.append(f"ID = {start}" if start == prev else f"ID BETWEEN {start} AND {prev}")
    return f"({' OR '.join(clauses)})"


_MAX_HYBRID_CLAUSES = 40
# Tope de cláusulas OR aceptables en el filtro "NOT (...)" de la Estrategia 2.
# El cuello de botella real de SQL Server es el número de predicados OR que el
# optimizador tiene que evaluar al compilar el plan (query governor cost/time
# limit), no la cantidad cruda de IDs — por eso se mide sobre el SQL YA
# comprimido, no sobre len(foreign_ids).


def _build_group_time_or_id_filter(
    own_ids: list[int],
    own_timestamps: list[str | None],
    group_key: tuple,
    all_ts: list[str],
    all_ids: list[int],
    all_keys: list[tuple],
) -> str:
    """
    Preferir un filtro por rango de Timestamp sobre un filtro por rango de ID
    cuando se mantiene compacto.

    Los IDs son un IDENTITY global de toda la tabla: los registros propios de
    una variante quedan intercalados con IDs de otras estaciones/variantes, y
    `_compress_id_ranges` degenera en cientos/miles de cláusulas OR — SQL
    Server aborta la compilación del plan (query governor cost/time limit).
    Los timestamps, en cambio, son contiguos por ráfaga de falla, así que un
    BETWEEN sobre el [min, max] propio del grupo casi siempre es corto *y*
    correcto, siempre que ningún registro de OTRA variante caiga en esa misma
    ventana.

    Estrategia de 3 niveles, la más compacta primero:
      1. Rango puro de tiempo       — ningún registro ajeno cae dentro de
         [min, max] → `(Timestamp BETWEEN ...)`.
      2. Híbrida tiempo + exclusión — caen algunos ajenos pero comprimen a
         pocas cláusulas → `(Timestamp BETWEEN ... AND NOT (<rangos ajenos>))`.
      3. Rangos de ID (fallback)    — los ajenos no comprimen lo suficiente,
         o el propio grupo tiene algún Timestamp NULL (BETWEEN nunca hace
         match con NULL, perdería esos registros) → idéntico al
         `_compress_id_ranges(own_ids)` de hoy, sin regresión.

    `all_ts`/`all_ids`/`all_keys` son arreglos paralelos, pre-ordenados por
    timestamp, que cubren todo registro con Timestamp no-NULL de la
    combinación station_op+error_code. Los construye el llamador una sola vez
    y los comparte entre todos los grupos.

    Siempre parentizado — mismo contrato que `_compress_id_ranges`.
    """
    if any(ts is None for ts in own_timestamps):
        return _compress_id_ranges(own_ids)

    min_ts = min(own_timestamps)
    max_ts = max(own_timestamps)
    lo = bisect.bisect_left(all_ts, min_ts)
    hi = bisect.bisect_right(all_ts, max_ts)

    foreign_ids = [
        rid for rid, key in zip(all_ids[lo:hi], all_keys[lo:hi])
        if key != group_key
    ]

    # CONVERT explícito (no comparación implícita string-datetime) evita
    # ambigüedad de locale; la columna queda sin envolver para que el índice
    # (StationOP, PROCESSING_ERROR) INCLUDE(..., Timestamp, ...) siga siendo
    # sargable.
    time_clause = (
        f"Timestamp BETWEEN CONVERT(datetime2(3), '{min_ts}', 121) "
        f"AND CONVERT(datetime2(3), '{max_ts}', 121)"
    )

    if not foreign_ids:
        return f"({time_clause})"

    foreign_filter = _compress_id_ranges(sorted(foreign_ids))
    if foreign_filter.count(' OR ') + 1 <= _MAX_HYBRID_CLAUSES:
        return f"({time_clause} AND NOT {foreign_filter})"

    return _compress_id_ranges(own_ids)


def _classify_error_variants(station_op: int, error_code: int, session) -> list[dict]:
    """
    Classify every active record by its actual header/value pairs.
    A variant is scoped with its exact IDs, preventing empty values (`,,`) from
    being confused with empty headers and preventing fixes from crossing variants.
    """
    try:
        res = session.execute(text("""
            SELECT b.ID,
                   ISNULL(CAST(b.DATA AS NVARCHAR(MAX)), '') AS DATA,
                   ISNULL(b.ERROR_MESSAGE, '')               AS ERROR_MESSAGE,
                   CAST(b.Timestamp AS varchar(23))           AS Timestamp
            FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
            WHERE b.StationOP = :op AND b.PROCESSING_ERROR = :ec
            ORDER BY b.ID ASC
            OPTION (MAXDOP 4)
        """), {'op': station_op, 'ec': error_code})
        groups: dict[tuple, dict] = {}
        for row in res.fetchall():
            record_id, raw_data, message, timestamp = row
            data_rows = _parse_data_string(raw_data)
            variant = _detect_variant_from_rows(data_rows)
            empty_pairs = tuple(
                r['pos'] for r in data_rows if r['issue'] == 'Empty header'
            )
            duplicate_headers = tuple(dict.fromkeys(
                r['header'] for r in data_rows if r['issue'] == 'Duplicate'
            ))
            headers = tuple(r['header'] for r in data_rows if r['header'])
            signature = (
                empty_pairs if variant == 'empty_headers' else
                duplicate_headers if variant == 'duplicate_columns' else
                headers
            )
            key = (variant, signature)
            group = groups.setdefault(key, {
                'variant': variant,
                'ids': [],
                'timestamps': [],
                'message': message,
                'dup_headers': list(duplicate_headers),
                'headers': list(headers),
                'empty_pairs': empty_pairs,
            })
            group['ids'].append(record_id)
            group['timestamps'].append(timestamp)

        # Vista global, ordenada por timestamp, de todo registro con Timestamp
        # no-NULL de esta combinación station_op+error_code — así cada grupo
        # puede responder "¿algún registro de OTRA variante cae en mi propia
        # ventana [min, max]?" en memoria, sin ida y vuelta extra a SQL.
        _flat = [
            (ts, gkey, gid)
            for gkey, g in groups.items()
            for gid, ts in zip(g['ids'], g['timestamps'])
            if ts is not None
        ]
        _flat.sort(key=lambda item: item[0])
        all_ts = [item[0] for item in _flat]
        all_keys = [item[1] for item in _flat]
        all_ids = [item[2] for item in _flat]

        result = []
        for group_key, group in groups.items():
            ids = sorted(group['ids'])
            empty_pairs = group['empty_pairs']
            label = group['message']
            if group['variant'] == 'empty_headers' and empty_pairs:
                label = ' · '.join(f'Header vacío en par {pos + 1}' for pos in empty_pairs)
            ts_present = [t for t in group['timestamps'] if t is not None]
            result.append({
                'variant': group['variant'],
                'message': label,
                'Records': len(ids),
                'dup_headers': group['dup_headers'],
                'pattern_sql': _build_group_time_or_id_filter(
                    ids, group['timestamps'], group_key, all_ts, all_ids, all_keys
                ),
                'sample_id': ids[0],
                'sample_message': group['message'],
                'headers': group['headers'],
                'date_from': min(ts_present) if ts_present else None,
                'date_to': max(ts_present) if ts_present else None,
            })
        return sorted(result, key=lambda item: (item['date_from'] or '', item['sample_id']))

    except Exception:
        return []  # non-critical — caller still returns base error info


# ── GET /active-errors/{station_op} ───────────────────────────────────────────

@router.get("/active-errors/{station_op}")
def get_active_errors(station_op: int, session: Session = Depends(get_db_session)):
    _sim_check()
    try:
        res = session.execute(text("""
            SELECT
                PROCESSING_ERROR                        AS Error_Code,
                COUNT(*)                                AS Records,
                MIN(ID)                                 AS Oldest_ID,
                MAX(ID)                                 AS Latest_ID,
                CAST(MIN(Timestamp) AS varchar(23))     AS Date_From,
                CAST(MAX(Timestamp) AS varchar(23))     AS Date_To,
                MIN(ISNULL(ERROR_MESSAGE, ''))          AS Sample_Message
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK, FORCESEEK)
            WHERE StationOP = :op AND PROCESSING_ERROR > 0
            GROUP BY PROCESSING_ERROR
            ORDER BY MIN(Timestamp) ASC, PROCESSING_ERROR ASC
            OPTION (MAXDOP 4)
        """), {'op': station_op})
        rows = [dict(r._mapping) for r in res.fetchall()]
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /error-variants/{station_op}/{error_code} ─────────────────────────────

@router.get("/error-variants/{station_op}/{error_code}")
def get_error_variants(station_op: int, error_code: int, session: Session = Depends(get_db_session)):
    _sim_check()
    return _classify_error_variants(station_op, error_code, session)


# ── GET /error-signature/{station_op}/{error_code} ────────────────────────────

@router.get("/error-signature/{station_op}/{error_code}")
def get_error_signature(station_op: int, error_code: int, session: Session = Depends(get_db_session)):
    _sim_check()
    try:
        # Two-step pattern: inner subquery on indexed columns, outer JOIN fetches LOB DATA by PK
        res_b = session.execute(text("""
            SELECT b.ID, ISNULL(CAST(b.DATA AS NVARCHAR(MAX)), '') AS DATA,
                CAST(b.Timestamp AS varchar(23)) AS Timestamp
            FROM (
                SELECT TOP 10 ID
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK, FORCESEEK)
                WHERE StationOP = :op AND PROCESSING_ERROR = :ec
                ORDER BY ID ASC
            ) ids
            INNER JOIN dbo.TA_BUFFER_TABLE b WITH (NOLOCK) ON b.ID = ids.ID
            OPTION (MAXDOP 4)
        """), {'op': station_op, 'ec': error_code})
        samples = [dict(r._mapping) for r in res_b.fetchall()]

        if not samples:
            return [{'signature_id': None, 'headers': [], 'first_header': None, 'data_filter_sql': None}]

        # Group by sig_str only — records with same headers but different comma counts
        # represent the same DATA structure and must be treated as one variant.
        sig_groups: dict = {}
        for s in samples:
            sig, headers, first_hdr, _ = _extract_signature(s.get('DATA') or '')
            if sig not in sig_groups:
                sig_groups[sig] = {
                    'ids': [], 'timestamps': [], 'headers': headers,
                    'first_header': first_hdr,
                }
            sig_groups[sig]['ids'].append(s['ID'])
            sig_groups[sig]['timestamps'].append(s.get('Timestamp') or '')

        sorted_sigs = sorted(sig_groups.items(), key=lambda x: min(x[1]['ids']))

        if len(sorted_sigs) == 1:
            sig_str, grp = sorted_sigs[0]
            return [{'signature_id': sig_str, 'headers': grp['headers'],
                     'first_header': grp['first_header'] or None,
                     'data_filter_sql': None,
                     'unique_headers': [], 'absent_headers': [],
                     'sample_id': grp['ids'][0]}]

        # Multiple distinct header structures — build CHARINDEX discriminators
        result = []
        for sig_str, grp in sorted_sigs:
            filter_sql, unique_hdrs, absent_hdrs = _build_variant_discriminator(sig_groups, sig_str)
            cnt = 0

            if filter_sql:
                # filter_sql is built from internal header strings, never user input
                res_c = session.execute(text(f"""
                    SELECT COUNT(*) AS cnt
                    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                    WHERE StationOP = :op AND PROCESSING_ERROR = :ec
                      AND {filter_sql}
                    OPTION (MAXDOP 4)
                """), {'op': station_op, 'ec': error_code})
                r = res_c.fetchone()
                cnt = r[0] if r else 0
            result.append({'signature_id': sig_str, 'headers': grp['headers'],
                           'first_header': grp['first_header'] or None,
                           'data_filter_sql': filter_sql,
                           'unique_headers': unique_hdrs,
                           'absent_headers': absent_hdrs,
                           'sample_id': grp['ids'][0],
                           'Records': cnt})
        result = [r for r in result if r.get('Records', 0) > 0]
        return result
    except Exception as e:
        handle_exception(e)


# ── POST /validate-empty-tokens ────────────────────────────────────────────────

class ValidateEmptyTokensRequest(BaseModel):
    station_op: int
    error_code: int
    data_filter_sql: str | None = None
    trailing_comma_count: int

@router.post("/validate-empty-tokens")
def validate_empty_tokens(req: ValidateEmptyTokensRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        filter_clause = f"AND {req.data_filter_sql}" if req.data_filter_sql else ""
        # PATINDEX('%[^, ]%', REVERSE(DATA)) > 1 means the DATA ends with trailing
        # comma/space characters (empty token pairs), regardless of exact count.
        cur.execute(f"""
            SELECT
                COUNT(*) AS total_in_variant,
                SUM(CASE WHEN PATINDEX('%[^, ]%', REVERSE(CAST(DATA AS NVARCHAR(MAX)))) > 1 THEN 1 ELSE 0 END) AS records_with_pattern
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
              {filter_clause}
            OPTION (MAXDOP 4)
        """, req.station_op, req.error_code)
        row = cur.fetchone()
        conn.close()
        total = row[0] if row else 0
        matched = row[1] if row else 0
        return {
            "total_in_variant": total,
            "records_with_pattern": matched,
            "all_match": total > 0 and total == matched,
        }
    except Exception as e:
        handle_exception(e)


# ── POST /validate-fix (generic pre-flight validation) ────────────────────────

class ValidateFixRequest(BaseModel):
    station_op: int
    error_code: int
    data_filter_sql: str | None = None
    pattern_sql:     str | None = None

@router.post("/validate-fix")
def validate_fix(req: ValidateFixRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur  = conn.cursor()
        filter_clause = f"AND {req.data_filter_sql}" if req.data_filter_sql else ""
        if req.pattern_sql:
            cur.execute(f"""
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN {req.pattern_sql} THEN 1 ELSE 0 END) AS matching_pattern
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                WHERE StationOP = ? AND PROCESSING_ERROR = ?
                  {filter_clause}
                OPTION (MAXDOP 4)
            """, req.station_op, req.error_code)
            row     = cur.fetchone()
            conn.close()
            total   = row[0] if row else 0
            matched = row[1] if row else 0
            return {
                "total":            total,
                "matching_pattern": matched,
                "all_match":        total > 0 and total == matched,
            }
        else:
            cur.execute(f"""
                SELECT COUNT(*) AS total
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                WHERE StationOP = ? AND PROCESSING_ERROR = ?
                  {filter_clause}
                OPTION (MAXDOP 4)
            """, req.station_op, req.error_code)
            row   = cur.fetchone()
            conn.close()
            total = row[0] if row else 0
            return {
                "total":            total,
                "matching_pattern": None,
                "all_match":        total > 0,
            }
    except Exception as e:
        handle_exception(e)


# ── POST /analyze-mapping ──────────────────────────────────────────────────────

class AnalyzeMappingRequest(BaseModel):
    record_id: int

@router.post("/analyze-mapping")
def analyze_mapping(req: AnalyzeMappingRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn(autocommit=True)
        cur = conn.cursor()
        cur.execute(
            "EXEC dbo._TA_CreateMapping @inputID=?, @reprocess=0, @display_only=1",
            req.record_id,
        )
        all_rs = _fetch_all_rs(cur)
        conn.close()

        diff = []
        message = None
        station_op = None
        operation_id = None
        group_id = None

        for rs in all_rs:
            if not rs:
                continue
            cols = list(rs[0].keys()) if rs else []
            if "status" in cols and diff == []:
                diff = [{"Name": r.get("Name"), "Num": r.get("Num"), "Status": r.get("status") or r.get("Status")} for r in rs]
            elif any(c.lower() == "msg" for c in cols):
                msg_col = next(c for c in cols if c.lower() == "msg")
                message = str(rs[0][msg_col])
            elif "group_id" in cols:
                meta = rs[0]
                station_op = meta.get("StationOP")
                operation_id = meta.get("operation_id")
                group_id = meta.get("group_id")

        # For no_mapping: SP returns group_id=null because TA_LINE_OPERATION_MAP has no rows.
        # Get StationOP from buffer record if SP didn't return it, then look up id_GROUP.
        if group_id is None:
            try:
                conn2 = _get_pyodbc_conn()
                cur2 = conn2.cursor()
                if station_op is None:
                    cur2.execute(
                        "SELECT TOP 1 StationOP FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?",
                        req.record_id,
                    )
                    buf_row = cur2.fetchone()
                    if buf_row and buf_row[0] is not None:
                        station_op = int(buf_row[0])
                if station_op is not None:
                    cur2.execute(
                        "SELECT TOP 1 id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP = ?",
                        int(station_op),
                    )
                    op_row = cur2.fetchone()
                    if op_row and op_row[0] is not None:
                        group_id = int(op_row[0])
                conn2.close()
            except Exception:
                pass

        return {
            "diff": diff,
            "message": message,
            "station_op": station_op,
            "operation_id": operation_id,
            "group_id": group_id,
        }
    except Exception as e:
        handle_exception(e)


# ── GET /data-raw/{record_id} ──────────────────────────────────────────────────

@router.get("/data-raw/{record_id}")
def get_data_raw(record_id: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("SELECT TOP 1 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?", record_id)
        row = cur.fetchone()
        conn.close()
        return {"data": str(row[0]) if row and row[0] else ""}
    except Exception as e:
        handle_exception(e)


# ── GET /error-samples/{station_op}/{error_code} ───────────────────────────────

@router.get("/error-samples/{station_op}/{error_code}")
def get_error_samples(
    station_op: int,
    error_code: int,
    data_filter_sql: Optional[str] = Query(None),
):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        extra = f"AND ({data_filter_sql})" if data_filter_sql else ""
        cur.execute(f"""
            SELECT TOP 100
                ID, Serial,
                PROCESSING_ERROR AS Error_Code,
                LEFT(ERROR_MESSAGE, 300) AS Error,
                CAST(Timestamp AS varchar(23)) AS Timestamp
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
              {extra}
            OPTION (MAXDOP 4)
        """, station_op, error_code)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


@router.get("/error-samples/{station_op}/{error_code}/data")
def get_error_samples_data(
    station_op: int,
    error_code: int,
    data_filter_sql: Optional[str] = Query(None),
):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        extra = f"AND ({data_filter_sql})" if data_filter_sql else ""
        cur.execute(f"""
            SELECT TOP 5
                ID,
                ISNULL(CAST(DATA AS NVARCHAR(MAX)), '') AS data
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
              {extra}
            ORDER BY ID ASC
            OPTION (MAXDOP 4)
        """, station_op, error_code)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /error-message-validate/{station_op}/{error_code} ─────────────────────

@router.get("/error-message-validate/{station_op}/{error_code}")
def validate_error_message_variant(
    station_op: int,
    error_code: int,
    message: str = Query(...),
):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP 20 ID
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK, FORCESEEK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
              AND ISNULL(ERROR_MESSAGE, '') = ?
            ORDER BY ID ASC
            OPTION (MAXDOP 4)
        """, station_op, error_code, message)
        sample_ids = [r[0] for r in cur.fetchall()]
        cur.execute("""
            SELECT COUNT(*)
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK, FORCESEEK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
              AND ISNULL(ERROR_MESSAGE, '') = ?
            OPTION (MAXDOP 4)
        """, station_op, error_code, message)
        row = cur.fetchone()
        count = row[0] if row else 0
        conn.close()
        return {'count': count, 'sample_ids': sample_ids}
    except Exception as e:
        handle_exception(e)


# ── POST /run-sql ──────────────────────────────────────────────────────────────

class RunSqlRequest(BaseModel):
    sql: str

_ALLOWED_SQL_RE = _re.compile(r'^\s*(--[^\n]*\n\s*)*(INSERT|UPDATE)\s', _re.IGNORECASE)

@router.post("/run-sql", dependencies=[Depends(require_admin)])
def run_sql(req: RunSqlRequest):
    _sim_check()
    sql = req.sql.strip()
    if not _ALLOWED_SQL_RE.match(sql):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Solo se permiten sentencias INSERT o UPDATE."
        )
    try:
        conn = _get_pyodbc_conn(autocommit=False)
        cur = conn.cursor()
        cur.execute("SET NOCOUNT ON; SET LOCK_TIMEOUT 30000; SET DEADLOCK_PRIORITY LOW;")
        cur.execute(sql)
        affected = cur.rowcount
        conn.commit()
        conn.close()
        return {"success": True, "rows_affected": affected}
    except Exception as e:
        handle_exception(e)


# ── GET /mapping/{group_id} ────────────────────────────────────────────────────

@router.get("/mapping/{group_id}")
def get_mapping_for_group(group_id: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION,
                FTC, TYPE, FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder,
                Report, AssemblyName, Numeric, Multiplier, UOMCode, Y_Axis, X_Axis
            FROM dbo.TA_LINE_OPERATION_MAP
            WHERE id_GROUP = ?
            ORDER BY POSITION, NAME_IN_TABLE
        """, group_id)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /groups ────────────────────────────────────────────────────────────────

@router.get("/groups")
def get_groups_with_mapping():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT g.id, g.OP, g.Description, g.AssemblyName,
                   CAST(g.isAsmOP_or_FTC AS int) AS isAsmOP_or_FTC,
                   COUNT(m.ID) AS Mapped_Columns
            FROM dbo.TA_LINE_GROUP g
            LEFT JOIN dbo.TA_LINE_OPERATION_MAP m ON m.id_GROUP = g.id
            GROUP BY g.id, g.OP, g.Description, g.AssemblyName, g.isAsmOP_or_FTC
            ORDER BY g.OP
        """)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /next-position/{group_id} ─────────────────────────────────────────────

@router.get("/next-position/{group_id}")
def get_next_position(group_id: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT COALESCE(MAX(TRY_CAST(NAME_IN_TABLE AS int)), -1) AS maxval
            FROM dbo.TA_LINE_OPERATION_MAP
            WHERE id_GROUP = ?
        """, group_id)
        row = cur.fetchone()
        conn.close()
        maxval = row[0] if row and row[0] is not None else -1
        return {"next_position": maxval + 1}
    except Exception as e:
        handle_exception(e)


# ── GET /job-history-steps ────────────────────────────────────────────────────

@router.get("/job-history-steps")
def get_job_history_steps(top: int = Query(200, ge=1, le=1000), db_name: str = Query(None)):
    _sim_check()
    try:
        job_prefix = db_name.replace('_', ' ') if db_name else 'NexTrace CD6'
        job_name = f"{job_prefix} - Parse Results"
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP (?)
                DATEADD(s,
                    (h.run_time / 10000) * 3600 +
                    ((h.run_time % 10000) / 100) * 60 +
                    (h.run_time % 100),
                    CAST(CAST(h.run_date AS varchar(8)) AS datetime)
                ) AS run_datetime,
                h.step_name,
                h.run_status,
                (h.run_duration / 10000) * 3600 +
                ((h.run_duration % 10000) / 100) * 60 +
                (h.run_duration % 100) AS duration_seconds
            FROM msdb.dbo.sysjobhistory h
            JOIN msdb.dbo.sysjobs j ON j.job_id = h.job_id
            WHERE j.name = ?
              AND h.step_id > 0
            ORDER BY h.run_date DESC, h.run_time DESC
        """, top, job_name)
        rows = _rows_to_dicts(cur)
        conn.close()
        for r in rows:
            if r.get('run_datetime'):
                r['run_datetime'] = str(r['run_datetime'])
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /job-exists ───────────────────────────────────────────────────────────

@router.get("/job-exists")
def check_job_exists(db_name: str = Query(None)):
    _sim_check()
    try:
        job_prefix = db_name.replace('_', ' ') if db_name else 'NexTrace CD6'
        job_name = f"{job_prefix} - Parse Results"
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM msdb.dbo.sysjobs WHERE name = ?", job_name)
        row = cur.fetchone()
        exists = row[0] > 0 if row else False
        conn.close()
        return {"exists": exists, "job_name": job_name}
    except Exception as e:
        handle_exception(e)


# ── GET /job-history ──────────────────────────────────────────────────────────

@router.get("/job-history")
def get_job_history(top: int = Query(200, ge=1, le=1000), db_name: str = Query(None)):
    _sim_check()
    try:
        job_prefix = db_name.replace('_', ' ') if db_name else 'NexTrace CD6'
        job_name = f"{job_prefix} - Parse Results"
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP (?)
                DATEADD(s,
                    (h.run_time / 10000) * 3600 +
                    ((h.run_time % 10000) / 100) * 60 +
                    (h.run_time % 100),
                    CAST(CAST(h.run_date AS varchar(8)) AS datetime)
                ) AS run_datetime,
                h.run_status,
                (h.run_duration / 10000) * 3600 +
                ((h.run_duration % 10000) / 100) * 60 +
                (h.run_duration % 100) AS duration_seconds,
                h.message
            FROM msdb.dbo.sysjobhistory h
            JOIN msdb.dbo.sysjobs j ON j.job_id = h.job_id
            WHERE j.name = ?
              AND h.step_id = 0
            ORDER BY h.run_date DESC, h.run_time DESC
        """, top, job_name)
        rows = _rows_to_dicts(cur)
        conn.close()
        for r in rows:
            if r.get('run_datetime'):
                r['run_datetime'] = str(r['run_datetime'])
        return rows
    except Exception as e:
        handle_exception(e)


# ── POST /create-job ──────────────────────────────────────────────────────────

class CreateJobRequest(BaseModel):
    db_name: str

@router.post("/create-job", dependencies=[Depends(require_admin)])
def create_agent_job(req: CreateJobRequest):
    _sim_check()
    try:
        db_name = req.db_name.strip()
        if not db_name:
            raise ValueError("db_name is required")
        job_prefix = db_name.replace('_', ' ')
        job_name = f"{job_prefix} - Parse Results"
        schedule_name = f"Every Minute {job_prefix}"

        sql = f"""
BEGIN TRANSACTION
DECLARE @ReturnCode INT
SELECT @ReturnCode = 0

IF NOT EXISTS (SELECT name FROM msdb.dbo.syscategories WHERE name=N'[Uncategorized (Local)]' AND category_class=1)
BEGIN
    EXEC @ReturnCode = msdb.dbo.sp_add_category @class=N'JOB', @type=N'LOCAL', @name=N'[Uncategorized (Local)]'
    IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback
END

DECLARE @jobId BINARY(16)
EXEC @ReturnCode = msdb.dbo.sp_add_job
    @job_name=N'{job_name}',
    @enabled=1,
    @notify_level_eventlog=0,
    @notify_level_email=0,
    @notify_level_netsend=0,
    @notify_level_page=0,
    @delete_level=0,
    @description=N'NexTrace Parse Results job for {db_name}',
    @category_name=N'[Uncategorized (Local)]',
    @job_id = @jobId OUTPUT
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobstep @job_id=@jobId, @step_name=N'Preprocessing',
    @step_id=1,
    @cmdexec_success_code=0,
    @on_success_action=3,
    @on_success_step_id=0,
    @on_fail_action=3,
    @on_fail_step_id=0,
    @retry_attempts=0,
    @retry_interval=0,
    @os_run_priority=0, @subsystem=N'TSQL',
    @command=N'EXEC [dbo].[_TA_PREPROCESSING]  @TOP = 1000',
    @database_name=N'{db_name}',
    @flags=0
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobstep @job_id=@jobId, @step_name=N'Parse',
    @step_id=2,
    @cmdexec_success_code=0,
    @on_success_action=1,
    @on_success_step_id=0,
    @on_fail_action=2,
    @on_fail_step_id=0,
    @retry_attempts=0,
    @retry_interval=0,
    @os_run_priority=0, @subsystem=N'TSQL',
    @command=N'EXEC [dbo].[_TA_PARSE_RESULTS] @TOP = 2500',
    @database_name=N'{db_name}',
    @flags=0
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_update_job @job_id = @jobId, @start_step_id = 1
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobschedule @job_id=@jobId, @name=N'{schedule_name}',
    @enabled=1,
    @freq_type=4,
    @freq_interval=1,
    @freq_subday_type=4,
    @freq_subday_interval=1,
    @freq_relative_interval=0,
    @freq_recurrence_factor=0,
    @active_start_date=20260101,
    @active_end_date=99991231,
    @active_start_time=0,
    @active_end_time=235959
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobserver @job_id = @jobId, @server_name = N'(local)'
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

COMMIT TRANSACTION
GOTO EndSave
QuitWithRollback:
    IF (@@TRANCOUNT > 0) ROLLBACK TRANSACTION
EndSave:
"""
        conn = _get_pyodbc_conn(autocommit=True)
        cur = conn.cursor()
        cur.execute(sql)
        conn.close()
        return {"created": True, "job_name": job_name}
    except Exception as e:
        handle_exception(e)


# ── POST /rebuild-index ───────────────────────────────────────────────────────

class RebuildIndexRequest(BaseModel):
    tabla: str
    indice: str

@router.post("/rebuild-index", dependencies=[Depends(require_admin)])
def rebuild_index(req: RebuildIndexRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn(autocommit=True)
        cur = conn.cursor()
        # Verify the table is a user table and the index exists on it
        cur.execute("""
            SELECT COUNT(*)
            FROM sys.indexes i
            JOIN sys.tables t ON i.object_id = t.object_id
            WHERE t.name = ? AND i.name = ? AND t.is_ms_shipped = 0
        """, req.tabla, req.indice)
        row = cur.fetchone()
        if not row or row[0] == 0:
            conn.close()
            raise HTTPException(status_code=404, detail=f"Índice '{req.indice}' no existe en la tabla '{req.tabla}'.")
        # Safe to build DDL: tabla validated against allowlist, indice verified in sys.indexes
        ddl = (
            f"ALTER INDEX [{req.indice.replace(']', ']]')}]"
            f" ON [dbo].[{req.tabla.replace(']', ']]')}]"
            f" REBUILD WITH (FILLFACTOR=90)"
        )
        cur.execute(ddl)
        conn.close()
        return {"success": True, "ddl": ddl}
    except HTTPException:
        raise
    except Exception as e:
        handle_exception(e)


# ── POST /reorganize-index ────────────────────────────────────────────────────

class ReorganizeIndexRequest(BaseModel):
    tabla: str
    indice: str

@router.post("/reorganize-index", dependencies=[Depends(require_admin)])
def reorganize_index(req: ReorganizeIndexRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn(autocommit=True)
        cur = conn.cursor()
        cur.execute("""
            SELECT COUNT(*)
            FROM sys.indexes i
            JOIN sys.tables t ON i.object_id = t.object_id
            WHERE t.name = ? AND i.name = ? AND t.is_ms_shipped = 0
        """, req.tabla, req.indice)
        row = cur.fetchone()
        if not row or row[0] == 0:
            conn.close()
            raise HTTPException(status_code=404, detail=f"Índice '{req.indice}' no existe en la tabla '{req.tabla}'.")
        ddl = (
            f"ALTER INDEX [{req.indice.replace(']', ']]')}]"
            f" ON [dbo].[{req.tabla.replace(']', ']]')}]"
            f" REORGANIZE"
        )
        cur.execute(ddl)
        conn.close()
        return {"success": True, "ddl": ddl}
    except HTTPException:
        raise
    except Exception as e:
        handle_exception(e)


# ── GET /index-fragmentation ──────────────────────────────────────────────────

@router.get("/index-fragmentation")
def get_index_fragmentation():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        # Set a 60-second timeout for the DMV scan (can be slow on large databases)
        cur.execute("SET LOCK_TIMEOUT 60000")
        cur.execute("""
            SELECT
                t.name                                               AS tabla,
                ISNULL(i.name, '(HEAP)')                             AS indice,
                i.type_desc                                          AS tipo,
                CAST(s.avg_fragmentation_in_percent AS decimal(5,1)) AS frag_pct,
                s.page_count
            FROM sys.indexes i
            JOIN sys.tables t ON i.object_id = t.object_id
            JOIN sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'LIMITED') s
                ON i.object_id = s.object_id AND i.index_id = s.index_id
            WHERE s.page_count > 0
            ORDER BY s.avg_fragmentation_in_percent DESC, s.page_count DESC
        """)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /station-info/{station_op} ────────────────────────────────────────────

@router.get("/station-info/{station_op}")
def get_station_info(station_op: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT o.StationID, o.StationName, o.id_GROUP, g.Description
            FROM dbo.TA_LINE_OPERATION o WITH (NOLOCK)
            JOIN dbo.TA_LINE_GROUP g WITH (NOLOCK) ON g.id = o.id_GROUP
            WHERE o.StationOP = ?
        """, station_op)
        rows = cur.fetchall()
        conn.close()
        return [
            {
                "station_id": r[0],
                "station_name": r[1],
                "id_group": r[2],
                "group_description": r[3],
            }
            for r in rows
        ]
    except Exception as e:
        handle_exception(e)


# ── GET /blocking-sessions ────────────────────────────────────────────────────

@router.get("/blocking-sessions")
def get_blocking_sessions():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                r.session_id AS Sesion_Bloqueada,
                r.blocking_session_id AS Sesion_Bloqueadora,
                s.login_name,
                s.host_name,
                DB_NAME(r.database_id) AS BaseDatos,
                r.status,
                r.wait_type,
                r.wait_time,
                t.text AS Consulta
            FROM sys.dm_exec_requests r
            INNER JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id
            CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
            WHERE r.blocking_session_id <> 0
        """)
        rows = _rows_to_dicts(cur)
        columns = [d[0] for d in cur.description] if cur.description else []
        conn.close()
        return {"columns": columns, "rows": rows}
    except Exception as e:
        handle_exception(e)


# ── GET /session-detail/{session_id} ─────────────────────────────────────────

@router.get("/session-detail/{session_id}")
def get_session_detail(session_id: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()

        cur.execute("""
            SELECT
                s.session_id,
                s.login_name,
                s.host_name,
                r.status,
                r.command,
                r.wait_type,
                t.text
            FROM sys.dm_exec_sessions s
            LEFT JOIN sys.dm_exec_requests r ON s.session_id = r.session_id
            OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) t
            WHERE s.session_id = ?
        """, session_id)
        session_info = _rows_to_dicts(cur)
        session_cols = [d[0] for d in cur.description] if cur.description else []

        cur.execute("""
            SELECT
                tl.request_session_id,
                OBJECT_NAME(p.object_id) AS Tabla,
                tl.request_mode,
                tl.request_status
            FROM sys.dm_tran_locks tl
            LEFT JOIN sys.partitions p ON tl.resource_associated_entity_id = p.hobt_id
            WHERE tl.request_session_id = ?
        """, session_id)
        locks = _rows_to_dicts(cur)
        locks_cols = [d[0] for d in cur.description] if cur.description else []

        conn.close()
        return {
            "session_info": {"columns": session_cols, "rows": session_info},
            "locks": {"columns": locks_cols, "rows": locks},
        }
    except Exception as e:
        handle_exception(e)


# ── GET /sp-who2 ──────────────────────────────────────────────────────────────

@router.get("/sp-who2")
def get_sp_who2():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("EXEC sp_who2")
        rows = _rows_to_dicts(cur)
        columns = [d[0] for d in cur.description] if cur.description else []
        conn.close()
        return {"columns": columns, "rows": rows}
    except Exception as e:
        handle_exception(e)


# ── POST /kill-session ────────────────────────────────────────────────────────

class KillSessionRequest(BaseModel):
    session_id: int

@router.post("/kill-session", dependencies=[Depends(require_admin)])
def kill_session(req: KillSessionRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn(autocommit=True)
        cur = conn.cursor()
        cur.execute(f"KILL {req.session_id}")
        conn.close()
        return {"success": True, "killed": req.session_id}
    except Exception as e:
        handle_exception(e)

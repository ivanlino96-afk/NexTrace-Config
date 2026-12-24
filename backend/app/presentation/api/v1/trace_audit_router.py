from fastapi import APIRouter, HTTPException, Query, status, Depends, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from pyodbc import IntegrityError as OdbcIntegrityError
from typing import Optional, List, Callable
import re as _re
import bisect
from collections import Counter
from contextlib import closing, nullcontext, suppress
from dataclasses import dataclass, field
from operator import itemgetter
import asyncio
import gzip
import json
import os
import time as _time
import queue as _queue_mod
from concurrent.futures import Future, ProcessPoolExecutor, ThreadPoolExecutor
from threading import Lock
from multiprocessing import Manager

from ....core.process_pause import ProcessPause

from ....data.database import db_manager, get_db_session
from ....data.repositories.sql_repositories import TraceRepositoryImpl, MappingAuditRepositoryImpl
from ....data.repositories.parse_job_repository import ParseJobRepository
from ....usecases.hierarchy_usecases import TraceAuditUseCase, MappingAuditUseCase, ParseJobUseCase
from ....presentation.schemas.hierarchy_schemas import (
    TraceBufferRecord, SerialFlowNode, SerialFlowEdge, SerialFlowResponse,
    MappingAuditUpdateRequest, MappingAuditStateResponse,
    ParseJobProgressResponse, ParseJobHistoryResponse, QueuedEmptyTokenRepairPreview, PlcHeaderRepairResponse,
    StationHeaderSamplesResponse, EmptyHeaderBufferScanRequest, EmptyHeaderBufferScanResponse,
)
from sqlalchemy.orm import Session
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from .endpoints import handle_exception, _ACTIVE_DRAINS
from ....core.security import require_admin
from ....core.process_connection import is_process_connection_error
from ....core.empty_measurement_repair import (
    allows_empty_measurement_repair, build_empty_measurement_filter, is_empty_measurement_record,
)
from ....core.config import DATA_DIR
from ....domain.plc_header_repair import PlcBufferLayouts, ZeroDataCleanupPreview, ZeroDataCleanupSelection

router = APIRouter()

# Dependency factory for TraceAuditUseCase
def get_trace_audit_usecase(session: Session = Depends(get_db_session)) -> TraceAuditUseCase:
    repo = TraceRepositoryImpl(session)
    return TraceAuditUseCase(repo)


def get_parse_job_usecase(session: Session = Depends(get_db_session)) -> ParseJobUseCase:
    return ParseJobUseCase(ParseJobRepository(session))


@router.get(
    "/queued-empty-token-repair/{station_op}",
    response_model=QueuedEmptyTokenRepairPreview,
    response_model_exclude_unset=True,
)
def preview_queued_empty_token_repair(
    station_op: int,
    db_name: str = Query(..., min_length=1, max_length=128),
    after_id: int | None = Query(None, ge=0),
    through_id: int | None = Query(None, ge=0),
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    _sim_check()
    try:
        preview = use_case.preview_queued_empty_token_repair(db_name, station_op, after_id, through_id)
        if after_id is None:
            return QueuedEmptyTokenRepairPreview(records=preview.records, sql=preview.sql)
        return QueuedEmptyTokenRepairPreview.model_validate(preview, from_attributes=True)
    except DBAPIError as e:
        if e.connection_invalidated or is_process_connection_error(e):
            raise HTTPException(
                status_code=503,
                detail="SQL Server interrupted the pending records scan. Try the analysis again.",
            ) from e
        handle_exception(e)
    except Exception as e:
        handle_exception(e)


@router.post(
    "/empty-header-buffer-scan/{station_op}", response_model=EmptyHeaderBufferScanResponse,
    dependencies=[Depends(require_admin)],
)
def scan_empty_header_buffer_page(
    station_op: int, request: EmptyHeaderBufferScanRequest,
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    _sim_check()
    try:
        return use_case.scan_empty_header_buffer_page(
            request.db_name, station_op, request.scope, request.after_id, request.through_id,
        )
    except DBAPIError as e:
        if e.connection_invalidated or is_process_connection_error(e):
            raise HTTPException(503, 'SQL Server interrupted the buffer scan. Try the analysis again.') from e
        handle_exception(e)
    except Exception as e:
        handle_exception(e)


@router.get("/zero-data-cleanup/{station_op}", response_model=ZeroDataCleanupPreview, dependencies=[Depends(require_admin)])
def preview_zero_data_cleanup(
    station_op: int,
    db_name: str = Query(..., min_length=1, max_length=128),
    station_id: str | None = Query(None, min_length=1, max_length=100),
    oldest_id: int | None = Query(None, gt=0),
    latest_id: int | None = Query(None, gt=0),
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    _sim_check()
    selection = None
    if station_id is not None or oldest_id is not None or latest_id is not None:
        if not station_id or oldest_id is None or latest_id is None or oldest_id > latest_id:
            raise HTTPException(status_code=422, detail="Select a station and a valid record range.")
        selection = ZeroDataCleanupSelection(station_id, oldest_id, latest_id)
    try:
        return use_case.preview_zero_data_cleanup(db_name, station_op, selection)
    except Exception as e:
        handle_exception(e)


@router.get("/plc-buffer-layouts/{station_op}", response_model=PlcBufferLayouts, dependencies=[Depends(require_admin)])
def get_plc_buffer_layouts(
    station_op: int,
    db_name: str = Query(..., min_length=1, max_length=128),
    station_id: str = Query(..., min_length=1, max_length=100),
    marker: str = Query(..., min_length=1, max_length=128),
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    _sim_check()
    try:
        return use_case.scan_plc_buffer_layouts(db_name, station_op, station_id, marker)
    except Exception as e:
        handle_exception(e)


@router.get("/plc-header-samples/{station_op}", response_model=StationHeaderSamplesResponse)
def get_station_header_samples(
    station_op: int,
    station_id: str = Query(..., min_length=1, max_length=100),
    db_name: str = Query(..., min_length=1, max_length=128),
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    _sim_check()
    try:
        return use_case.station_header_samples(db_name, station_op, station_id)
    except Exception as e:
        handle_exception(e)


@router.get("/plc-header-repair/{station_op}/{sample_id}", response_model=PlcHeaderRepairResponse)
def preview_plc_header_repair(
    station_op: int,
    sample_id: int,
    db_name: str = Query(..., min_length=1, max_length=128),
    verify_buffer: bool = False,
    use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase),
):
    _sim_check()
    try:
        return use_case.preview_plc_header_repair(db_name, station_op, sample_id, verify_buffer)
    except Exception as e:
        handle_exception(e)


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


def _get_pyodbc_conn(autocommit: bool = True, db_name: str | None = None, query_timeout: int | None = None):
    """Fresh pyodbc connection built from the engine URL. Retries once on timeout.
    Pass db_name to reach a sibling database on the same server without touching
    the globally active connection (used to read another project's own db).
    Pass query_timeout to cap how long any query on this connection can run
    (SQL_ATTR_QUERY_TIMEOUT) — default pyodbc connections have no query timeout,
    so a blocked query (e.g. waiting on a lock) hangs the request forever."""
    import pyodbc
    engine = db_manager.engine
    url = engine.url
    drv_raw = url.query.get('driver') or 'ODBC Driver 17 for SQL Server'
    drv = (drv_raw[0] if isinstance(drv_raw, (list, tuple)) else drv_raw).replace('+', ' ')
    srv = f"{url.host},{url.port}" if url.port else url.host
    cs = (
        f"DRIVER={{{drv}}};"
        f"SERVER={srv};"
        f"DATABASE={db_name or url.database};"
        f"UID={url.username};"
        f"PWD={url.password or ''};"
    )
    # Retry once: first attempt with 20 s timeout, retry with 60 s
    for timeout in (20, 60):
        try:
            conn = pyodbc.connect(cs, autocommit=autocommit, timeout=timeout)
            # Bound lock waits (not overall query duration) so a query blocked on
            # another session's lock fails fast instead of hanging the request forever.
            cur = conn.cursor()
            cur.execute("SET LOCK_TIMEOUT 30000")
            conn.commit()
            cur.close()
            if query_timeout is not None:
                conn.timeout = query_timeout
            return conn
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


# ── Short-TTL in-memory cache for aggregate buffer reads ───────────────────────
# /totals, /by-station y /error-codes son full scans de TA_BUFFER_TABLE que el
# frontend repite en cada carga del dashboard; /active-errors lo repiten varios
# operadores mirando la misma estación. Cache por proceso, sin persistencia.
_agg_cache: dict[str, tuple[float, object]] = {}

def _cache_key(*parts) -> str:
    return "|".join(str(p) for p in parts) + f"|{db_manager.current_config.get('database')}"

def _cache_get(key: str, ttl: float):
    # Bypass cache while una estación de la DB actual se está drenando: el conteo
    # cambia por lote y el usuario espera que "Refresh" lo refleje de inmediato.
    current_db = db_manager.current_config.get('database')
    if any(d.get('db_name') == current_db for d in _ACTIVE_DRAINS.values()):
        return None
    entry = _agg_cache.get(key)
    if entry and (_time.time() - entry[0]) < ttl:
        return entry[1]
    return None

def _cache_set(key: str, value):
    _agg_cache[key] = (_time.time(), value)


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

_TOTALS_TTL = 30

@router.get("/totals")
def get_buffer_totals():
    _sim_check()
    cache_key = _cache_key("totals")
    cached = _cache_get(cache_key, _TOTALS_TTL)
    if cached is not None:
        return cached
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
            result = {"total": 0, "no_error": 0, "with_error": 0, "oldest_error": None}
        else:
            result = {
                "total": row[0] or 0,
                "no_error": row[1] or 0,
                "with_error": row[2] or 0,
                "oldest_error": str(row[3]) if row[3] else None,
            }
        _cache_set(cache_key, result)
        return result
    except Exception as e:
        handle_exception(e)


# ── GET /by-station ────────────────────────────────────────────────────────────

_BY_STATION_TTL = 30

@router.get("/by-station")
def get_buffer_by_station(dbName: Optional[str] = Query(None, description="Sibling database on the same server; defaults to the active connection")):
    _sim_check()
    target_db = dbName or db_manager.current_config.get('database')
    cache_key = f"by_station|{target_db}"
    cached = _cache_get(cache_key, _BY_STATION_TTL)
    if cached is not None:
        return cached
    try:
        conn = _get_pyodbc_conn(db_name=dbName)
        cur = conn.cursor()
        cur.execute("""
            WITH ConfiguredStations AS (
                SELECT DISTINCT
                    CAST(COALESCE(o.StationOP, g.OP) AS varchar(50)) AS StationOP,
                    COALESCE(NULLIF(LTRIM(RTRIM(o.StationID)), ''), '—') AS StationID,
                    g.id_CELL AS CellID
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
                    CAST(MAX(Timestamp) AS varchar(23)) AS Most_Recent
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                GROUP BY StationOP, StationID
            )
            SELECT
                COALESCE(c.StationOP, b.StationOP, 'NULL') AS StationOP,
                COALESCE(c.StationID, b.StationID, '—')    AS StationID,
                ISNULL(b.With_Error, 0)                   AS With_Error,
                ISNULL(b.No_Error, 0)                     AS No_Error,
                b.Oldest,
                b.Most_Recent,
                c.CellID,
                cl.NAME AS CellName
            FROM ConfiguredStations c
            FULL OUTER JOIN BufferStats b
                ON c.StationOP = b.StationOP AND c.StationID = b.StationID
            LEFT JOIN dbo.TA_LINE_CELL cl WITH (NOLOCK)
                ON cl.ID = c.CellID
            ORDER BY
                CASE WHEN ISNULL(b.With_Error, 0) > 0 THEN 0 ELSE 1 END,
                ISNULL(b.With_Error, 0) DESC,
                TRY_CAST(COALESCE(c.StationOP, b.StationOP) AS int) ASC,
                COALESCE(c.StationOP, b.StationOP) ASC
            OPTION (MAXDOP 4)
        """)
        rows = _rows_to_dicts(cur)
        conn.close()
        _cache_set(cache_key, rows)
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET/POST /mapping-audit-ready ───────────────────────────────────────────────
# Checkbox manual "estación ya mapeada" por fila de la tabla Mapping Audit.
# Cache JSON por db (mismo patrón que station_ready_cache): no toca TA_LINE_OPERATION
# ni ninguna tabla real, y se puede leer para cualquier db sin cambiar la conexión activa.

def get_mapping_audit_usecase() -> MappingAuditUseCase:
    return MappingAuditUseCase(MappingAuditRepositoryImpl())

@router.get("/mapping-audit-ready", response_model=MappingAuditStateResponse)
def get_mapping_audit_ready(dbName: str, uc: MappingAuditUseCase = Depends(get_mapping_audit_usecase)):
    try:
        return {"mappedStationKeys": uc.get_mapped_keys(dbName)}
    except Exception as e:
        handle_exception(e)

@router.post("/mapping-audit-ready", response_model=MappingAuditStateResponse, dependencies=[Depends(require_admin)])
def set_mapping_audit_ready(req: MappingAuditUpdateRequest, uc: MappingAuditUseCase = Depends(get_mapping_audit_usecase)):
    try:
        return {"mappedStationKeys": uc.set_mapped_key(req.dbName, req.stationKey, req.mapped)}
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

_ERROR_CODES_TTL = 30

@router.get("/error-codes")
def get_error_codes():
    _sim_check()
    cache_key = _cache_key("error_codes")
    cached = _cache_get(cache_key, _ERROR_CODES_TTL)
    if cached is not None:
        return cached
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
        _cache_set(cache_key, rows)
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /structure-timeline/{station_op} ───────────────────────────────────────

_STRUCTURE_TIMELINE_RUNS: dict = {}
_STRUCTURE_TIMELINE_LOCK = Lock()


@router.get("/structure-timeline/{station_op}")
def get_structure_timeline(station_op: int, dbName: Optional[str] = Query(None), run_id: Optional[str] = None):
    if not run_id:
        return _calculate_structure_timeline(station_op, dbName)
    key = (dbName or db_manager.current_config.get('database'), station_op, run_id)
    with _STRUCTURE_TIMELINE_LOCK:
        now = _time.monotonic()
        for old_key, old_run in list(_STRUCTURE_TIMELINE_RUNS.items()):
            if old_run['finished_at'] is not None and now - old_run['finished_at'] > 60:
                del _STRUCTURE_TIMELINE_RUNS[old_key]
        run = _STRUCTURE_TIMELINE_RUNS.get(key)
        owner = run is None
        if owner:
            run = {
                'future': Future(), 'finished_at': None, 'pause': ProcessPause(),
                'progress': {'processed': 0, 'total': 0, 'last_timestamp': None},
            }
            _STRUCTURE_TIMELINE_RUNS[key] = run
    if not owner:
        return run['future'].result()

    def _update_progress(processed, total, last_timestamp):
        with _STRUCTURE_TIMELINE_LOCK:
            run['progress'] = {'processed': processed, 'total': total, 'last_timestamp': last_timestamp}

    try:
        result = _calculate_structure_timeline(station_op, dbName, run['pause'], _update_progress)
        run['future'].set_result(result)
        return result
    except Exception as exc:
        if is_process_connection_error(exc) or (isinstance(exc, HTTPException) and exc.status_code == 503):
            with _STRUCTURE_TIMELINE_LOCK:
                _STRUCTURE_TIMELINE_RUNS.pop(key, None)
        run['future'].set_exception(exc)
        raise
    finally:
        with _STRUCTURE_TIMELINE_LOCK:
            run['finished_at'] = _time.monotonic()


@router.get("/structure-timeline/{station_op}/progress")
def get_structure_timeline_progress(station_op: int, run_id: str, dbName: Optional[str] = Query(None)):
    key = (dbName or db_manager.current_config.get('database'), station_op, run_id)
    with _STRUCTURE_TIMELINE_LOCK:
        run = _STRUCTURE_TIMELINE_RUNS.get(key)
        if run is None:
            raise HTTPException(status_code=404, detail="No active scan for this run_id")
        progress = dict(run['progress'])
    total = progress['total']
    processed = progress['processed']
    pct = round(processed / total * 100, 1) if total else 0.0
    return {"processed": processed, "total": total, "pct": pct, "last_timestamp": progress['last_timestamp']}


def _load_mapped_headers(cur, station_op: int) -> tuple[Optional[int], set[str]]:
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
    return group_id, mapped_headers


@router.get("/mapped-headers/{station_op}")
def get_mapped_headers(station_op: int, dbName: Optional[str] = Query(None)):
    _sim_check()
    conn = None
    try:
        conn = _get_pyodbc_conn(db_name=dbName)
        group_id, mapped_headers = _load_mapped_headers(conn.cursor(), station_op)
        return {"station_op": station_op, "group_id": group_id, "mapped_headers": sorted(mapped_headers)}
    except Exception as e:
        handle_exception(e)
    finally:
        if conn is not None:
            conn.close()


def _calculate_structure_timeline(
    station_op: int,
    dbName: Optional[str],
    pause: ProcessPause | None = None,
    progress_cb: Optional[Callable[[int, int, object], None]] = None,
):
    _sim_check()
    conn = None
    try:
        if pause is not None:
            pause.checkpoint()
        conn = _get_pyodbc_conn(db_name=dbName)
        cur = conn.cursor()

        group_id, mapped_headers = _load_mapped_headers(cur, station_op)

        if pause is not None:
            pause.checkpoint()
        cur.execute(
            "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?",
            station_op,
        )
        total_count = cur.fetchone()[0] or 0
        if progress_cb is not None:
            progress_cb(0, total_count, None)

        cur.execute("SELECT CAST(SERVERPROPERTY('ProductMajorVersion') AS INT)")
        major_version = cur.fetchone()[0] or 0

        if major_version < 14:  # TRANSLATE() requires SQL Server 2017+ (major version 14)
            cur.execute("""
                SELECT ID, [Timestamp], CAST(DATA AS NVARCHAR(MAX))
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                WHERE StationOP = ?
                ORDER BY [Timestamp], ID
                OPTION (MAXDOP 4)
            """, station_op)
            segments: list[dict] = []
            total_records = 0
            previous_signature = None
            while True:
                if pause is not None:
                    pause.checkpoint()
                rows = cur.fetchmany(1000)
                if not rows:
                    break
                for record_id, timestamp, data in rows:
                    tokens, _ = _repair_glued_tokens(data or '')
                    headers = tokens[0:len(tokens) - 1:2]
                    signature = tuple(headers)
                    total_records += 1
                    if segments and signature == previous_signature:
                        segments[-1]['record_count'] += 1
                        segments[-1]['last_timestamp'] = timestamp
                        continue
                    previous_headers = set(segments[-1]['headers']) if segments else set()
                    segments.append({
                        'headers': headers,
                        'first_timestamp': timestamp,
                        'last_timestamp': timestamp,
                        'record_count': 1,
                        'sample_id': record_id,
                        'unmapped_headers': sorted(set(headers) - mapped_headers - {''}),
                        'new_headers_vs_previous': sorted(set(headers) - previous_headers) if segments else [],
                    })
                    previous_signature = signature
                if progress_cb is not None:
                    progress_cb(total_records, total_count, timestamp)

            return {
                "station_op": station_op,
                "group_id": group_id,
                "mapped_headers": sorted(mapped_headers),
                "total_records": total_records,
                "segments": segments,
            }

        # Fast path (SQL Server 2017+): transfer a cheap fingerprint instead of the
        # full DATA text, fetching DATA only for suspected segment boundaries
        # (chunked). The fingerprint strips digits and numeric punctuation before
        # hashing, so values (almost always numeric) don't affect it — but it can
        # still occasionally over-split (e.g. a free-text value differs between two
        # rows that share the same headers), so the real headers parsed below are
        # what decide the final segments: adjacent entries with identical headers
        # are merged back together regardless of what the fingerprint said.
        _FP_STRIP_CHARS = '0123456789.-+'
        cur.execute(f"""
            SELECT ID, [Timestamp],
                   CHECKSUM(REPLACE(TRANSLATE(ISNULL(CAST(DATA AS NVARCHAR(MAX)), ''), '{_FP_STRIP_CHARS}', '{'#' * len(_FP_STRIP_CHARS)}'), '#', ''))
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ?
            ORDER BY [Timestamp], ID
            OPTION (MAXDOP 4)
        """, station_op)
        segments: list[dict] = []
        total_records = 0
        previous_fingerprint = None
        while True:
            if pause is not None:
                pause.checkpoint()
            rows = cur.fetchmany(1000)
            if not rows:
                break
            for record_id, timestamp, fingerprint in rows:
                total_records += 1
                if segments and fingerprint == previous_fingerprint:
                    segments[-1]['record_count'] += 1
                    segments[-1]['last_timestamp'] = timestamp
                    continue
                segments.append({
                    'sample_id': record_id,
                    'first_timestamp': timestamp,
                    'last_timestamp': timestamp,
                    'record_count': 1,
                })
                previous_fingerprint = fingerprint
            if progress_cb is not None:
                progress_cb(total_records, total_count, timestamp)

        CHUNK = 1000
        data_by_id: dict[int, str] = {}
        for start in range(0, len(segments), CHUNK):
            if pause is not None:
                pause.checkpoint()
            chunk_ids = [seg['sample_id'] for seg in segments[start:start + CHUNK]]
            placeholders = ','.join('?' for _ in chunk_ids)
            cur.execute(
                f"SELECT ID, CAST(DATA AS NVARCHAR(MAX)) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID IN ({placeholders})",
                chunk_ids,
            )
            for row_id, row_data in cur.fetchall():
                data_by_id[row_id] = row_data

        merged_segments: list[dict] = []
        for seg in segments:
            tokens, _ = _repair_glued_tokens(data_by_id.get(seg['sample_id']) or '')
            headers = tokens[0:len(tokens) - 1:2]
            if merged_segments and headers == merged_segments[-1]['headers']:
                prev = merged_segments[-1]
                prev['record_count'] += seg['record_count']
                prev['last_timestamp'] = seg['last_timestamp']
                continue
            merged_segments.append({
                'headers': headers,
                'first_timestamp': seg['first_timestamp'],
                'last_timestamp': seg['last_timestamp'],
                'record_count': seg['record_count'],
                'sample_id': seg['sample_id'],
                'unmapped_headers': sorted(set(headers) - mapped_headers - {''}),
            })

        previous_headers: set[str] = set()
        for i, seg in enumerate(merged_segments):
            seg['new_headers_vs_previous'] = sorted(set(seg['headers']) - previous_headers) if i > 0 else []
            previous_headers = set(seg['headers'])

        return {
            "station_op": station_op,
            "group_id": group_id,
            "mapped_headers": sorted(mapped_headers),
            "total_records": total_records,
            "segments": merged_segments,
        }
    except Exception as e:
        handle_exception(e)
    finally:
        if conn is not None:
            conn.close()


# ── GET /mapping-proposals · POST /mapping-proposals/dismiss ──────────────────
# Lee/descarta propuestas del mapping agent (cache JSON escrito por run_mapping_scan,
# Tasks 1-7). `mapping_agent_usecases.py` ya importa de este módulo a nivel de
# módulo (_rows_to_dicts/_extract_signature/_repair_glued_tokens/_get_pyodbc_conn,
# Tasks 3/4/6) — un import a nivel de módulo en sentido inverso aquí sería un ciclo
# (A importa B, B importa A), y además import-order-dependent si se hiciera al
# final del archivo (test_mapping_agent.py importa mapping_agent_usecases antes
# que app.main). Estos dos wrappers difieren el import real al momento de la
# llamada (ambos módulos ya están cargados para entonces), pero siguen existiendo
# como atributos normales de ESTE módulo — por eso los tests pueden hacer
# `mock.patch('...trace_audit_router.read_mapping_proposals', ...)` directamente.
# Sin `_sim_check()`: igual que /mapping-audit-ready, solo leen/escriben el cache
# JSON, no abren conexión a SQL Server.

def read_mapping_proposals(db_name: str) -> dict:
    from app.usecases.mapping_agent_usecases import read_mapping_proposals as _read
    return _read(db_name)


def dismiss_mapping_proposal(db_name: str, station_op: int, header: str) -> dict:
    from app.usecases.mapping_agent_usecases import dismiss_mapping_proposal as _dismiss
    return _dismiss(db_name, station_op, header)


class DismissMappingProposalRequest(BaseModel):
    dbName: Optional[str] = None
    station_op: int
    header: str


@router.get("/mapping-proposals")
def get_mapping_proposals(dbName: Optional[str] = Query(None)):
    try:
        target_db = dbName or db_manager.current_config.get('database')
        return read_mapping_proposals(target_db)
    except Exception as e:
        handle_exception(e)


@router.post("/mapping-proposals/dismiss", dependencies=[Depends(require_admin)])
def post_dismiss_mapping_proposal(body: DismissMappingProposalRequest):
    try:
        target_db = body.dbName or db_manager.current_config.get('database')
        return dismiss_mapping_proposal(target_db, body.station_op, body.header)
    except Exception as e:
        handle_exception(e)


# El header nunca termina en un espacio justo antes de los dígitos finales: un
# header real de varias palabras que legítimamente termina en número
# (p. ej. "SPARE 1", "HEAT SP 2" — columnas reales de TA_LINE_OPERATION_MAP)
# siempre tiene ese espacio, mientras que un token realmente pegado (sin coma,
# por lo tanto sin ningún separador, espacio incluido) nunca lo tiene.
_GLUED_TOKEN_RE = _re.compile(r'^([A-Za-z_](?:[A-Za-z0-9_\- ]*[A-Za-z0-9_\-])?)(-?\d+(?:\.\d+)?)$')


def _repair_glued_tokens(raw: str) -> tuple[list[str], set[int]]:
    """
    Un token puede venir sin la coma que separa header de valor (dato de origen mal formado).
    Se detecta y se parte antes del pareo posicional normal.
    Returns (parts, repaired_idx) where repaired_idx has the header-position indices
    (in `parts`) that came from a split token.
    """
    original = raw.split(',')
    # A missing comma always drops the total token count from even (well-formed
    # header,value pairs) to odd — so when it's already even there's no comma to
    # repair. Skipping in that case avoids a false positive on a legitimate header
    # that ends in a letter+digit with no space (e.g. "Pos_Robot_X P1", OP 1810),
    # which would otherwise get misread as glued and desync every pair after it.
    if len(original) % 2 == 0:
        return [t.strip() for t in original], set()
    parts: list[str] = []
    repaired_idx: set[int] = set()
    for raw_token in original:
        token = raw_token.strip()
        # Only a header can be glued to its value (missing comma) — a VALUE that
        # ends in "-digits" (e.g. "ESTACION DE HMP 30A-08") must never be tested,
        # or it misreads as itself a glued header+value and splits in two,
        # shifting every pair after it.
        is_header_pos = len(parts) % 2 == 0
        m = _GLUED_TOKEN_RE.match(token) if is_header_pos else None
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

def _parse_data_string(raw: str) -> list[tuple]:
    """
    Python port of the frontend parseDataString().
    Splits a comma-separated DATA string into header/value pairs
    and detects issues: Empty header, Numeric header, Duplicate.
    Tupla (pos, header, value, issue) en vez de dict — evita overhead de hash table por fila (612k+ filas en casos grandes).
    """
    parts, repaired_idx = _repair_glued_tokens(raw)
    rows: list[tuple] = []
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
        rows.append((pos, header, value, issue))
        i += 2
        pos += 1
    # Detect trailing comma (odd token count with empty last element — missed by the loop)
    if len(parts) % 2 == 1 and rows:
        header = parts[-1]
        issue = ('Duplicate' if header in seen_headers else 'Missing value') if header else 'Empty header'
        rows.append((pos, header, '', issue))
    return rows


def _detect_variant_from_rows(data_rows: list[tuple]) -> str:
    """
    Python port of the frontend detectError12Variant().
    Returns one of: trailing_empty_tokens | empty_headers | no_headers |
                    duplicate_columns | no_mapping (fallback)
    NOTE: 'missing_columns' requires mapping comparison — callers handle that separately.
    Fila = (pos, header, value, issue).
    """
    real_indices = [i for i, r in enumerate(data_rows) if r[1].strip()]
    last_real = real_indices[-1] if real_indices else -1

    # Empty headers embebidos tienen prioridad sobre trailing tokens
    has_empty_with_value = any(r[3] == 'Empty header' and r[2].strip() for r in data_rows)
    has_embedded_empty   = any(r[3] == 'Empty header' and i <= last_real for i, r in enumerate(data_rows))
    if has_empty_with_value or has_embedded_empty:
        return 'empty_headers'

    # Solo trailing puro (sin empty headers embebidos)
    if last_real >= 0:
        trailing = data_rows[last_real + 1:]
        if trailing and all(not r[1].strip() and not r[2].strip() for r in trailing):
            return 'trailing_empty_tokens'

    # All headers are empty or numeric → no_headers (data_rows vacío también cae aquí: all() en [] es vacuously true)
    if all(r[3] in ('Empty header', 'Numeric header') for r in data_rows):
        return 'no_headers'

    # Any duplicate header
    if any(r[3] == 'Duplicate' for r in data_rows):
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


def _compress_id_ranges(ids: list[int], *, clause_limit: int | None = None) -> str | None:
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
        if clause_limit is not None and len(clauses) >= clause_limit:
            return None
        start = prev = i
    clauses.append(f"ID = {start}" if start == prev else f"ID BETWEEN {start} AND {prev}")
    return f"({' OR '.join(clauses)})"


_MAX_HYBRID_CLAUSES = 40
# Tope de cláusulas OR aceptables en el filtro "NOT (...)" de la Estrategia 2.
# El cuello de botella real de SQL Server es el número de predicados OR que el
# optimizador tiene que evaluar al compilar el plan (query governor cost/time
# limit), no la cantidad cruda de IDs — por eso se mide sobre el SQL YA
# comprimido, no sobre len(foreign_ids).

_FOREIGN_SCAN_CAP = 500
# Acota la lista exacta de exclusiones cuando se solapan variantes de la misma estación.

_MAX_RESET_ID_CLAUSES = 300
# Tope para el filtro por rangos de ID.
# Un grupo grande con IDs dispersos (IDENTITY global intercalado con otras
# estaciones/variantes) puede no comprimir en absoluto — cientos de miles de
# cláusulas `ID = n OR ID = n OR ...` que SQL Server no puede ni compilar
# (mismo límite de query governor que motivó _MAX_HYBRID_CLAUSES).


def _capped_id_filter(ids: list[int]) -> str | None:
    return _compress_id_ranges(ids, clause_limit=_MAX_RESET_ID_CLAUSES)


def _exact_text_filter(column: str, value: str | None) -> str:
    if value is None:
        return f'{column} IS NULL'
    literal = "N'" + value.replace("'", "''") + "'"
    return (
        f"{column} COLLATE Latin1_General_100_BIN2 = {literal} "
        f"AND DATALENGTH(CONVERT(nvarchar(max), {column})) = DATALENGTH({literal})"
    )


def _build_group_time_or_id_filter(
    own_ids: list[int],
    own_timestamps: list[str | None],
    group_key: tuple,
    station_id: str | None,
    timeline: list[tuple[str, tuple, int]],
) -> str | None:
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
      2. Híbrida tiempo + exclusión — excluye los IDs ajenos con rangos compactos
         o con una lista acotada cuando esos IDs están dispersos.
      3. Rangos de ID — se usan si hay demasiados registros ajenos o si algún
         Timestamp propio es NULL.

    `timeline` contiene los registros con fecha de la misma estación,
    ordenados por timestamp. StationID forma parte del filtro SQL para que
    los registros de otras estaciones no interfieran aunque coincidan las fechas.

    Siempre parentizado — mismo contrato que `_compress_id_ranges`.
    """
    if any(ts is None for ts in own_timestamps):
        return _capped_id_filter(own_ids)

    min_ts = min(own_timestamps)
    max_ts = max(own_timestamps)
    min_id, max_id = own_ids[0], own_ids[-1]
    lo = bisect.bisect_left(timeline, min_ts, key=itemgetter(0))
    hi = bisect.bisect_right(timeline, max_ts, key=itemgetter(0))

    foreign_ids: list[int] = []
    for i in range(lo, hi):
        _, key, record_id = timeline[i]
        if key != group_key and min_id <= record_id <= max_id:
            foreign_ids.append(record_id)
            if len(foreign_ids) > _FOREIGN_SCAN_CAP:
                return _capped_id_filter(own_ids)

    # CONVERT explícito (no comparación implícita string-datetime) evita
    # ambigüedad de locale; la columna queda sin envolver para que el índice
    # (StationOP, PROCESSING_ERROR) INCLUDE(..., Timestamp, ...) siga siendo
    # sargable.
    time_clause = (
        f"{_exact_text_filter('StationID', station_id)} AND ID BETWEEN {min_id} AND {max_id} "
        f"AND Timestamp BETWEEN CONVERT(datetime2(3), '{min_ts}', 121) "
        f"AND CONVERT(datetime2(3), '{max_ts}', 121)"
    )

    if not foreign_ids:
        return f"({time_clause})"

    foreign_ids.sort()
    foreign_filter = _compress_id_ranges(foreign_ids, clause_limit=_MAX_HYBRID_CLAUSES)
    if foreign_filter is not None:
        return f"({time_clause} AND NOT {foreign_filter})"

    exclusions = ', '.join(map(str, foreign_ids))
    return f"({time_clause} AND ID NOT IN ({exclusions}))"


def _accumulate_row(row, groups: dict, split_empty_measurements: bool = False) -> None:
    record_id, raw_data, message, timestamp, *station = row
    station_id = station[0] if station else None
    data_rows = _parse_data_string(raw_data)
    variant = (
        'empty_measurement' if split_empty_measurements and is_empty_measurement_record(station_id, raw_data, message)
        else _detect_variant_from_rows(data_rows)
    )
    empty_pairs = tuple(
        r[0] for r in data_rows if r[3] == 'Empty header'
    )
    duplicate_headers = tuple(dict.fromkeys(
        r[1] for r in data_rows if r[3] == 'Duplicate'
    ))
    signature = tuple(r[1] for r in data_rows)
    key = (variant, (station_id, *signature))
    group = groups.setdefault(key, {
        'variant': variant,
        'ids': [],
        'timestamps': [],
        'message_counts': Counter(),
        'dup_headers': list(duplicate_headers),
        'headers': list(signature),
        'empty_pairs': empty_pairs,
        'station_id': station_id,
    })
    group['ids'].append(record_id)
    group['timestamps'].append(timestamp)
    group['message_counts'][message] += 1


_VARIANT_READ_BATCH_SIZE = 2000


def _fetch_and_group(session, station_op: int, error_code: int, *,
                      id_lo: int = 0, id_hi: int | None = None,
                      chunk_size: int = _VARIANT_READ_BATCH_SIZE, on_progress=None, split_empty_measurements: bool = False,
                      pause: ProcessPause | None = None) -> dict:
    groups: dict[tuple, dict] = {}
    dialect = session.get_bind().dialect
    # SQL Server 2016+ can compress repeated DATA headers before sending them over ODBC.
    compressed = dialect.name == 'mssql' and (dialect.server_version_info or ()) >= (13,)
    hi_clause = "AND b.ID <= :id_hi" if id_hi is not None else ""
    batch_sql = f"""
        SELECT TOP ({chunk_size}) b.ID,
               ISNULL(CONVERT(nvarchar(max), b.DATA), N'') AS DATA,
               ISNULL(CONVERT(nvarchar(max), b.ERROR_MESSAGE), N'') AS ERROR_MESSAGE,
               CAST(b.Timestamp AS varchar(23)) AS Timestamp,
               b.StationID
        FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
        WHERE b.StationOP = :op AND b.PROCESSING_ERROR = :ec AND b.ID > :last_id {hi_clause}
        ORDER BY b.ID ASC
    """
    if compressed:
        batch_sql = f"SELECT COMPRESS(CONVERT(nvarchar(max), ({batch_sql} FOR JSON PATH, INCLUDE_NULL_VALUES)))"
    query = text(f"{batch_sql} OPTION (MAXDOP 4)")
    params = {'op': station_op, 'ec': error_code}
    if id_hi is not None:
        params['id_hi'] = id_hi

    last_id = id_lo
    while True:
        if pause is not None:
            pause.checkpoint()
        result = session.execute(query, {**params, 'last_id': last_id})
        if compressed:
            packed = result.scalar_one()
            payload = gzip.decompress(packed) if packed is not None else b''
            rows = json.loads(payload.decode('utf-16-le') or '[]')
            batch = [(row['ID'], row['DATA'], row['ERROR_MESSAGE'], row['Timestamp'], row['StationID']) for row in rows]
        else:
            batch = result.fetchall()
        if not batch:
            break
        for row in batch:
            _accumulate_row(row, groups, split_empty_measurements)
        last_id = batch[-1][0]
        if on_progress is not None:
            on_progress(len(batch))
        if len(batch) < chunk_size or (id_hi is not None and last_id >= id_hi):
            break

    return groups


def _finalize_groups(groups: dict, on_progress=None) -> list[dict]:
    total_groups = len(groups)
    timelines: dict[str | None, list[tuple[str, tuple, int]]] = {}
    message_groups = Counter(
        (group.get('station_id'), message)
        for group in groups.values()
        for message in group['message_counts']
    )
    if total_groups > 1:
        for key, group in groups.items():
            timeline = timelines.setdefault(group.get('station_id'), [])
            timeline.extend(
                (ts, key, record_id)
                for record_id, ts in zip(group['ids'], group['timestamps'])
                if ts is not None
            )
        for timeline in timelines.values():
            timeline.sort(key=itemgetter(0))

    # Reportar cada N grupos (no cada uno) para no saturar la cola SSE cuando
    # hay miles de variantes distintas.
    report_every = max(1, total_groups // 100)

    result = []
    for idx, (group_key, group) in enumerate(groups.items()):
        ids = sorted(group['ids'])
        empty_pairs = group['empty_pairs']
        dominant_message = group['message_counts'].most_common(1)[0][0]
        label = dominant_message
        if group['variant'] == 'empty_headers' and empty_pairs:
            label = ' · '.join(f'Header vacío en par {pos}' for pos in empty_pairs)
        ts_present = [t for t in group['timestamps'] if t is not None]
        station_id = group.get('station_id')
        filter_sql = (
            build_empty_measurement_filter(group['headers'][0], ids[0], ids[-1])
            if group['variant'] == 'empty_measurement'
            else _build_group_time_or_id_filter(ids, group['timestamps'], group_key, station_id, timelines.get(station_id, []))
        )
        # A shared ERROR_MESSAGE can describe different DATA structures at the same station.
        if (
            filter_sql is None and dominant_message and len(group['message_counts']) == 1
            and message_groups[(station_id, dominant_message)] == 1
        ):
            filter_sql = (
                f"({_exact_text_filter('StationID', station_id)} AND ID BETWEEN {ids[0]} AND {ids[-1]} "
                f"AND {_exact_text_filter('ERROR_MESSAGE', dominant_message)})"
            )
        result.append({
            'variant': group['variant'],
            'message': label,
            'Records': len(ids),
            'dup_headers': group['dup_headers'],
            'pattern_sql': filter_sql,
            'sample_id': ids[0],
            'sample_message': dominant_message,
            'headers': group['headers'],
            'station_id': station_id,
            'date_from': min(ts_present) if ts_present else None,
            'date_to': max(ts_present) if ts_present else None,
        })
        if on_progress is not None and ((idx + 1) % report_every == 0 or idx + 1 == total_groups):
            on_progress(idx + 1, total_groups)
    return sorted(result, key=lambda item: (item['date_from'] or '', item['sample_id']))


def _classify_mapping_status(groups: dict, station_op: int, error_code: int, session) -> None:
    if error_code != 12 or not any(g['variant'] == 'no_mapping' for g in groups.values()):
        return
    rows = session.execute(text("""
        SELECT DISTINCT o.StationID, o.id_GROUP,
               CASE WHEN EXISTS (
                   SELECT 1 FROM dbo.TA_LINE_OPERATION_MAP m WITH (NOLOCK)
                   WHERE m.id_GROUP = o.id_GROUP
               ) THEN 1 ELSE 0 END AS has_mapping
        FROM dbo.TA_LINE_OPERATION o WITH (NOLOCK)
        WHERE o.StationOP = :op
    """), {'op': station_op}).fetchall()
    for group in groups.values():
        if group['variant'] == 'no_mapping':
            station_id = group.get('station_id')
            matching = [row for row in rows if station_id is None or row[0] == station_id]
            flags = {bool(row[2]) for row in matching if row[1] is not None}
            group['variant'] = 'mapping_review'
            if matching and all(row[1] is not None for row in matching) and len(flags) == 1:
                group['variant'] = 'missing_columns' if True in flags else 'no_mapping'


def _classify_error_variants(station_op: int, error_code: int, session) -> list[dict]:
    """
    Classify every active record by its actual header/value pairs.
    A variant is scoped with its exact IDs, preventing empty values (`,,`) from
    being confused with empty headers and preventing fixes from crossing variants.
    """
    try:
        split_empty_measurements = allows_empty_measurement_repair(
            session.get_bind().url.database, station_op, error_code,
        )
        groups = _fetch_and_group(session, station_op, error_code, split_empty_measurements=split_empty_measurements)
        _classify_mapping_status(groups, station_op, error_code, session)
        return _finalize_groups(groups)
    except Exception:
        return []  # non-critical — caller still returns base error info


# ── GET /active-errors/{station_op} ───────────────────────────────────────────

_ACTIVE_ERRORS_TTL = 15

@router.get("/active-errors/{station_op}")
def get_active_errors(station_op: int, session: Session = Depends(get_db_session)):
    _sim_check()
    cache_key = _cache_key("active_errors", station_op)
    cached = _cache_get(cache_key, _ACTIVE_ERRORS_TTL)
    if cached is not None:
        return cached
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
        _cache_set(cache_key, rows)
        return rows
    except Exception as e:
        handle_exception(e)


# ── GET /error-variants/{station_op}/{error_code} ─────────────────────────────

_WIZARD_SQL_SUMMARY = """
    WITH messages AS (
        SELECT PROCESSING_ERROR AS Error_Code, StationID AS station_id,
               ISNULL(ERROR_MESSAGE, '') COLLATE Latin1_General_100_BIN2 AS message,
               COUNT_BIG(*) AS message_records, MIN(ID) AS first_id, MAX(ID) AS last_id,
               MIN([Timestamp]) AS first_date, MAX([Timestamp]) AS last_date
        FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
        WHERE StationOP = :op AND PROCESSING_ERROR > 0
        GROUP BY PROCESSING_ERROR, StationID,
                 ISNULL(ERROR_MESSAGE, '') COLLATE Latin1_General_100_BIN2
    ), ranked AS (
        SELECT *,
               SUM(message_records) OVER (PARTITION BY Error_Code) AS Records,
               MIN(first_id) OVER (PARTITION BY Error_Code) AS Oldest_ID,
               MAX(last_id) OVER (PARTITION BY Error_Code) AS Latest_ID,
               MIN(first_date) OVER (PARTITION BY Error_Code) AS Date_From,
               MAX(last_date) OVER (PARTITION BY Error_Code) AS Date_To,
               COUNT_BIG(*) OVER (PARTITION BY Error_Code) AS message_groups,
               ROW_NUMBER() OVER (PARTITION BY Error_Code ORDER BY message_records DESC, first_id) AS message_rank
        FROM messages
    )
    SELECT Error_Code, Records, Oldest_ID, Latest_ID,
           CAST(Date_From AS varchar(23)) AS Date_From, CAST(Date_To AS varchar(23)) AS Date_To,
           station_id, message, message_records, message_groups
    FROM ranked
    WHERE message_rank <= 5
    ORDER BY Date_From, Error_Code, message_rank
    OPTION (MAXDOP 2)
"""


def _check_wizard_database(engine, target_db: str) -> None:
    if (not engine or not engine.url.database or engine.url.database.casefold() != target_db.casefold()):
        raise HTTPException(status.HTTP_409_CONFLICT, f'Selecciona {target_db} para analizar sus errores.')


@router.get("/wizard-analysis/{station_op}/summary")
def get_wizard_error_summary(
    station_op: int, dbName: str = Query(..., min_length=1, max_length=128),
    session: Session = Depends(get_db_session),
):
    _sim_check()
    _check_wizard_database(session.get_bind(), dbName)
    try:
        rows = session.execute(text(_WIZARD_SQL_SUMMARY), {'op': station_op}).mappings()
        groups = {}
        for row in rows:
            code = row['Error_Code']
            if code not in groups:
                groups[code] = {
                    key: row[key] for key in
                    ('Error_Code', 'Records', 'Oldest_ID', 'Latest_ID', 'Date_From', 'Date_To', 'message_groups')
                }
                groups[code]['sample_message'] = row['message']
                groups[code]['messages'] = []
            groups[code]['messages'].append({
                'station_id': row['station_id'], 'message': row['message'], 'records': row['message_records'],
            })
        return list(groups.values())
    except Exception as error:
        handle_exception(error)


@router.get("/error-variants/{station_op}/{error_code}")
def get_error_variants(station_op: int, error_code: int, session: Session = Depends(get_db_session)):
    _sim_check()
    return _classify_error_variants(station_op, error_code, session)


# ── GET /error-variants-stream/{station_op}/{error_code} ─────────────────────

_STREAM_CHUNK_SIZE = 20000
_PARALLEL_THRESHOLD = 50000


def _build_conn_str(engine=None) -> str:
    url = (engine if engine is not None else db_manager.engine).url
    drv_raw = url.query.get("driver") or "ODBC Driver 17 for SQL Server"
    drv = (drv_raw[0] if isinstance(drv_raw, (list, tuple)) else drv_raw).replace("+", " ")
    srv = f"{url.host},{url.port}" if url.port else url.host
    return (
        f"DRIVER={{{drv}}};"
        f"SERVER={srv};"
        f"DATABASE={url.database};"
        f"UID={url.username};"
        f"PWD={url.password or ''};"
    )


def _merge_groups(target: dict, source: dict) -> None:
    for key, g in source.items():
        existing = target.get(key)
        if existing is None:
            target[key] = g
        else:
            existing['ids'].extend(g['ids'])
            existing['timestamps'].extend(g['timestamps'])
            existing['message_counts'].update(g['message_counts'])


def _variant_cache_path(station_op: int, error_code: int) -> str:
    return str(DATA_DIR / f"variant_cache_{station_op}_{error_code}.json")


def _load_variant_cache(station_op: int, error_code: int) -> dict | None:
    path = _variant_cache_path(station_op, error_code)
    if not os.path.exists(path):
        return None
    try:
        with open(path, "r") as cf:
            return json.load(cf)
    except Exception:
        return None


def _save_variant_cache(station_op: int, error_code: int, max_id: int,
                         count_at_max_id: int, groups: dict) -> None:
    serialized = [
        {
            'variant': variant,
            'signature': list(signature),
            'ids': g['ids'],
            'timestamps': g['timestamps'],
            'message_counts': dict(g['message_counts']),
            'dup_headers': g['dup_headers'],
            'headers': g['headers'],
            'empty_pairs': list(g['empty_pairs']),
        }
        for (variant, signature), g in groups.items()
    ]
    payload = {
        'max_id_classified': max_id,
        'count_at_max_id': count_at_max_id,
        'groups': serialized,
    }
    path = _variant_cache_path(station_op, error_code)
    tmp_path = path + '.tmp'
    with open(tmp_path, 'w') as cf:
        json.dump(payload, cf)
    os.replace(tmp_path, path)


def _deserialize_groups(cached: dict) -> dict:
    groups: dict[tuple, dict] = {}
    for g in cached.get('groups', []):
        variant = g['variant']
        signature = tuple(g['signature'])
        groups[(variant, signature)] = {
            'variant': variant,
            'ids': list(g['ids']),
            'timestamps': list(g['timestamps']),
            'message_counts': Counter(g['message_counts']),
            'dup_headers': list(g['dup_headers']),
            'headers': list(g['headers']),
            'empty_pairs': tuple(g['empty_pairs']),
        }
    return groups


def _fetch_and_group_incremental(session, station_op: int, error_code: int,
                                   total: int, min_id, max_id,
                                   n_workers: int, on_progress, on_before_save=None, on_merge_start=None,
                                   split_empty_measurements: bool = False, pause: ProcessPause | None = None) -> dict:
    """Clasifica el contenido actual: contar IDs no detecta cambios en DATA."""
    if max_id is None:
        return {}
    if total > _PARALLEL_THRESHOLD and n_workers > 1 and min_id is not None:
        return _fetch_and_group_parallel(station_op, error_code, min_id, max_id,
                                         n_workers, on_progress, on_merge_start=on_merge_start,
                                         engine=session.get_bind(), split_empty_measurements=split_empty_measurements,
                                         pause=pause)
    return _fetch_and_group(session, station_op, error_code,
                            id_hi=max_id, on_progress=on_progress,
                            split_empty_measurements=split_empty_measurements, pause=pause)


def _fetch_and_group_parallel(station_op: int, error_code: int, min_id: int, max_id: int,
                               n_workers: int, on_progress, on_merge_start=None, engine=None,
                               split_empty_measurements: bool = False, pause: ProcessPause | None = None) -> dict:
    from ....core.variant_parse_worker import fetch_and_group_range

    conn_str = _build_conn_str(engine)
    span = max_id - min_id + 1
    step = max(1, -(-span // n_workers))  # ceil division
    ranges = []
    lo = min_id
    while lo <= max_id:
        hi = min(lo + step - 1, max_id)
        ranges.append((lo, hi))
        lo = hi + 1

    groups: dict = {}
    manager = Manager()
    try:
        progress_queue = manager.Queue()
        gate = pause.worker_gate(manager.Event()) if pause is not None else nullcontext()
        with gate as worker_gate, ProcessPoolExecutor(max_workers=len(ranges)) as executor:
            futures = [
                executor.submit(fetch_and_group_range, conn_str, station_op, error_code,
                                 lo, hi, _STREAM_CHUNK_SIZE, progress_queue, split_empty_measurements, worker_gate)
                for lo, hi in ranges
            ]
            while True:
                drained = False
                while True:
                    try:
                        batch_len = progress_queue.get_nowait()
                    except _queue_mod.Empty:
                        break
                    on_progress(batch_len)
                    drained = True
                if all(f.done() for f in futures):
                    break
                if not drained:
                    _time.sleep(0.05)
            if on_merge_start is not None:
                on_merge_start()
            for f in futures:
                if pause is not None:
                    pause.checkpoint()
                _merge_groups(groups, f.result())
    finally:
        manager.shutdown()

    return groups


def _classify_variant_records(session, station_op: int, error_code: int, target_db: str,
                              publish, pause: ProcessPause | None = None) -> tuple[list[dict], int, int]:
    bounds = session.execute(text("""
        SELECT COUNT_BIG(*), MIN(b.ID), MAX(b.ID)
        FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
        WHERE b.StationOP = :op AND b.PROCESSING_ERROR = :ec
    """), {'op': station_op, 'ec': error_code}).fetchone()
    total, min_id, max_id = (bounds[0] or 0), bounds[1], bounds[2]
    processed = 0
    publish({'progress': 0, 'processed': 0, 'total': total, 'phase': 'fetch'})

    def on_progress(batch_len):
        nonlocal processed
        processed += batch_len
        pct = min(100, round(processed / total * 100, 1)) if total else 100
        publish({'progress': pct, 'processed': processed, 'total': total, 'phase': 'fetch'})

    groups = _fetch_and_group_incremental(
        session, station_op, error_code, total, min_id, max_id, min(4, os.cpu_count() or 1), on_progress,
        on_merge_start=lambda: publish({'progress': 100, 'processed': processed, 'total': total, 'phase': 'merge'}),
        split_empty_measurements=allows_empty_measurement_repair(target_db, station_op, error_code),
        pause=pause,
    )
    if pause is not None:
        pause.checkpoint()
    total_groups = len(groups)
    publish({'progress': 0, 'processed': 0, 'total': total_groups, 'phase': 'mapping'})
    _classify_mapping_status(groups, station_op, error_code, session)
    if pause is not None:
        pause.checkpoint()
    publish({'progress': 0, 'processed': 0, 'total': total_groups, 'phase': 'finalize'})

    def on_finalize(done_groups, group_count):
        publish({
            'progress': round(done_groups / group_count * 100, 1),
            'processed': done_groups, 'total': group_count, 'phase': 'finalize',
        })
        if pause is not None:
            pause.checkpoint()

    return _finalize_groups(groups, on_progress=on_finalize), processed, total


@dataclass
class _WizardAnalysisRun:
    state: str = 'queued'
    codes: list[int] | None = None
    results: dict[int, list[dict]] = field(default_factory=dict)
    error_code: int | None = None
    event: dict = field(default_factory=dict)
    error: str | None = None
    finished_at: float | None = None
    pause: ProcessPause = field(default_factory=ProcessPause)

    def snapshot(self) -> dict:
        status = {
            'state': self.state, 'error_code': self.error_code,
            'completed_codes': len(self.results), 'total_codes': len(self.codes or ()),
            'progress': self.event, 'error': self.error,
        }
        if self.state == 'done':
            status['results'] = self.results.copy()
        return status


_WIZARD_ANALYSIS_RUNS: dict[tuple, _WizardAnalysisRun] = {}
_WIZARD_ANALYSIS_LOCK = Lock()
_WIZARD_ANALYSIS_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix='wizard-analysis')
_WIZARD_ANALYSIS_TTL = 3600


def _wizard_run_key(engine, db_name: str, station_op: int, run_id: str) -> tuple:
    return engine.url.host, engine.url.port, db_name.casefold(), station_op, run_id


def _prune_wizard_runs() -> None:
    cutoff = _time.monotonic() - _WIZARD_ANALYSIS_TTL
    for key, run in list(_WIZARD_ANALYSIS_RUNS.items()):
        if run.finished_at is not None and run.finished_at < cutoff:
            del _WIZARD_ANALYSIS_RUNS[key]


def _execute_wizard_analysis(run: _WizardAnalysisRun, session_factory, station_op: int, db_name: str) -> None:
    def publish(event):
        with _WIZARD_ANALYSIS_LOCK:
            run.event = event

    with _WIZARD_ANALYSIS_LOCK:
        run.state = 'running'
    try:
        with session_factory() as session:
            run.pause.checkpoint()
            if run.codes is None:
                codes = session.execute(text("""
                    SELECT PROCESSING_ERROR
                    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                    WHERE StationOP = :op AND PROCESSING_ERROR > 0
                    GROUP BY PROCESSING_ERROR
                    ORDER BY PROCESSING_ERROR
                """), {'op': station_op}).scalars().all()
                with _WIZARD_ANALYSIS_LOCK:
                    run.codes = codes
            for code in run.codes:
                if code in run.results:
                    continue
                run.pause.checkpoint()
                with _WIZARD_ANALYSIS_LOCK:
                    run.error_code = code
                    run.event = {}
                variants, _, _ = _classify_variant_records(session, station_op, code, db_name, publish, run.pause)
                with _WIZARD_ANALYSIS_LOCK:
                    run.results[code] = variants
        with _WIZARD_ANALYSIS_LOCK:
            run.state = 'done'
            run.error_code = None
            run.finished_at = _time.monotonic()
    except Exception as error:
        with _WIZARD_ANALYSIS_LOCK:
            run.error = str(error)
            run.state = 'error'
            run.finished_at = _time.monotonic()


@router.post("/wizard-analysis/{station_op}/runs/{run_id}", dependencies=[Depends(require_admin)])
def start_wizard_analysis(
    station_op: int, run_id: str, dbName: str = Query(..., min_length=1, max_length=128),
    resume: bool = False,
):
    _sim_check()
    session_factory = db_manager.SessionLocal
    engine = session_factory.kw['bind'] if session_factory is not None else None
    _check_wizard_database(engine, dbName)
    key = _wizard_run_key(engine, dbName, station_op, run_id)
    with _WIZARD_ANALYSIS_LOCK:
        _prune_wizard_runs()
        run = _WIZARD_ANALYSIS_RUNS.get(key)
        if run is None or (resume and run.state == 'error'):
            if run is None:
                run = _WizardAnalysisRun()
                _WIZARD_ANALYSIS_RUNS[key] = run
            run.state = 'queued'
            run.error = None
            run.finished_at = None
            run.pause.set_paused(False)
            _WIZARD_ANALYSIS_EXECUTOR.submit(_execute_wizard_analysis, run, session_factory, station_op, dbName)
        elif resume and run.finished_at is None:
            run.pause.set_paused(False)
        return run.snapshot()


@router.get("/wizard-analysis/{station_op}/runs/{run_id}")
def get_wizard_analysis(
    station_op: int, run_id: str, dbName: str = Query(..., min_length=1, max_length=128),
):
    _sim_check()
    engine = db_manager.engine
    _check_wizard_database(engine, dbName)
    with _WIZARD_ANALYSIS_LOCK:
        _prune_wizard_runs()
        run = _WIZARD_ANALYSIS_RUNS.get(_wizard_run_key(engine, dbName, station_op, run_id))
        if run is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, 'El análisis ya no está disponible. Reanúdalo para iniciar uno nuevo.')
        return run.snapshot()


_VARIANT_STREAMS: dict = {}


class AuditProcessPauseRequest(BaseModel):
    run_id: str
    paused: bool


@router.post("/process-pause", dependencies=[Depends(require_admin)])
async def set_audit_process_paused(req: AuditProcessPauseRequest):
    with _STRUCTURE_TIMELINE_LOCK:
        run = next((value for key, value in _STRUCTURE_TIMELINE_RUNS.items() if key[-1] == req.run_id), None)
    if run is None:
        run = next((value for key, value in _VARIANT_STREAMS.items() if key[-1] == req.run_id), None)
    if run is None:
        with _WIZARD_ANALYSIS_LOCK:
            wizard = next((value for key, value in _WIZARD_ANALYSIS_RUNS.items() if key[-1] == req.run_id), None)
            if wizard is None or wizard.finished_at is not None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, 'Proceso activo no encontrado.')
            wizard.pause.set_paused(req.paused)
        return {'ok': True}
    if run is None or run['finished_at'] is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Proceso activo no encontrado.')
    run['pause'].set_paused(req.paused)
    return {'ok': True}


@router.get("/error-variants-stream/{station_op}/{error_code}")
async def get_error_variants_stream(station_op: int, error_code: int, run_id: Optional[str] = Query(None),
                                    dbName: Optional[str] = None):
    _sim_check()
    now = _time.monotonic()
    for old_key, old_run in list(_VARIANT_STREAMS.items()):
        if old_run["finished_at"] is not None and now - old_run["finished_at"] > 60:
            del _VARIANT_STREAMS[old_key]
    active_db = db_manager.current_config.get("database") or ""
    target_db = dbName or active_db
    key = (target_db.casefold(), station_op, error_code, run_id if run_id else object())
    existing = _VARIANT_STREAMS.get(key)
    if existing is not None and not (existing['finished_at'] is not None and existing['event'].get('retryable')):
        async def _follow():
            version = -1
            ticks = 0
            while True:
                if existing["version"] != version:
                    version = existing["version"]
                    event = existing["event"]
                    if event is not None:
                        yield f"data: {json.dumps(event)}\n\n"
                        if event.get("done"):
                            return
                else:
                    ticks += 1
                    if ticks % 4 == 0:
                        yield ': keepalive\n\n'
                await asyncio.sleep(1)

        return StreamingResponse(_follow(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    if target_db.casefold() != active_db.casefold():
        raise HTTPException(status.HTTP_409_CONFLICT, f'Selecciona {target_db} para reintentar la clasificación.')
    session_factory = db_manager.SessionLocal
    pause = ProcessPause()
    run = {"event": None, "version": 0, "finished_at": None, "pause": pause}
    _VARIANT_STREAMS[key] = run
    loop = asyncio.get_event_loop()
    q: asyncio.Queue = asyncio.Queue()

    def _put(event):
        run["event"] = event
        run["version"] += 1
        if event.get("done"):
            run["finished_at"] = _time.monotonic()
        loop.call_soon_threadsafe(q.put_nowait, event)

    def _execute():
        session = None
        try:
            pause.checkpoint()
            session = session_factory() if dbName and session_factory else db_manager.get_session()
            result, processed, total = _classify_variant_records(
                session, station_op, error_code, target_db, _put, pause,
            )
            _put({'progress': 100, 'processed': processed, 'total': total, 'done': True, 'result': result})
        except Exception as e:
            if session is not None:
                with suppress(Exception):
                    session.close()
                session = None
            _put({'done': True, 'result': [], 'error': str(e), 'retryable': is_process_connection_error(e)})
        finally:
            if session is not None:
                session.close()
            loop.call_soon_threadsafe(q.put_nowait, None)

    task = loop.run_in_executor(None, _execute)

    async def _stream():
        while True:
            try:
                event = await asyncio.wait_for(q.get(), timeout=4.0)
                if event is None:
                    break
                yield f"data: {json.dumps(event)}\n\n"
            except asyncio.TimeoutError:
                yield ': keepalive\n\n'
        await task

    return StreamingResponse(_stream(), media_type="text/event-stream",
                              headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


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

@router.post("/validate-empty-tokens", dependencies=[Depends(require_admin)])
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
    db_name: str | None = Field(default=None, pattern=r"^[^;\x00]*$")

@router.post("/validate-fix", dependencies=[Depends(require_admin)])
def validate_fix(req: ValidateFixRequest):
    _sim_check()
    try:
        filter_clause = f"AND {req.data_filter_sql}" if req.data_filter_sql else ""
        projection = f", SUM(CASE WHEN {req.pattern_sql} THEN 1 ELSE 0 END) AS matching_pattern" if req.pattern_sql else ""
        with closing(_get_pyodbc_conn(db_name=req.db_name, query_timeout=45)) as conn:
            cur = conn.cursor()
            cur.execute(f"""
                SELECT COUNT(*) AS total{projection}
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                WHERE StationOP = ? AND PROCESSING_ERROR = ?
                  {filter_clause}
                OPTION (MAXDOP 4)
            """, req.station_op, req.error_code)
            row = cur.fetchone()
        total = row[0] if row else 0
        matched = (row[1] if row else 0) if req.pattern_sql else None
        return {
            "total": total,
            "matching_pattern": matched,
            "all_match": total > 0 and (not req.pattern_sql or total == matched),
        }
    except Exception as e:
        handle_exception(e)


# ── POST /analyze-mapping ──────────────────────────────────────────────────────

class AnalyzeMappingRequest(BaseModel):
    record_id: int
    db_name: str | None = None

@router.post("/analyze-mapping", dependencies=[Depends(require_admin)])
def analyze_mapping(req: AnalyzeMappingRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn(autocommit=True, db_name=req.db_name, query_timeout=20)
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

        # A missing mapping can leave the procedure without a group. Resolve it from the sample station.
        if group_id is None:
            with closing(_get_pyodbc_conn(db_name=req.db_name, query_timeout=10)) as conn:
                matches = conn.cursor().execute("""
                    SELECT DISTINCT b.StationOP, o.id_GROUP
                    FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
                    LEFT JOIN dbo.TA_LINE_OPERATION o WITH (NOLOCK)
                      ON o.StationOP = b.StationOP
                     AND (o.StationID = b.StationID OR b.StationID IS NULL)
                    WHERE b.ID = ?
                """, req.record_id).fetchall()
            if matches:
                station_op = matches[0][0]
            if len(matches) == 1:
                group_id = matches[0][1]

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
def get_data_raw(record_id: int, db_name: str | None = None, include_scope: bool = False):
    _sim_check()
    try:
        conn = _get_pyodbc_conn(db_name=db_name)
        cur = conn.cursor()
        if include_scope:
            cur.execute("SELECT TOP 1 DATA, StationID, StationOP FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?", record_id)
        else:
            cur.execute("SELECT TOP 1 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?", record_id)
        row = cur.fetchone()
        conn.close()
        result = {"data": str(row[0]) if row and row[0] else "", "found": row is not None}
        if include_scope and row:
            result["scope"] = {"station_id": row[1], "station_op": row[2]}
        return result
    except Exception as e:
        handle_exception(e)


# ── GET /buffer-record/{record_id} (full row — "Look ID" FAB action) ──────────

@router.get("/buffer-record/{record_id}")
def get_buffer_record_full(record_id: int):
    """Full TA_BUFFER_TABLE row by ID — every column, DATA included as raw string.
    Backs the FAB's "Look ID" quick action: paste an ID, get the whole record."""
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute(
            "SELECT TOP 1 * FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?",
            record_id,
        )
        rows = _rows_to_dicts(cur)
        conn.close()
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No record found in TA_BUFFER_TABLE with ID {record_id}.",
            )
        row = rows[0]
        if row.get("Timestamp") is not None:
            row["Timestamp"] = str(row["Timestamp"])
        if row.get("DATA") is not None:
            row["DATA"] = str(row["DATA"])
        return row
    except HTTPException:
        raise
    except Exception as e:
        handle_exception(e)


# ── POST /error-samples (data_filter_sql puede ser muy largo — no cabe en query string) ──

class ErrorSamplesRequest(BaseModel):
    station_op: int
    error_code: int
    data_filter_sql: str | None = None
    db_name: str | None = None

@router.post("/error-samples", dependencies=[Depends(require_admin)])
def get_error_samples(req: ErrorSamplesRequest):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        extra = f"AND ({req.data_filter_sql})" if req.data_filter_sql else ""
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
        """, req.station_op, req.error_code)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        handle_exception(e)


@router.post("/error-samples-data", dependencies=[Depends(require_admin)])
def get_error_samples_data(req: ErrorSamplesRequest):
    _sim_check()
    try:
        extra = f"AND ({req.data_filter_sql})" if req.data_filter_sql else ""
        with closing(_get_pyodbc_conn(db_name=req.db_name, query_timeout=45)) as conn:
            cur = conn.cursor()
            cur.execute(f"""
                SELECT TOP 5
                    ID,
                    ISNULL(CAST(DATA AS NVARCHAR(MAX)), '') AS data,
                    StationID AS station_id, StationOP AS station_op
                FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
                WHERE StationOP = ? AND PROCESSING_ERROR = ?
                  {extra}
                ORDER BY ID ASC
                OPTION (MAXDOP 4)
            """, req.station_op, req.error_code)
            return _rows_to_dicts(cur)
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
        with closing(_get_pyodbc_conn(autocommit=False)) as conn:
            cur = conn.cursor()
            cur.execute("SET LOCK_TIMEOUT 30000; SET DEADLOCK_PRIORITY LOW;")
            cur.execute(sql)
            affected = cur.rowcount
            conn.commit()
        return {"success": True, "rows_affected": affected}
    except OdbcIntegrityError as e:
        message = str(e)
        if 'CHK_TA_LINE_OPERATION_MAP_AssemblyName' in message:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                'Assembly solo admite componentes definidos como Main Serial. Usa TYPE para un componente con serial secundario.') from e
        if 'CHK_TA_LINE_OPERATION_MAP_TYPE' in message:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                'TYPE solo admite componentes definidos con serial secundario. Usa Assembly para un componente Main Serial.') from e
        handle_exception(e)
    except Exception as e:
        handle_exception(e)


# ── GET /mapping/{group_id} ────────────────────────────────────────────────────

@router.get("/mapping/{group_id}")
def get_mapping_for_group(group_id: int, target_db: str = Query(...)):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute(f"""
            SELECT
                ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION,
                FTC, TYPE, FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder,
                Report, AssemblyName, Numeric, Multiplier, UOMCode, Y_Axis, X_Axis
            FROM [{target_db}].[dbo].[TA_LINE_OPERATION_MAP] WITH (NOLOCK)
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

@router.get("/parse-job-progress", response_model=ParseJobProgressResponse)
def get_parse_job_progress(
    response: Response,
    db_name: str = Query(..., min_length=1, max_length=128),
    use_case: ParseJobUseCase = Depends(get_parse_job_usecase),
):
    _sim_check()
    try:
        response.headers["Cache-Control"] = "no-store"
        return use_case.get_progress(db_name)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except Exception as exc:
        handle_exception(exc)


@router.get("/job-history", response_model=list[ParseJobHistoryResponse])
def get_job_history(
    response: Response,
    top: int = Query(200, ge=1, le=1000),
    db_name: str = Query("NexTrace_CD6", max_length=128),
    use_case: ParseJobUseCase = Depends(get_parse_job_usecase),
):
    _sim_check()
    try:
        response.headers["Cache-Control"] = "no-store"
        return use_case.get_history(db_name, top)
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


# ── POST /create-index-maintenance-job ────────────────────────────────────────

class CreateIndexMaintenanceJobRequest(BaseModel):
    tabla: str
    indice: str
    hour: int
    minute: int
    enabled: bool = True

@router.post("/create-index-maintenance-job", dependencies=[Depends(require_admin)])
def create_index_maintenance_job(req: CreateIndexMaintenanceJobRequest):
    _sim_check()
    if not (0 <= req.hour <= 23 and 0 <= req.minute <= 59):
        raise HTTPException(status_code=400, detail="Hora inválida.")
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

        db_name = db_manager.current_config.get("database") or ""
        job_prefix = db_name.replace('_', ' ')
        job_name = f"{job_prefix} - Index Maintenance - {req.tabla}.{req.indice}"
        schedule_name = f"{job_name} - Schedule"
        start_time_int = req.hour * 10000 + req.minute * 100
        enabled_int = 1 if req.enabled else 0

        # Index verified above — safe to build DDL text embedded in the job step
        tabla_esc = req.tabla.replace(']', ']]')
        indice_esc = req.indice.replace(']', ']]')
        step_cmd = (
            "SET NOCOUNT ON;\n"
            "DECLARE @frag FLOAT, @obj INT, @idx INT, @sql NVARCHAR(500);\n"
            f"SELECT @obj = OBJECT_ID(N'[dbo].[{tabla_esc}]');\n"
            f"SELECT @idx = index_id FROM sys.indexes WHERE object_id = @obj AND name = N'{indice_esc}';\n"
            "IF @obj IS NOT NULL AND @idx IS NOT NULL\n"
            "BEGIN\n"
            "    SELECT @frag = avg_fragmentation_in_percent\n"
            "    FROM sys.dm_db_index_physical_stats(DB_ID(), @obj, @idx, NULL, 'LIMITED');\n"
            "    IF @frag >= 50\n"
            f"        SET @sql = N'ALTER INDEX [{indice_esc}] ON [dbo].[{tabla_esc}] REBUILD WITH (FILLFACTOR=90)';\n"
            "    ELSE IF @frag >= 30\n"
            f"        SET @sql = N'ALTER INDEX [{indice_esc}] ON [dbo].[{tabla_esc}] REORGANIZE';\n"
            "    IF @sql IS NOT NULL\n"
            "        EXEC sp_executesql @sql;\n"
            "END\n"
        )

        cur.execute(f"""
BEGIN TRANSACTION
DECLARE @ReturnCode INT = 0
DECLARE @jobId BINARY(16)

IF NOT EXISTS (SELECT name FROM msdb.dbo.syscategories
               WHERE name=N'Data Collector' AND category_class=1)
BEGIN
    EXEC @ReturnCode = msdb.dbo.sp_add_category
         @class=N'JOB', @type=N'LOCAL', @name=N'Data Collector'
    IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback
END

EXEC @ReturnCode = msdb.dbo.sp_add_job
     @job_name=?, @enabled=?,
     @category_name=N'Data Collector', @job_id=@jobId OUTPUT
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobstep
     @job_id=@jobId, @step_name=?, @step_id=1,
     @on_success_action=1, @on_fail_action=2,
     @subsystem=N'TSQL', @command=?, @database_name=N'{db_name}'
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobschedule
     @job_id=@jobId, @name=?, @enabled=1,
     @freq_type=4, @freq_interval=1,
     @freq_subday_type=1, @freq_subday_interval=0,
     @active_start_time=?
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

EXEC @ReturnCode = msdb.dbo.sp_add_jobserver
     @job_id=@jobId, @server_name=N'(local)'
IF (@@ERROR <> 0 OR @ReturnCode <> 0) GOTO QuitWithRollback

COMMIT TRANSACTION
RETURN

QuitWithRollback:
    IF (@@TRANCOUNT > 0) ROLLBACK TRANSACTION
    RAISERROR('create_index_maintenance_job failed: @ReturnCode=%d', 16, 1, @ReturnCode)
        """, (
            job_name, enabled_int,
            f"{job_name} - Step 1",
            step_cmd,
            schedule_name,
            start_time_int,
        ))
        conn.close()
        return {"success": True, "job_name": job_name}
    except HTTPException:
        raise
    except Exception as e:
        handle_exception(e)


# ── GET /index-fragmentation ──────────────────────────────────────────────────

@router.get("/index-fragmentation")
def get_index_fragmentation(response: Response, db_name: str | None = Query(None, min_length=1, max_length=128)):
    _sim_check()
    try:
        response.headers["Cache-Control"] = "no-store"
        return db_manager.get_index_fragmentation(db_name)
    except ValueError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except Exception as e:
        handle_exception(e)


# ── GET /index-health/alerts ──────────────────────────────────────────────────

@router.get("/index-health/alerts")
def get_index_health_alerts():
    """Última corrida del loop periódico de salud de índices (solo lectura, sin admin)."""
    from ....usecases.index_health_usecases import read_index_health_cache
    db_name = db_manager.current_config.get("database") or ""
    return read_index_health_cache(db_name)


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

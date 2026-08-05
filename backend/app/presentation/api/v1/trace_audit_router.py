from fastapi import APIRouter, HTTPException, status, Depends
from pydantic import BaseModel
from typing import Optional, List
import re as _re

from ....data.database import db_manager, get_db_session
from ....data.repositories.sql_repositories import TraceRepositoryImpl
from ....usecases.hierarchy_usecases import TraceAuditUseCase
from ....presentation.schemas.hierarchy_schemas import TraceBufferRecord
from sqlalchemy.orm import Session

router = APIRouter()

# Dependency factory for TraceAuditUseCase
def get_trace_audit_usecase(session: Session = Depends(get_db_session)) -> TraceAuditUseCase:
    repo = TraceRepositoryImpl(session)
    return TraceAuditUseCase(repo)


# ── GET /buffer-records ────────────────────────────────────────────────────────

@router.get("/buffer-records", response_model=List[TraceBufferRecord])
def get_buffer_records(use_case: TraceAuditUseCase = Depends(get_trace_audit_usecase)):
    """Get all records from trace buffer with error information"""
    try:
        records = use_case.get_buffer_records()
        return [TraceBufferRecord(**record) for record in records]
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


def _get_pyodbc_conn(autocommit: bool = True):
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
    import pyodbc
    return pyodbc.connect(cs, autocommit=autocommit)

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
        cur.execute("SELECT COUNT(*) FROM dbo.TA_TRACEABILITY WITH (NOLOCK)")
        row = cur.fetchone()
        conn.close()
        return {"count": row[0] if row else 0}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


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
        raise HTTPException(status_code=400, detail=str(e))


# ── GET /by-station ────────────────────────────────────────────────────────────

@router.get("/by-station")
def get_buffer_by_station():
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                ISNULL(CAST(StationOP AS varchar(50)), 'NULL') AS StationOP,
                ISNULL(StationID, 'NULL')                      AS StationID,
                COUNT(*)                                        AS With_Error,
                CAST(MIN(Timestamp) AS varchar(23))             AS Oldest,
                CAST(MAX(Timestamp) AS varchar(23))             AS Most_Recent
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE PROCESSING_ERROR > 0
            GROUP BY StationOP, StationID
            ORDER BY With_Error DESC
            OPTION (MAXDOP 4)
        """)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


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
        raise HTTPException(status_code=400, detail=str(e))


# ── GET /active-errors/{station_op} ───────────────────────────────────────────

@router.get("/active-errors/{station_op}")
def get_active_errors(station_op: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT
                PROCESSING_ERROR                        AS Error_Code,
                COUNT(*)                                AS Records,
                MIN(ID)                                 AS Oldest_ID,
                CAST(MIN(Timestamp) AS varchar(23))     AS Date_From,
                CAST(MAX(Timestamp) AS varchar(23))     AS Date_To
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR > 0
            GROUP BY PROCESSING_ERROR
            ORDER BY Records DESC
            OPTION (MAXDOP 4)
        """, station_op)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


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

        return {
            "diff": diff,
            "message": message,
            "station_op": station_op,
            "operation_id": operation_id,
            "group_id": group_id,
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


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
        raise HTTPException(status_code=400, detail=str(e))


# ── GET /error-samples/{station_op}/{error_code} ───────────────────────────────

@router.get("/error-samples/{station_op}/{error_code}")
def get_error_samples(station_op: int, error_code: int):
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP 20
                ID, Serial,
                PROCESSING_ERROR AS Error_Code,
                LEFT(ERROR_MESSAGE, 300) AS Error,
                CAST(Timestamp AS varchar(23)) AS Timestamp
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ?
            OPTION (MAXDOP 4)
        """, station_op, error_code)
        rows = _rows_to_dicts(cur)
        conn.close()
        return rows
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


# ── POST /run-sql ──────────────────────────────────────────────────────────────

class RunSqlRequest(BaseModel):
    sql: str

_ALLOWED_SQL_RE = _re.compile(r'^\s*(INSERT|UPDATE)\s+', _re.IGNORECASE)

@router.post("/run-sql")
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
        cur.execute(sql)
        affected = cur.rowcount
        conn.commit()
        conn.close()
        return {"success": True, "rows_affected": affected}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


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
        raise HTTPException(status_code=400, detail=str(e))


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
        raise HTTPException(status_code=400, detail=str(e))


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
        raise HTTPException(status_code=400, detail=str(e))

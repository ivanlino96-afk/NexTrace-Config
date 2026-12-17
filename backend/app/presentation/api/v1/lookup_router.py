from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel
from typing import Optional, List, Any

from ....data.database import db_manager
from .endpoints import handle_exception

router = APIRouter()


# ── helpers ───────────────────────────────────────────────────────────────────

def _sim_check():
    if db_manager.is_simulation:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sin conexión a SQL Server. Configure la base de datos primero.",
        )


def _get_pyodbc_conn(db_name: Optional[str] = None, autocommit: bool = True):
    engine = db_manager.engine
    url = engine.url
    drv_raw = url.query.get("driver") or "ODBC Driver 17 for SQL Server"
    drv = (drv_raw[0] if isinstance(drv_raw, (list, tuple)) else drv_raw).replace("+", " ")
    srv = f"{url.host},{url.port}" if url.port else url.host
    target_db = db_name if db_name else url.database
    cs = (
        f"DRIVER={{{drv}}};"
        f"SERVER={srv};"
        f"DATABASE={target_db};"
        f"UID={url.username};"
        f"PWD={url.password or ''};"
    )
    import pyodbc
    conn = pyodbc.connect(cs, autocommit=autocommit, timeout=30)
    # Bound lock waits (not overall query duration) so a query blocked on another
    # session's lock fails fast instead of hanging the request forever.
    cur = conn.cursor()
    cur.execute("SET LOCK_TIMEOUT 30000")
    conn.commit()
    cur.close()
    return conn


def _rows_to_dicts(cursor) -> list[dict]:
    if not cursor.description:
        return []
    cols = [d[0] for d in cursor.description]
    return [dict(zip(cols, row)) for row in cursor.fetchall()]


# ── GET /databases ─────────────────────────────────────────────────────────────

@router.get("/databases")
def get_databases():
    """List all user databases on the connected SQL Server."""
    _sim_check()
    try:
        conn = _get_pyodbc_conn()
        cur = conn.cursor()
        cur.execute("""
            SELECT name
            FROM sys.databases
            WHERE database_id > 4
              AND state_desc = 'ONLINE'
            ORDER BY name
        """)
        rows = [r[0] for r in cur.fetchall()]
        conn.close()
        return {"databases": rows, "current": db_manager.engine.url.database}
    except Exception as e:
        handle_exception(e)


# ── GET /tables ────────────────────────────────────────────────────────────────

@router.get("/tables")
def get_tables(db: str = Query(...)):
    """List base tables in a given database."""
    _sim_check()
    try:
        conn = _get_pyodbc_conn(db_name=db)
        cur = conn.cursor()
        cur.execute("""
            SELECT TABLE_SCHEMA, TABLE_NAME
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_TYPE = 'BASE TABLE'
            ORDER BY TABLE_SCHEMA, TABLE_NAME
        """)
        rows = [{"schema": r[0], "table": r[1]} for r in cur.fetchall()]
        conn.close()
        return {"tables": rows}
    except Exception as e:
        handle_exception(e)


# ── GET /distinct ──────────────────────────────────────────────────────────────

@router.get("/distinct")
def get_distinct(
    db: str = Query(...),
    table: str = Query(...),
    column: str = Query(...),
    schema: str = Query("dbo"),
):
    """Return distinct values for a column (top 500)."""
    _sim_check()
    # Validate identifiers to prevent injection (only alphanumeric + underscore + dot)
    import re
    safe = re.compile(r"^[\w]+$")
    if not all(safe.match(x) for x in [db, schema, table, column]):
        raise HTTPException(status_code=400, detail="Identificador inválido.")
    try:
        conn = _get_pyodbc_conn(db_name=db)
        cur = conn.cursor()
        cur.execute(
            f"SELECT DISTINCT TOP 500 [{column}] FROM [{db}].[{schema}].[{table}] WITH (NOLOCK) "
            f"WHERE [{column}] IS NOT NULL ORDER BY [{column}]"
        )
        values = [str(r[0]) for r in cur.fetchall()]
        conn.close()
        return {"values": values}
    except Exception as e:
        handle_exception(e)


# ── POST /query ────────────────────────────────────────────────────────────────

class FilterItem(BaseModel):
    column: str
    operator: str  # "=", "!=", "LIKE", "NOT LIKE", ">", ">=", "<", "<=", "BETWEEN"
    value: Optional[str] = None
    value2: Optional[str] = None  # only used for BETWEEN


class LookupQueryRequest(BaseModel):
    db: str
    table: str
    schema_name: str = "dbo"
    filters: List[FilterItem] = []
    order_by: Optional[str] = None
    order_dir: str = "DESC"
    top: int = 1000


_ALLOWED_OPERATORS = {"=", "!=", "LIKE", "NOT LIKE", ">", ">=", "<", "<=", "BETWEEN"}
_ALLOWED_ORDER_DIR = {"ASC", "DESC"}


@router.post("/query")
def run_lookup_query(req: LookupQueryRequest):
    """Execute a parameterized SELECT query with dynamic filters. Read-only."""
    _sim_check()

    import re
    safe = re.compile(r"^[\w]+$")
    if not all(safe.match(x) for x in [req.db, req.schema_name, req.table]):
        raise HTTPException(status_code=400, detail="Identificador inválido.")

    if req.order_dir.upper() not in _ALLOWED_ORDER_DIR:
        raise HTTPException(status_code=400, detail="order_dir inválido.")

    if req.top < 1 or req.top > 100000:
        raise HTTPException(status_code=400, detail="top debe estar entre 1 y 100000.")

    where_clauses: list[str] = []
    params: list[Any] = []

    for f in req.filters:
        if not f.value and f.operator != "BETWEEN":
            continue
        if not safe.match(f.column):
            raise HTTPException(status_code=400, detail=f"Columna inválida: {f.column}")
        if f.operator not in _ALLOWED_OPERATORS:
            raise HTTPException(status_code=400, detail=f"Operador inválido: {f.operator}")

        col = f"[{f.column}]"

        if f.operator in ("LIKE", "NOT LIKE"):
            where_clauses.append(f"{col} {f.operator} ?")
            params.append(f"%{f.value}%")
        elif f.operator == "BETWEEN":
            if not f.value or not f.value2:
                continue
            where_clauses.append(f"{col} BETWEEN ? AND ?")
            params.append(f.value)
            params.append(f.value2)
        else:
            where_clauses.append(f"{col} {f.operator} ?")
            params.append(f.value)

    table_ref = f"[{req.db}].[{req.schema_name}].[{req.table}]"
    sql = f"SELECT TOP {req.top} * FROM {table_ref} WITH (NOLOCK)"
    if where_clauses:
        sql += " WHERE " + " AND ".join(where_clauses)

    order_col = req.order_by if (req.order_by and safe.match(req.order_by)) else "ID"
    sql += f" ORDER BY [{order_col}] {req.order_dir.upper()}"

    try:
        conn = _get_pyodbc_conn(db_name=req.db)
        cur = conn.cursor()
        cur.execute(sql, params)
        rows = _rows_to_dicts(cur)
        columns = [d[0] for d in cur.description] if cur.description else []
        conn.close()

        serialized = []
        for row in rows:
            serialized.append({k: (str(v) if v is not None else None) for k, v in row.items()})

        return {
            "columns": columns,
            "rows": serialized,
            "total": len(serialized),
            "sql": sql,
        }
    except Exception as e:
        handle_exception(e)

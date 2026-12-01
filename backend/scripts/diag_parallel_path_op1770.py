"""
Solo lectura. Reproduce el path PARALELO real (ProcessPoolExecutor) del endpoint
get_error_variants_stream para StationOP=1770, PROCESSING_ERROR=12.
db_manager cae en modo Simulation (SQLite) cuando se importa standalone fuera del
arranque completo de la app, asi que se monkeypatch db_manager.engine con un engine
real apuntando al mismo servidor/credenciales ya autorizados para esta investigacion,
para que _build_conn_str() (usado internamente por _fetch_and_group_parallel) resuelva
el servidor SQL Server real en vez del fallback SQLite.
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

if __name__ == "__main__":
    import pyodbc
    from sqlalchemy import create_engine

    from app.presentation.api.v1.trace_audit_router import _fetch_and_group_parallel, _finalize_groups
    from app.data import database as _database_mod

    REAL_CONN_STR = (
        "DRIVER={ODBC Driver 17 for SQL Server};"
        "SERVER=10.221.19.106;"
        "DATABASE=NexTrace_CD6;"
        "UID=nexTrace_Config;"
        "PWD=admin;"
    )

    real_engine = create_engine(
        "mssql+pyodbc://nexTrace_Config:admin@10.221.19.106/NexTrace_CD6"
        "?driver=ODBC+Driver+17+for+SQL+Server"
    )
    _database_mod.db_manager.engine = real_engine

    STATION_OP = 1770
    ERROR_CODE = 12

    conn = pyodbc.connect(REAL_CONN_STR, autocommit=True, timeout=30)
    cur = conn.cursor()
    cur.execute(
        "SELECT COUNT(*), MIN(ID), MAX(ID) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP = ? AND PROCESSING_ERROR = ?",
        STATION_OP, ERROR_CODE,
    )
    total, min_id, max_id = cur.fetchone()
    conn.close()
    print(f"total={total} min_id={min_id} max_id={max_id}", flush=True)

    n_workers = min(4, os.cpu_count() or 1)
    print(f"n_workers={n_workers}", flush=True)

    def on_progress(batch_len):
        print(f"progress batch={batch_len}", flush=True)

    try:
        groups = _fetch_and_group_parallel(STATION_OP, ERROR_CODE, min_id, max_id, n_workers, on_progress)
        print(f"\nRaw merged groups: {len(groups)}")
        for key, g in groups.items():
            print(f"  key={key[0]}/{key[1]!r}  n_ids={len(g['ids'])}")
        result = _finalize_groups(groups)
        print(f"\n_finalize_groups result count: {len(result)}")
        for r in result:
            print(f"  variant={r.get('variant')} Records={r.get('Records')} dup_headers={r.get('dup_headers')}")
    except Exception as e:
        import traceback
        print(f"\n!!! EXCEPTION in parallel path: {e!r}")
        traceback.print_exc()

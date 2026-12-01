"""
Solo lectura. Mide el tamano real de pattern_sql que _finalize_groups genera
para StationOP=1770/PROCESSING_ERROR=12, para confirmar si el boton
"Show Records with error" falla por un query-string GET demasiado largo.
Reimplementa _compress_id_ranges / _build_group_time_or_id_filter inline
(copia exacta de trace_audit_router.py) para no arrastrar las dependencias
pesadas del router (FastAPI/SQLAlchemy/jwt) en este entorno de script.
"""
import sys, os, bisect
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

_MAX_HYBRID_CLAUSES = 40


def _compress_id_ranges(ids):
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


def _build_group_time_or_id_filter(own_ids, own_timestamps, group_key, all_ts, all_ids, all_keys):
    if any(ts is None for ts in own_timestamps):
        return _compress_id_ranges(own_ids)
    min_ts = min(own_timestamps)
    max_ts = max(own_timestamps)
    lo = bisect.bisect_left(all_ts, min_ts)
    hi = bisect.bisect_right(all_ts, max_ts)
    foreign_ids = [rid for rid, key in zip(all_ids[lo:hi], all_keys[lo:hi]) if key != group_key]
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


if __name__ == "__main__":
    import pyodbc
    from app.core.variant_parse_worker import _accumulate_row

    CONN_STR = (
        "DRIVER={ODBC Driver 17 for SQL Server};"
        "SERVER=10.221.19.106;"
        "DATABASE=NexTrace_CD6;"
        "UID=nexTrace_Config;"
        "PWD=admin;"
    )
    STATION_OP = 1770
    ERROR_CODE = 12
    CHUNK = 20000

    conn = pyodbc.connect(CONN_STR, autocommit=True, timeout=30)
    cur = conn.cursor()

    groups = {}
    last_id = 0
    total = 0
    while True:
        cur.execute(f"""
            SELECT TOP {CHUNK} b.ID,
                   ISNULL(CAST(b.DATA AS NVARCHAR(MAX)), '') AS DATA,
                   ISNULL(b.ERROR_MESSAGE, '')               AS ERROR_MESSAGE,
                   CAST(b.Timestamp AS varchar(23))           AS Timestamp
            FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
            WHERE b.StationOP = ? AND b.PROCESSING_ERROR = ? AND b.ID > ?
            ORDER BY b.ID ASC
            OPTION (MAXDOP 2)
        """, STATION_OP, ERROR_CODE, last_id)
        batch = cur.fetchall()
        if not batch:
            break
        for row in batch:
            _accumulate_row(row, groups)
        total += len(batch)
        last_id = batch[-1][0]
        print(f"processed={total}", flush=True)
        if len(batch) < CHUNK:
            break
    conn.close()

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

    print(f"\nTotal groups: {len(groups)}")
    for group_key, group in groups.items():
        ids = sorted(group['ids'])
        psql = _build_group_time_or_id_filter(ids, group['timestamps'], group_key, all_ts, all_ids, all_keys)
        n_or = psql.count(' OR ') + 1
        print(f"\nkey={group_key}  Records={len(ids)}")
        print(f"  pattern_sql length={len(psql)}  n_or_clauses={n_or}")
        qs_encoded_len = len(psql) * 3
        print(f"  ~worst-case encodeURIComponent length={qs_encoded_len}")
        print(f"  preview={psql[:200]}...")

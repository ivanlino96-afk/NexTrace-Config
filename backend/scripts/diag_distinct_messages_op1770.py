"""
Solo lectura. Para StationOP=1770/PROCESSING_ERROR=12, cuenta cuantos ERROR_MESSAGE
literales distintos existen DENTRO de cada grupo estructural (variant, signature),
porque _accumulate_row solo guarda el message de la PRIMERA fila de cada grupo
(groups.setdefault) y nunca lo actualiza despues - puede haber mas de un mensaje real
mezclado bajo la misma firma estructural (ej. duplicate_columns/('PEAK FORCE',)).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

if __name__ == "__main__":
    import pyodbc
    from collections import Counter
    from app.core.variant_parse_worker import _parse_data_string, _detect_variant_from_rows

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

    groups: dict[tuple, Counter] = {}
    last_id = 0
    total = 0
    while True:
        cur.execute(f"""
            SELECT TOP {CHUNK} b.ID,
                   ISNULL(CAST(b.DATA AS NVARCHAR(MAX)), '') AS DATA,
                   ISNULL(b.ERROR_MESSAGE, '')               AS ERROR_MESSAGE
            FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
            WHERE b.StationOP = ? AND b.PROCESSING_ERROR = ? AND b.ID > ?
            ORDER BY b.ID ASC
            OPTION (MAXDOP 2)
        """, STATION_OP, ERROR_CODE, last_id)
        batch = cur.fetchall()
        if not batch:
            break
        for record_id, raw_data, message in batch:
            data_rows = _parse_data_string(raw_data or '')
            variant = _detect_variant_from_rows(data_rows)
            duplicate_headers = tuple(dict.fromkeys(r[1] for r in data_rows if r[3] == 'Duplicate'))
            empty_pairs = tuple(r[0] for r in data_rows if r[3] == 'Empty header')
            headers = tuple(r[1] for r in data_rows if r[1])
            signature = (
                empty_pairs if variant == 'empty_headers' else
                duplicate_headers if variant == 'duplicate_columns' else
                headers
            )
            key = (variant, signature)
            groups.setdefault(key, Counter())[message] += 1
        total += len(batch)
        last_id = batch[-1][0]
        print(f"processed={total}", flush=True)
        if len(batch) < CHUNK:
            break
    conn.close()

    print(f"\nTotal groups: {len(groups)}")
    for key, counter in groups.items():
        print(f"\nkey={key}  n_ids={sum(counter.values())}  distinct_messages={len(counter)}")
        for msg, n in counter.most_common(10):
            print(f"    n={n:>7}  message={msg!r}")

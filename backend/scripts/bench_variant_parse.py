"""
Benchmark: replica EXACTA del pipeline real del Fix Error Wizard (clasificacion
de variantes via /error-variants-stream, 4 workers en paralelo, el mismo codigo
de app/core/variant_parse_worker.py) vs. el metodo usado en esta sesion
(COUNT/GROUP BY directo, sin traer ni parsear DATA fila por fila).

Target: StationOP=1755, PROCESSING_ERROR=12 (backlog activo real, 625k+ filas).
"""
import time
import pyodbc
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import Manager
import queue as _queue_mod

import sys
sys.path.insert(0, r"c:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend")
from app.core.variant_parse_worker import fetch_and_group_range

CONN_STR = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
STATION_OP = 1755
ERROR_CODE = 12
CHUNK_SIZE = 20000
N_WORKERS = 4


def merge_groups(target, source):
    for key, g in source.items():
        existing = target.get(key)
        if existing is None:
            target[key] = g
        else:
            existing['ids'].extend(g['ids'])
            existing['timestamps'].extend(g['timestamps'])
            existing['message_counts'].update(g['message_counts'])


if __name__ == "__main__":
    conn = pyodbc.connect(CONN_STR, timeout=30)
    cur = conn.cursor()

    # ================= METODO WIZARD (parse completo, 4 procesos) =================
    t0 = time.time()
    bounds = cur.execute(
        "SELECT COUNT(*), MIN(ID), MAX(ID) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP=? AND PROCESSING_ERROR=?", STATION_OP, ERROR_CODE
    ).fetchone()
    total, min_id, max_id = bounds[0], bounds[1], bounds[2]
    t_bounds = time.time() - t0
    print(f"[WIZARD] bounds: total={total} min_id={min_id} max_id={max_id} ({t_bounds:.2f}s)")

    span = max_id - min_id + 1
    step = max(1, -(-span // N_WORKERS))
    ranges = []
    lo = min_id
    while lo <= max_id:
        hi = min(lo + step - 1, max_id)
        ranges.append((lo, hi))
        lo = hi + 1

    t1 = time.time()
    groups = {}
    manager = Manager()
    progress_queue = manager.Queue()
    with ProcessPoolExecutor(max_workers=len(ranges)) as executor:
        futures = [
            executor.submit(fetch_and_group_range, CONN_STR, STATION_OP, ERROR_CODE,
                             r[0], r[1], CHUNK_SIZE, progress_queue)
            for r in ranges
        ]
        processed = 0
        while True:
            drained = False
            while True:
                try:
                    batch_len = progress_queue.get_nowait()
                    processed += batch_len
                    drained = True
                except _queue_mod.Empty:
                    break
            if all(f.done() for f in futures):
                break
            if not drained:
                time.sleep(0.05)
        for f in futures:
            merge_groups(groups, f.result())
    manager.shutdown()
    t_parse = time.time() - t1
    print(f"[WIZARD] fetch+parse (4 workers): {t_parse:.2f}s, {len(groups)} variantes encontradas, {processed} filas procesadas")
    t_wizard_total = time.time() - t0
    print(f"[WIZARD] TOTAL (variant classification step only): {t_wizard_total:.2f}s")

    # ================= METODO USADO EN ESTA SESION (GROUP BY directo) =================
    t2 = time.time()
    cur.execute("""
        SELECT ISNULL(ERROR_MESSAGE,'') AS Message, COUNT(*) AS Records
        FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
        WHERE StationOP = ? AND PROCESSING_ERROR = ?
        GROUP BY ISNULL(ERROR_MESSAGE,'')
        ORDER BY COUNT(*) DESC
        OPTION (MAXDOP 4)
    """, STATION_OP, ERROR_CODE)
    rows = cur.fetchall()
    t_mine = time.time() - t2
    print(f"\n[MI METODO] GROUP BY ERROR_MESSAGE: {t_mine:.3f}s, {len(rows)} grupos")
    for r in rows[:10]:
        print(f"  {r[1]:>8}  {r[0][:90]}")

    conn.close()

    print(f"\n=== COMPARATIVA StationOP={STATION_OP} error={ERROR_CODE} ({total} filas) ===")
    print(f"  Wizard (parse completo, 4 workers): {t_wizard_total:.2f}s")
    print(f"  Mi metodo (GROUP BY indexado):      {t_mine:.3f}s")
    print(f"  Speedup: {t_wizard_total / t_mine:.1f}x")

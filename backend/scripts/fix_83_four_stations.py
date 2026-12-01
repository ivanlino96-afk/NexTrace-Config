"""
Ejecutar manualmente: python fix_83_four_stations.py
Fix backlog PROCESSING_ERROR=83 (columna duplicada en INSERT _TRACEABILITY) para
StationOP 1755, 1760, 1765, 1770. Mismo patron validado: cada header duplicado ya
tiene su "X 2" configurado en TA_LINE_OPERATION_MAP, pero el DATA crudo nunca fue
renombrado -> rename 2da ocurrencia -> reset PROCESSING_ERROR a 0 para reproceso.

Cada paso hace commit SOLO si el rowcount coincide con el conteo previo y no quedan
duplicados sin corregir; si no, ROLLBACK y se detiene esa estacion (las demas
continuan).
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

# station -> lista de headers duplicados a renombrar (2da ocurrencia -> "<header> 2")
PLAN = {
    1755: ['HEAT SP', 'HEAT TIME'],
    1760: ['PEAK FORCE'],
    1765: ['HEAT SP', 'HEAT TIME'],
    1770: ['PEAK FORCE'],
}


def rename_duplicate(cur, station, header):
    tok = f",{header},"
    expected = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        station,
    ).fetchone()[0]
    print(f"  [{header}] filas a renombrar: {expected}")

    cur.execute(
        "UPDATE dbo.TA_BUFFER_TABLE "
        f"SET DATA = STUFF(DATA, CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) + 1, "
        f"{len(header)}, '{header} 2') "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        station,
    )
    n = cur.rowcount
    print(f"  [{header}] renombradas: {n}")

    remaining = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        station,
    ).fetchone()[0]
    print(f"  [{header}] duplicados restantes: {remaining}")
    return expected, n, remaining


for station, headers in PLAN.items():
    print(f"=== StationOP={station} ===")

    # ---------- Paso 1: rename headers duplicados ----------
    conn = pyodbc.connect(conn_str, autocommit=False, timeout=300)
    cur = conn.cursor()
    ok = True
    for header in headers:
        expected, n, remaining = rename_duplicate(cur, station, header)
        if n != expected or remaining != 0:
            ok = False
            print(f"  >>> Discrepancia en '{header}': expected={expected} n={n} remaining={remaining}")
            break

    if ok:
        conn.commit()
        print(f">>> COMMIT paso 1 ({station}): todos los headers renombrados.\n")
    else:
        conn.rollback()
        print(f">>> ROLLBACK paso 1 ({station}): nada se modifico. Estacion {station} omitida.\n")
        conn.close()
        continue
    conn.close()

    # ---------- Paso 2: reset PROCESSING_ERROR=83 -> 0 ----------
    conn = pyodbc.connect(conn_str, autocommit=False, timeout=300)
    cur = conn.cursor()

    expected2 = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83",
        station,
    ).fetchone()[0]
    print(f"Filas a resetear (PROCESSING_ERROR=83): {expected2}")

    cur.execute(
        "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83",
        station,
    )
    n3 = cur.rowcount
    print(f"PROCESSING_ERROR reseteado a 0: {n3} filas")

    if n3 == expected2:
        conn.commit()
        print(f">>> COMMIT paso 2 ({station}): {n3}/{expected2} reseteadas.\n")
    else:
        conn.rollback()
        print(f">>> ROLLBACK paso 2 ({station}): esperado={expected2}, afectadas={n3}. Nada se modifico.\n")
    conn.close()

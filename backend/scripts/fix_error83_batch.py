"""
Ejecutar manualmente: python fix_error83_batch.py
Fix error=83 (header duplicado en DATA) para StationOP 1755,1760,1765,1770.
Patron validado: renombrar 2da ocurrencia del header duplicado -> "<header> 2"
(mapeo ya existe en TA_LINE_OPERATION_MAP), luego reset PROCESSING_ERROR 83->0.

Tabla es LIVE (recibe inserts en tiempo real): el criterio de exito es
remaining==0 (sin duplicados sin corregir) tras el UPDATE, no una comparacion
contra un conteo previo (ese conteo queda obsoleto por los inserts concurrentes).
Commit por paso; si remaining!=0 -> rollback y abortar esa estacion.
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATIONS = {
    1755: ['HEAT SP', 'HEAT TIME'],
    1760: ['PEAK FORCE'],
    1765: ['HEAT SP', 'HEAT TIME'],
    1770: ['PEAK FORCE'],
}


def rename_duplicate(cur, station, header):
    tok = f",{header},"
    cur.execute(
        "UPDATE dbo.TA_BUFFER_TABLE "
        f"SET DATA = STUFF(DATA, CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) + 1, "
        f"{len(header)}, '{header} 2') "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        station,
    )
    n = cur.rowcount
    remaining = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        station,
    ).fetchone()[0]
    print(f"  [{header}] renombradas: {n}, duplicados restantes: {remaining}")
    return n, remaining


for station, headers in STATIONS.items():
    print(f"\n=== StationOP {station} ===")

    # Paso 1: rename duplicados
    conn = pyodbc.connect(conn_str, autocommit=False, timeout=600)
    cur = conn.cursor()
    ok = True
    for header in headers:
        n, remaining = rename_duplicate(cur, station, header)
        if remaining != 0:
            ok = False
            print(f"  >>> Quedan duplicados sin renombrar en '{header}': remaining={remaining}")
            break
    if ok:
        conn.commit()
        print("  >>> COMMIT paso 1 (rename).")
    else:
        conn.rollback()
        print("  >>> ROLLBACK paso 1. Estacion abortada, no se reseteo PROCESSING_ERROR.")
        conn.close()
        continue
    conn.close()

    # Paso 2: reset PROCESSING_ERROR 83 -> 0
    conn = pyodbc.connect(conn_str, autocommit=False, timeout=600)
    cur = conn.cursor()
    cur.execute(
        "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83",
        station,
    )
    n2 = cur.rowcount
    conn.commit()
    print(f"  >>> COMMIT paso 2 (reset): {n2} filas reseteadas a error=0.")
    conn.close()

print("\nListo.")

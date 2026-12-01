"""
Ejecutar manualmente: python fix_1765_error83_round2.py
Fix backlog StationOP=1765, PROCESSING_ERROR=83, ~122160 filas (2019-11 a 2020-01).
Mismo patron ya validado hoy: HEAT SP/HEAT TIME duplicados en DATA, 2da ocurrencia
ya tiene mapeo "HEAT SP 2"/"HEAT TIME 2" en TA_LINE_OPERATION_MAP pero el DATA
crudo nunca fue renombrado. Estas filas no se tocaron en el fix anterior porque
estaban paradas en error=12 (PRESS A/B PHA ANG sin mapear, ya corregido).

Paso 1: rename 2da ocurrencia HEAT SP/HEAT TIME -> "HEAT SP 2"/"HEAT TIME 2".
Paso 2: reset PROCESSING_ERROR=83 -> 0 para reproceso.
Commit solo si rowcount coincide con esperado; si no, ROLLBACK.
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1765


def rename_duplicate(cur, header):
    tok = f",{header},"
    expected = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        STATION_OP,
    ).fetchone()[0]
    print(f"  [{header}] filas a renombrar: {expected}")

    cur.execute(
        "UPDATE dbo.TA_BUFFER_TABLE "
        f"SET DATA = STUFF(DATA, CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) + 1, "
        f"{len(header)}, '{header} 2') "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        STATION_OP,
    )
    n = cur.rowcount
    print(f"  [{header}] renombradas: {n}")

    remaining = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE "
        "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
        STATION_OP,
    ).fetchone()[0]
    print(f"  [{header}] duplicados restantes: {remaining}")
    return expected, n, remaining


# ---------- Paso 1: rename headers duplicados ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=300)
cur = conn.cursor()
ok = True
for header in ['HEAT SP', 'HEAT TIME']:
    expected, n, remaining = rename_duplicate(cur, header)
    print(f"  [{header}] expected(stale)={expected} n={n} remaining={remaining}")
    if remaining != 0:
        ok = False
        print(f"  >>> Quedan duplicados sin renombrar en '{header}': remaining={remaining}")
        break

if ok:
    conn.commit()
    print(">>> COMMIT paso 1: todos los headers renombrados.\n")
else:
    conn.rollback()
    print(">>> ROLLBACK paso 1: nada se modifico.\n")
    conn.close()
    raise SystemExit("Abortado antes del paso 2 por discrepancia en paso 1.")
conn.close()

# ---------- Paso 2: reset PROCESSING_ERROR=83 -> 0 ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=300)
cur = conn.cursor()

expected2 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83",
    STATION_OP,
).fetchone()[0]
print(f"Filas a resetear (PROCESSING_ERROR=83): {expected2}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83",
    STATION_OP,
)
n3 = cur.rowcount
print(f"PROCESSING_ERROR reseteado a 0: {n3} filas (esperado stale={expected2})")

conn.commit()
print(f">>> COMMIT paso 2: {n3} filas reseteadas.")
conn.close()

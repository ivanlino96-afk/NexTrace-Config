"""
NO ejecutar automaticamente. Revisar y correr manualmente: python fix_1765_full_backlog.py
Extiende el fix de 2026-11-20 (8500 filas) a todo el backlog historico de
StationOP=1765 con PROCESSING_ERROR=83 / 'Data007 specified more than once'
(HEAT SP y HEAT TIME duplicados en DATA, 2018-2019, ~431k filas).

Paso 1: renombra la 2da ocurrencia de HEAT SP/HEAT TIME -> HEAT SP 2/HEAT TIME 2.
Paso 2: resetea PROCESSING_ERROR=83 -> 0 para reproceso.
Cada paso hace commit SOLO si el rowcount afectado coincide con el conteo
previo (mismo patron de seguridad que ayer); si no, ROLLBACK y no toca nada.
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

# ---------- Paso 1: rename HEAT SP / HEAT TIME duplicados ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=120)
cur = conn.cursor()

expected = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"Filas a renombrar (HEAT SP duplicado): {expected}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) + 1, 7, 'HEAT SP 2') "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
)
n1 = cur.rowcount
print(f"HEAT SP -> HEAT SP 2 : {n1} filas")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) + 1, 9, 'HEAT TIME 2') "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0",
    STATION_OP,
)
n2 = cur.rowcount
print(f"HEAT TIME -> HEAT TIME 2 : {n2} filas")

remaining = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
    "AND (CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0 "
    "OR CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0)",
    STATION_OP,
).fetchone()[0]
print(f"Filas con duplicado AUN sin corregir: {remaining}")

if n1 == expected and n2 == expected and remaining == 0:
    conn.commit()
    print(f">>> COMMIT paso 1: {n1}/{expected} corregidas, 0 duplicados restantes.\n")
else:
    conn.rollback()
    print(f">>> ROLLBACK paso 1: esperado={expected}, n1={n1}, n2={n2}, remaining={remaining}. Nada se modifico.")
    conn.close()
    raise SystemExit("Abortado antes del paso 2 por discrepancia en paso 1.")
conn.close()

# ---------- Paso 2: reset PROCESSING_ERROR=83 -> 0 para reproceso ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=120)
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
print(f"PROCESSING_ERROR reseteado a 0: {n3} filas")

if n3 == expected2:
    conn.commit()
    print(f">>> COMMIT paso 2: {n3}/{expected2} reseteadas.")
else:
    conn.rollback()
    print(f">>> ROLLBACK paso 2: esperado={expected2}, afectadas={n3}. Nada se modifico.")
conn.close()

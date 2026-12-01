"""
Ejecutar manualmente: python fix_1750_error12_axis1.py
Fix StationOP=1750, PROCESSING_ERROR=12, caso simple: header "AXIS1 PEAK CURRENT"
sin mapear en TA_LINE_OPERATION_MAP (id_GROUP=117). No toca filas con
"Blank NAME found" en ERROR_MESSAGE (caso aparte, pendiente de decision).

Paso 1: INSERT mapeo nuevo (POSITION 16 / NAME_IN_TABLE '016').
Paso 2: reset PROCESSING_ERROR 12 -> 0 solo para filas SIN "Blank NAME found".
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

ID_GROUP = 117
STATION_OP = 1750
HEADER = 'AXIS1 PEAK CURRENT'
NAME_IN_TABLE = '016'
POSITION = 16

# ---------- Paso 1: insertar mapeo ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=300)
cur = conn.cursor()

exists = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WHERE id_GROUP = ? AND NAME_IN_HEADER = ?",
    ID_GROUP, HEADER,
).fetchone()[0]
if exists:
    conn.close()
    raise SystemExit(f"Ya existe mapeo para '{HEADER}' en id_GROUP={ID_GROUP}. Abortado.")

cur.execute(
    "INSERT INTO dbo.TA_LINE_OPERATION_MAP "
    "(id_GROUP, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, FTC, FTQ_Error, Report, Numeric, Multiplier, Y_Axis, X_Axis) "
    "VALUES (?, ?, ?, ?, ?, 0, 0, 0, 1, 1.0, 1, 1)",
    ID_GROUP, HEADER, NAME_IN_TABLE, HEADER, POSITION,
)
n1 = cur.rowcount
check = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WHERE id_GROUP = ? AND NAME_IN_HEADER = ?",
    ID_GROUP, HEADER,
).fetchone()[0]
print(f"INSERT mapeo: rowcount={n1}, verificado={check}")

if n1 == 1 and check == 1:
    conn.commit()
    print(">>> COMMIT paso 1 (mapeo insertado).")
else:
    conn.rollback()
    conn.close()
    raise SystemExit("Discrepancia en INSERT de mapeo. ROLLBACK. Abortado.")
conn.close()

# ---------- Paso 2: reset PROCESSING_ERROR 12 -> 0 (excluye Blank NAME found) ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=600)
cur = conn.cursor()

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE NOT LIKE '%Blank NAME found%'",
    STATION_OP,
)
n2 = cur.rowcount
print(f"PROCESSING_ERROR reseteado a 0: {n2} filas")
conn.commit()
print(f">>> COMMIT paso 2: {n2} filas reseteadas.")
conn.close()

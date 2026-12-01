"""
Ejecutar manualmente: python fix_1770_full_backlog.py
Fix backlog StationOP=1770, PROCESSING_ERROR=12, 251476 filas (2019).

Paso 1: rename 2da ocurrencia PEAK FORCE -> PEAK FORCE 2 en DATA (203854 filas,
        mismo patron que 1765 HEAT SP/HEAT TIME; TA_LINE_OPERATION_MAP ya
        tiene 'PEAK FORCE 2' mapeado en pos.7, pero el DATA crudo nunca fue
        renombrado).
Paso 2: INSERT mapeo TEST 1028 -> NAME_IN_TABLE '013' (id_GROUP=121, pos.13).
Paso 3: reset PROCESSING_ERROR=12 -> 0 para reproceso.

Cada paso hace commit SOLO si el rowcount coincide con el conteo previo
(mismo patron de seguridad usado en fix_1765_full_backlog.py); si no,
ROLLBACK y no toca nada.
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1770
ID_GROUP = 121

# ---------- Paso 1: rename PEAK FORCE duplicado ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=180)
cur = conn.cursor()

expected = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 "
    "AND CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"Filas a renombrar (PEAK FORCE duplicado): {expected}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA) + 1) + 1, 10, 'PEAK FORCE 2') "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 "
    "AND CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA) + 1) > 0",
    STATION_OP,
)
n1 = cur.rowcount
print(f"PEAK FORCE -> PEAK FORCE 2 : {n1} filas")

remaining = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 "
    "AND CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"Filas con duplicado AUN sin corregir: {remaining}")

if n1 == expected and remaining == 0:
    conn.commit()
    print(f">>> COMMIT paso 1: {n1}/{expected} corregidas, 0 duplicados restantes.\n")
else:
    conn.rollback()
    print(f">>> ROLLBACK paso 1: esperado={expected}, n1={n1}, remaining={remaining}. Nada se modifico.")
    conn.close()
    raise SystemExit("Abortado antes del paso 2 por discrepancia en paso 1.")
conn.close()

# ---------- Paso 2: INSERT mapeo TEST 1028 -> 013 ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=60)
cur = conn.cursor()

existing = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
    "WHERE id_GROUP = ? AND (NAME_IN_HEADER = 'TEST 1028' OR NAME_IN_TABLE = '013')",
    ID_GROUP,
).fetchone()[0]

if existing > 0:
    print(f">>> Mapeo TEST 1028/013 ya existe ({existing} fila(s)). Paso 2 omitido.")
    conn.close()
else:
    cur.execute(
        "INSERT INTO dbo.TA_LINE_OPERATION_MAP "
        "(id_GROUP, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, FTC, TYPE, "
        " FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder, Report, AssemblyName, Numeric, "
        " Multiplier, UOMCode, Y_Axis, X_Axis) "
        "VALUES (?, 'TEST 1028', '013', 'TEST 1028', 13, 0, NULL, "
        " 0, NULL, NULL, 0, NULL, 0, 1.0, NULL, 0, 0)",
        ID_GROUP,
    )
    n2 = cur.rowcount
    check = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? AND NAME_IN_HEADER = 'TEST 1028' AND NAME_IN_TABLE = '013'",
        ID_GROUP,
    ).fetchone()[0]
    if n2 == 1 and check == 1:
        conn.commit()
        print(">>> COMMIT paso 2: mapeo TEST 1028 -> 013 insertado.\n")
    else:
        conn.rollback()
        print(f">>> ROLLBACK paso 2: n2={n2}, check={check}. Nada se modifico.")
        conn.close()
        raise SystemExit("Abortado antes del paso 3 por discrepancia en paso 2.")
    conn.close()

# ---------- Paso 3: reset PROCESSING_ERROR=12 -> 0 ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=180)
cur = conn.cursor()

expected3 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12",
    STATION_OP,
).fetchone()[0]
print(f"Filas a resetear (PROCESSING_ERROR=12): {expected3}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12",
    STATION_OP,
)
n3 = cur.rowcount
print(f"PROCESSING_ERROR reseteado a 0: {n3} filas")

if n3 == expected3:
    conn.commit()
    print(f">>> COMMIT paso 3: {n3}/{expected3} reseteadas.")
else:
    conn.rollback()
    print(f">>> ROLLBACK paso 3: esperado={expected3}, afectadas={n3}. Nada se modifico.")
conn.close()

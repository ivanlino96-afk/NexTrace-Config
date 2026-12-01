"""
Ejecutar manualmente: python fix_1765_error12_backlog.py
Fix backlog StationOP=1765, PROCESSING_ERROR=12, 558800 filas (2019-11 a 2020-11).
Causa: headers 'PRESS A PHA ANG' / 'PRESS B PHA ANG' presentes en DATA pero sin
mapeo en TA_LINE_OPERATION_MAP (id_GROUP=120).

Paso 1: INSERT 2 mapeos nuevos (POSITION 23/24, NAME_IN_TABLE '023'/'024'),
        mismo patron que las 22 filas existentes (Numeric=True, Multiplier=1.0).
Paso 2: reset PROCESSING_ERROR=12 -> 0 para reproceso.

Commit solo si rowcount coincide con el esperado; si no, ROLLBACK.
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
ID_GROUP = 120

NEW_MAPPINGS = [
    ('PRESS A PHA ANG', '023', 'PRESS A PHA ANG', 23),
    ('PRESS B PHA ANG', '024', 'PRESS B PHA ANG', 24),
]

# ---------- Paso 1: INSERT mapeos ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=60)
cur = conn.cursor()

existing = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
    "WHERE id_GROUP = ? AND (NAME_IN_HEADER IN ('PRESS A PHA ANG','PRESS B PHA ANG') "
    "OR NAME_IN_TABLE IN ('023','024'))",
    ID_GROUP,
).fetchone()[0]

if existing > 0:
    print(f">>> Mapeo(s) ya existen ({existing} fila(s)). Abortado, nada se modifico.")
    conn.close()
    raise SystemExit("Abortado: mapeo ya presente.")

ok = True
for name_header, name_table, display, pos in NEW_MAPPINGS:
    cur.execute(
        "INSERT INTO dbo.TA_LINE_OPERATION_MAP "
        "(id_GROUP, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, FTC, TYPE, "
        " FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder, Report, AssemblyName, Numeric, "
        " Multiplier, UOMCode, Y_Axis, X_Axis) "
        "VALUES (?, ?, ?, ?, ?, 0, NULL, 0, NULL, NULL, 0, NULL, 1, 1.0, NULL, 1, 1)",
        ID_GROUP, name_header, name_table, display, pos,
    )
    n = cur.rowcount
    check = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? AND NAME_IN_HEADER = ? AND NAME_IN_TABLE = ?",
        ID_GROUP, name_header, name_table,
    ).fetchone()[0]
    print(f"  INSERT {name_header} -> {name_table}: rowcount={n} check={check}")
    if n != 1 or check != 1:
        ok = False
        break

if ok:
    conn.commit()
    print(">>> COMMIT paso 1: 2 mapeos insertados.\n")
else:
    conn.rollback()
    print(">>> ROLLBACK paso 1: discrepancia. Nada se modifico.")
    conn.close()
    raise SystemExit("Abortado antes del paso 2 por discrepancia en paso 1.")
conn.close()

# ---------- Paso 2: reset PROCESSING_ERROR=12 -> 0 ----------
conn = pyodbc.connect(conn_str, autocommit=False, timeout=300)
cur = conn.cursor()

expected2 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12",
    STATION_OP,
).fetchone()[0]
print(f"Filas a resetear (PROCESSING_ERROR=12): {expected2}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12",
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

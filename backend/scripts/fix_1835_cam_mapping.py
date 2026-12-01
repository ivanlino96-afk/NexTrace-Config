"""
Autorizado explicitamente por el usuario (2026-11-27): conexion directa a
NexTrace_CD6, actualizar mapping de OP1835 (SD802731X01, id_GROUP=134) para
que matchee el header real que manda el PLC hoy ('Cam Barcode Number' en vez
de 'Barcode Number') y agregar el campo nuevo 'Rundown Angle' que no estaba
mapeado. Objetivo: poder validar la genealogia CAM (nace en OP1830) con datos
recientes.

Paso 1: UPDATE NAME_IN_HEADER 'Barcode Number' -> 'Cam Barcode Number'
        (misma posicion 001, mismo AssemblyName=CAMLB).
Paso 2: INSERT mapeo nuevo 'Rundown Angle' -> NAME_IN_TABLE 004, POSITION 4
        (mismo patron Numeric/Multiplier que Torque/Angle).

Commit solo si rowcount coincide con el esperado; si no, ROLLBACK.
Script de un solo uso, no parte de la app.
"""
import json, pyodbc

CONFIG_PATH = r"C:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend\db_config.json"
cfg = json.load(open(CONFIG_PATH, encoding="utf-8"))
HOST, UID, PWD, DRIVER = cfg["host"], cfg["user"], cfg["pass"], cfg["driver"]

ID_GROUP = 134  # OP1835 / SD802731X01

def connect():
    return pyodbc.connect(
        f"DRIVER={{{DRIVER}}};SERVER={HOST};DATABASE=NexTrace_CD6;UID={UID};PWD={PWD};",
        autocommit=False, timeout=60,
    )

# ---------- Paso 1: UPDATE header Barcode Number -> Cam Barcode Number ----------
conn = connect()
cur = conn.cursor()

already_done = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
    "WHERE id_GROUP = ? AND NAME_IN_HEADER = 'Cam Barcode Number'",
    ID_GROUP,
).fetchone()[0]

if already_done > 0:
    print(">>> Paso 1 ya aplicado antes (header ya es 'Cam Barcode Number'). Se omite.")
else:
    target = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? AND NAME_IN_HEADER = 'Barcode Number' AND NAME_IN_TABLE = '001'",
        ID_GROUP,
    ).fetchone()[0]
    if target != 1:
        print(f">>> Esperaba exactamente 1 fila 'Barcode Number'/001, encontre {target}. Abortado.")
        conn.close()
        raise SystemExit("Abortado paso 1: estado inesperado.")

    cur.execute(
        "UPDATE dbo.TA_LINE_OPERATION_MAP SET NAME_IN_HEADER = 'Cam Barcode Number', "
        "DISPLAY_NAME = 'Cam Barcode Number' "
        "WHERE id_GROUP = ? AND NAME_IN_HEADER = 'Barcode Number' AND NAME_IN_TABLE = '001'",
        ID_GROUP,
    )
    n1 = cur.rowcount
    check1 = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? AND NAME_IN_HEADER = 'Cam Barcode Number' AND NAME_IN_TABLE = '001'",
        ID_GROUP,
    ).fetchone()[0]
    print(f"  UPDATE Barcode Number -> Cam Barcode Number: rowcount={n1} check={check1}")
    if n1 == 1 and check1 == 1:
        conn.commit()
        print(">>> COMMIT paso 1.")
    else:
        conn.rollback()
        conn.close()
        raise SystemExit(f"Abortado paso 1: rowcount={n1} check={check1}, nada se modifico.")
conn.close()

# ---------- Paso 2: INSERT mapeo nuevo Rundown Angle ----------
conn = connect()
cur = conn.cursor()

existing2 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
    "WHERE id_GROUP = ? AND (NAME_IN_HEADER = 'Rundown Angle' OR NAME_IN_TABLE = '004')",
    ID_GROUP,
).fetchone()[0]

if existing2 > 0:
    print(">>> Paso 2 ya aplicado antes (fila 'Rundown Angle'/004 ya existe). Se omite.")
    conn.close()
else:
    cur.execute(
        "INSERT INTO dbo.TA_LINE_OPERATION_MAP "
        "(id_GROUP, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, FTC, TYPE, "
        " FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder, Report, AssemblyName, Numeric, "
        " Multiplier, UOMCode, Y_Axis, X_Axis) "
        "VALUES (?, 'Rundown Angle', '004', 'Rundown Angle', 4, 0, NULL, 0, NULL, NULL, 0, NULL, 1, 1.0, NULL, 1, 1)",
        ID_GROUP,
    )
    n2 = cur.rowcount
    check2 = cur.execute(
        "SELECT COUNT(*) FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? AND NAME_IN_HEADER = 'Rundown Angle' AND NAME_IN_TABLE = '004'",
        ID_GROUP,
    ).fetchone()[0]
    print(f"  INSERT Rundown Angle -> 004: rowcount={n2} check={check2}")
    if n2 == 1 and check2 == 1:
        conn.commit()
        print(">>> COMMIT paso 2.")
    else:
        conn.rollback()
        print(f">>> ROLLBACK paso 2: rowcount={n2} check={check2}. Nada se modifico.")
    conn.close()

# ---------- Verificacion final ----------
conn = connect()
cur = conn.cursor()
cur.execute(
    "SELECT ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, AssemblyName "
    "FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) WHERE id_GROUP = ? ORDER BY POSITION",
    ID_GROUP,
)
print("\n=== Estado final mapping id_GROUP=134 (OP1835) ===")
cols = [c[0] for c in cur.description]
for row in cur.fetchall():
    print(" ", dict(zip(cols, row)))
conn.close()
print("\nFIN")

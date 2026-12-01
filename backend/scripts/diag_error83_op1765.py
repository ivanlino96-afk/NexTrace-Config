"""
Autorizado explicitamente por el usuario (2026-11-20): conexion directa a
10.221.19.106 / NexTrace_CD6, solo lectura, para analizar PROCESSING_ERROR=83
en StationOP=1765 (SD802340X05 / SD802340X06).
Script de un solo uso, no parte de la app.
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

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

total = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83",
    STATION_OP,
).fetchone()
print(f"TOTAL error83 records: {total[0]}")

print("\n--- DISTINCT ERROR_MESSAGE (top 20) ---")
for row in cur.execute(
    "SELECT TOP 20 ERROR_MESSAGE, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
    "GROUP BY ERROR_MESSAGE ORDER BY n DESC",
    STATION_OP,
):
    print(f"[{row.n}x] {row.ERROR_MESSAGE}")

print("\n--- SAMPLE RECORDS (top 5, full DATA) ---")
for row in cur.execute(
    "SELECT TOP 5 ID, Timestamp, StationID, Serial, DATA, ERROR_MESSAGE "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 "
    "ORDER BY Timestamp DESC",
    STATION_OP,
):
    print(f"\nID={row.ID} Timestamp={row.Timestamp} StationID={row.StationID} Serial={row.Serial}")
    print(f"DATA: {row.DATA}")
    print(f"ERROR_MESSAGE: {row.ERROR_MESSAGE}")

print("\n--- TA_LINE_GROUP para OP ---")
group_id = None
for row in cur.execute(
    "SELECT id, OP, Description, AssemblyName FROM dbo.TA_LINE_GROUP WITH (NOLOCK) WHERE OP = ?",
    STATION_OP,
):
    cols = [c[0] for c in cur.description]
    d = dict(zip(cols, row))
    print(d)
    group_id = d["id"]

if group_id is not None:
    print(f"\n--- TA_LINE_OPERATION_MAP para id_GROUP={group_id} (buscando NAME_IN_TABLE='Data007' duplicado) ---")
    for row in cur.execute(
        "SELECT ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, TYPE "
        "FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? ORDER BY NAME_IN_TABLE, POSITION",
        group_id,
    ):
        cols = [c[0] for c in cur.description]
        print(dict(zip(cols, row)))

conn.close()

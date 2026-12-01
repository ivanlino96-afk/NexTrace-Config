import pyodbc, re

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, timeout=60)
cur = conn.cursor()

row = cur.execute(
    "SELECT id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP = 1750"
).fetchone()
id_group = row[0] if row else None
print(f"id_GROUP para StationOP=1750: {id_group}")

mapped = set(r[0] for r in cur.execute(
    "SELECT NAME_IN_HEADER FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) WHERE id_GROUP = ?", id_group
).fetchall())
print(f"Headers mapeados ({len(mapped)}): {sorted(mapped)}")

r = cur.execute(
    "SELECT COUNT(*), MIN(Timestamp), MAX(Timestamp) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1750 AND PROCESSING_ERROR = 12"
).fetchone()
print(f"\nTotal error=12: {r[0]}  rango fechas: {r[1]} a {r[2]}")

print("\nEjemplo DATA (AXIS1 PEAK CURRENT, reciente):")
s = cur.execute(
    "SELECT TOP 1 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP=1750 AND PROCESSING_ERROR=12 AND ERROR_MESSAGE LIKE 'UNKNOWN COLUMN(s) AXIS1 PEAK CURRENT.%' "
    "ORDER BY ID DESC"
).fetchone()
print(s[0] if s else "sin filas")

print("\nEjemplo DATA (Blank NAME found, reciente):")
s2 = cur.execute(
    "SELECT TOP 1 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP=1750 AND PROCESSING_ERROR=12 AND ERROR_MESSAGE LIKE '%Blank NAME found%' "
    "ORDER BY ID DESC"
).fetchone()
print(s2[0] if s2 else "sin filas")

conn.close()

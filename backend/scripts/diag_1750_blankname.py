import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, timeout=60)
cur = conn.cursor()

r = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP=1750 AND PROCESSING_ERROR=12 AND ERROR_MESSAGE LIKE '%Blank NAME found%'"
).fetchone()[0]
print(f"Filas con 'Blank NAME found' (cualquier variante): {r}")

r2 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP=1750 AND PROCESSING_ERROR=12 AND ERROR_MESSAGE NOT LIKE '%Blank NAME found%'"
).fetchone()[0]
print(f"Filas SOLO con AXIS1 PEAK CURRENT sin mapear (sin Blank NAME): {r2}")

conn.close()

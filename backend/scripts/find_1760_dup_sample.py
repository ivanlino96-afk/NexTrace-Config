import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

cur.execute(
    "SELECT TOP 3 ID, PROCESSING_ERROR, StationID, Serial, DATA "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1760 "
    "AND CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA) + 1) > 0 "
    "ORDER BY ID"
)
rows = cur.fetchall()
print(f"filas con PEAK FORCE duplicado (aun sin corregir): {len(rows)} (de muestra top3)")
for r in rows:
    print(f"\nID={r.ID} PROCESSING_ERROR={r.PROCESSING_ERROR} StationID={r.StationID} Serial={r.Serial}")
    print(f"DATA={r.DATA}")

n = cur.execute(
    "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1760 "
    "AND CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA) + 1) > 0"
).fetchone()
print(f"\nTOTAL filas StationOP=1760 con 'PEAK FORCE' duplicado (cualquier PROCESSING_ERROR): {n.n}")

conn.close()

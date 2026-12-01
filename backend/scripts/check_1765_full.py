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
print("=== StationOP=1765 - breakdown completo ===")
rows = cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 GROUP BY PROCESSING_ERROR ORDER BY PROCESSING_ERROR"
).fetchall()
for r in rows:
    print(f"  error={r[0]}: {r[1]}")

print("\nERROR_MESSAGE distintos donde error NOT IN (0) and error IS NOT NULL:")
msgs = cur.execute(
    "SELECT PROCESSING_ERROR, ERROR_MESSAGE, COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR NOT IN (0) AND PROCESSING_ERROR IS NOT NULL "
    "GROUP BY PROCESSING_ERROR, ERROR_MESSAGE ORDER BY COUNT(*) DESC"
).fetchall()
for m in msgs[:20]:
    print(f"  [{m[0]}] {m[1]}  (x{m[2]})")
conn.close()

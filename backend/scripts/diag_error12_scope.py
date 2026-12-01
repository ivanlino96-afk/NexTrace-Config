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

total12 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12"
).fetchone()[0]
print(f"TOTAL StationOP=1770 PROCESSING_ERROR=12 (cualquier mensaje): {total12}")

print("\n--- DISTINCT ERROR_MESSAGE (top 30 por frecuencia) ---")
for row in cur.execute(
    "SELECT TOP 30 ERROR_MESSAGE, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "GROUP BY ERROR_MESSAGE ORDER BY n DESC"
):
    print(f"[{row.n}x] {row.ERROR_MESSAGE}")

conn.close()

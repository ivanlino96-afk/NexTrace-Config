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

row = cur.execute(
    "SELECT COUNT(*) total, SUM(CASE WHEN PROCESSING_ERROR=0 THEN 1 ELSE 0 END) ok0 "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1770"
).fetchone()
print(f"total={row.total}  ok0={row.ok0}  con_error={row.total - row.ok0}")

print("\n--- distribucion por PROCESSING_ERROR ---")
for r in cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR <> 0 "
    "GROUP BY PROCESSING_ERROR ORDER BY n DESC"
):
    print(f"error={r.PROCESSING_ERROR}  n={r.n}")

conn.close()

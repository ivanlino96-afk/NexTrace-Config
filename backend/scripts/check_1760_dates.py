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
    "SELECT MIN([Timestamp]) AS min_ts, MAX([Timestamp]) AS max_ts, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1760"
).fetchone()
print(f"StationOP=1760 total={row.n} min_ts={row.min_ts} max_ts={row.max_ts}")

print("\n--- Distribucion por año/mes (top 15 mas recientes) ---")
for r in cur.execute(
    "SELECT TOP 15 YEAR([Timestamp]) AS y, MONTH([Timestamp]) AS m, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1760 "
    "GROUP BY YEAR([Timestamp]), MONTH([Timestamp]) ORDER BY y DESC, m DESC"
):
    print(f"{r.y}-{r.m:02d}  n={r.n}")

conn.close()

import time
import pyodbc

conn = pyodbc.connect(
    "DRIVER={ODBC Driver 17 for SQL Server};SERVER=10.221.19.106;DATABASE=NexTrace_CD6;UID=nexTrace_Config;PWD=admin;",
    timeout=30,
)
cur = conn.cursor()
t0 = time.time()
cur.execute(
    """
    SELECT ISNULL(ERROR_MESSAGE,'') AS Message, COUNT(*) AS Records
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = ? AND PROCESSING_ERROR = ?
    GROUP BY ISNULL(ERROR_MESSAGE,'')
    ORDER BY COUNT(*) DESC
    OPTION (MAXDOP 4)
    """,
    1755, 12,
)
rows = cur.fetchall()
t = time.time() - t0
print(f"{t:.3f}s, {len(rows)} grupos")
for r in rows[:10]:
    print(f"  {r[1]:>8}  {r[0][:90]}")
conn.close()

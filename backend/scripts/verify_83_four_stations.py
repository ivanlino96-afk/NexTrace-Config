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

for station in [1755, 1760, 1765, 1770]:
    print(f"=== StationOP={station} ===")
    rows = cur.execute(
        "SELECT PROCESSING_ERROR, COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP = ? GROUP BY PROCESSING_ERROR ORDER BY PROCESSING_ERROR",
        station,
    ).fetchall()
    for r in rows:
        print(f"  error={r[0]}: {r[1]}")
conn.close()

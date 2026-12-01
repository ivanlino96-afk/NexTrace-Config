import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, autocommit=True, timeout=60)
cur = conn.cursor()

row = cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 GROUP BY PROCESSING_ERROR ORDER BY n DESC"
).fetchall()
for r in row:
    print(r.PROCESSING_ERROR, r.n)

conn.close()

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

n = cur.execute(
    "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1760 AND PROCESSING_ERROR = 83"
).fetchone()
print(f"count = {n.n}")

cur.execute(
    "SELECT TOP 3 ID, StationID, Serial, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1760 AND PROCESSING_ERROR = 83 ORDER BY ID"
)
rows = cur.fetchall()
print(f"rows fetched = {len(rows)}")
for r in rows:
    print(f"ID={r.ID} StationID={r.StationID} Serial={r.Serial}")
    print(f"DATA={r.DATA}")

conn.close()

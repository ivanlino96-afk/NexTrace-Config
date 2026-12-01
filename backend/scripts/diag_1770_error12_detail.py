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

print("--- distinct ERROR_MESSAGE para error=12 (top 10) ---")
for r in cur.execute(
    "SELECT TOP 10 ERROR_MESSAGE, COUNT(*) n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "GROUP BY ERROR_MESSAGE ORDER BY n DESC"
):
    print(f"[{r.n}x] {r.ERROR_MESSAGE}")

print("\n--- rango timestamp / id error=12 ---")
row = cur.execute(
    "SELECT MIN(ID) minid, MAX(ID) maxid, MIN(Timestamp) mints, MAX(Timestamp) maxts "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1770 AND PROCESSING_ERROR = 12"
).fetchone()
print(f"ID: {row.minid}-{row.maxid}  Timestamp: {row.mints} - {row.maxts}")

print("\n--- muestra DATA (2 filas) ---")
for r in cur.execute(
    "SELECT TOP 2 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 ORDER BY ID DESC"
):
    print(f"\nID={r.ID}")
    print(f"DATA={r.DATA}")

print("\n--- error=60 muestra ---")
for r in cur.execute(
    "SELECT TOP 3 ID, ERROR_MESSAGE, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 60"
):
    print(f"\nID={r.ID}")
    print(f"ERROR_MESSAGE={r.ERROR_MESSAGE}")
    print(f"DATA={r.DATA[:300]}")

conn.close()

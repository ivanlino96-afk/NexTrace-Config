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

print("--- _TA_Parameter actuales ---")
for r in cur.execute("SELECT dbo._TA_Parameter('Check_duplicates',0) AS v"):
    print("Check_duplicates:", r.v)
for r in cur.execute("SELECT dbo._TA_Parameter('Check_duplicates_action','') AS v"):
    print("Check_duplicates_action:", r.v)

print()
print("--- scope: error12 en 1770, cuantos tienen PEAK FORCE duplicado en DATA ---")
row = cur.execute(
    "SELECT COUNT(*) AS total, "
    "SUM(CASE WHEN CHARINDEX(',PEAK FORCE,', DATA, CHARINDEX(',PEAK FORCE,', DATA)+1) > 0 THEN 1 ELSE 0 END) AS con_dup_peak "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=1770 AND PROCESSING_ERROR=12"
).fetchone()
print("total:", row.total, "con PEAK FORCE duplicado:", row.con_dup_peak)

conn.close()

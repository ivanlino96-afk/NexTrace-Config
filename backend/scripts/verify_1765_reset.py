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
    "SELECT "
    "SUM(CASE WHEN PROCESSING_ERROR = 83 THEN 1 ELSE 0 END) AS aun_error83, "
    "SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) AS pendiente_reproceso, "
    "COUNT(*) AS total "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1765"
).fetchone()
print(f"aun_error83={row.aun_error83}  pendiente_reproceso={row.pendiente_reproceso}  total={row.total}")
conn.close()

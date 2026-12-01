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

print("--- Estado actual de filas puntuales ya corregidas en DATA ---")
for row in cur.execute(
    "SELECT ID, PROCESSING_ERROR, ERROR_MESSAGE, "
    "CASE WHEN DATA LIKE '%HEAT SP 2%' THEN 1 ELSE 0 END AS tiene_fix "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID IN (225867, 225868, 225871)"
):
    print(dict(zip([c[0] for c in cur.description], row)))

print("\n--- Distribucion de PROCESSING_ERROR para StationOP=1765 ---")
for row in cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 GROUP BY PROCESSING_ERROR ORDER BY n DESC"
):
    print(f"PROCESSING_ERROR={row.PROCESSING_ERROR}  n={row.n}")

conn.close()

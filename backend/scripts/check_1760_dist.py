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

print("--- Distribucion PROCESSING_ERROR actual StationOP=1760 ---")
for row in cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1760 GROUP BY PROCESSING_ERROR ORDER BY n DESC"
):
    print(f"PROCESSING_ERROR={row.PROCESSING_ERROR}  n={row.n}")

print("\n--- Re-chequeo global (todos los StationOP con 'specified more than once') ---")
for row in cur.execute(
    "SELECT StationOP, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE PROCESSING_ERROR = 83 AND ERROR_MESSAGE LIKE '%specified more than once%' "
    "GROUP BY StationOP ORDER BY n DESC"
):
    print(f"StationOP={row.StationOP}  n={row.n}")

conn.close()

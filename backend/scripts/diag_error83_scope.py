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

print("--- 1765: filas con HEAT SP + HEAT TIME duplicados (patron exacto) ---")
for row in cur.execute(
    "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0 "
    "AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0"
):
    print(f"n = {row.n}")

print("\n--- TODOS los StationOP con error 83 'specified more than once' (alcance real del problema) ---")
for row in cur.execute(
    "SELECT StationOP, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE PROCESSING_ERROR = 83 AND ERROR_MESSAGE LIKE '%specified more than once%' "
    "GROUP BY StationOP ORDER BY n DESC"
):
    print(f"StationOP={row.StationOP}  n={row.n}")

print("\n--- Muestra de ERROR_MESSAGE por StationOP (para ver si son mismas columnas o distintas) ---")
for row in cur.execute(
    "SELECT StationOP, ERROR_MESSAGE, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE PROCESSING_ERROR = 83 AND ERROR_MESSAGE LIKE '%specified more than once%' "
    "GROUP BY StationOP, ERROR_MESSAGE ORDER BY StationOP, n DESC"
):
    print(f"StationOP={row.StationOP}  n={row.n}  MSG={row.ERROR_MESSAGE}")

conn.close()

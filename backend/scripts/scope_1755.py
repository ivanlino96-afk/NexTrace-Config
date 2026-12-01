import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1755

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

total = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?",
    STATION_OP,
).fetchone()[0]
print(f"Total filas StationOP=1755: {total}")

heat_sp_dup = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"Filas con HEAT SP duplicado (cualquier PROCESSING_ERROR): {heat_sp_dup}")

heat_time_dup = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"Filas con HEAT TIME duplicado (cualquier PROCESSING_ERROR): {heat_time_dup}")

row = cur.execute(
    "SELECT MIN([Timestamp]) AS min_ts, MAX([Timestamp]) AS max_ts "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?",
    STATION_OP,
).fetchone()
print(f"Rango fechas: {row.min_ts} a {row.max_ts}")

conn.close()

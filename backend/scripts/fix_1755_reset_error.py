import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1755

conn = pyodbc.connect(conn_str, autocommit=False, timeout=30)
cur = conn.cursor()

before = cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR IN (83,60) GROUP BY PROCESSING_ERROR",
    STATION_OP,
).fetchall()
target = sum(r[1] for r in before)
print(f"ANTES (83/60): {before} total={target}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = ? AND PROCESSING_ERROR IN (83, 60)",
    STATION_OP,
)
n = cur.rowcount
print(f"UPDATE ejecutado: {n} filas")

if n == target:
    conn.commit()
    print(f"COMMIT realizado: {n}/{target} reseteadas.")
else:
    conn.rollback()
    print(f"ROLLBACK - mismatch n={n} target={target}")

conn.close()

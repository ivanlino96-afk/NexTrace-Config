import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1760

conn = pyodbc.connect(conn_str, autocommit=False, timeout=60)
cur = conn.cursor()

before = cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
    "GROUP BY PROCESSING_ERROR ORDER BY PROCESSING_ERROR",
    STATION_OP,
).fetchall()
print("ANTES - distribucion PROCESSING_ERROR:")
for r in before:
    print(f"  {r.PROCESSING_ERROR} -> {r.n}")

target = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR IN (83, 60)",
    STATION_OP,
).fetchone()[0]
print(f"\nFilas objetivo (PROCESSING_ERROR 83 o 60): {target}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = ? AND PROCESSING_ERROR IN (83, 60)",
    STATION_OP,
)
n = cur.rowcount
print(f"UPDATE ejecutado: {n} filas reseteadas")

if n == target:
    conn.commit()
    print(f"\n>>> COMMIT realizado: {n}/{target} reseteadas.")
else:
    conn.rollback()
    print(f"\n>>> ROLLBACK - mismatch: target={target} n={n}")

conn.close()

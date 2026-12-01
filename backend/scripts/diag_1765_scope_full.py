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
    "SUM(CASE WHEN PROCESSING_ERROR = 83 THEN 1 ELSE 0 END) AS error83, "
    "SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) AS ok0, "
    "COUNT(*) AS total "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1765"
).fetchone()
print(f"error83={row.error83}  ok0={row.ok0}  total={row.total}")

print("\n--- de las error83 actuales, cuantas tienen HEAT SP/HEAT TIME duplicado (patron de ayer) ---")
r = cur.execute(
    "SELECT COUNT(*) n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0"
).fetchone()
print(f"con HEAT SP duplicado: {r.n}")

print("\n--- distribucion anual de las error83 actuales ---")
for r in cur.execute(
    "SELECT YEAR(Timestamp) yr, COUNT(*) n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "GROUP BY YEAR(Timestamp) ORDER BY yr"
):
    print(f"{r.yr}: {r.n}")

conn.close()

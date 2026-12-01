import pyodbc
conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, timeout=60)
cur = conn.cursor()

r = cur.execute(
    "SELECT COUNT(*), MIN(Timestamp), MAX(Timestamp) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP=1765 AND PROCESSING_ERROR=83"
).fetchone()
print(f"Total error=83: {r[0]}  rango fechas: {r[1]} a {r[2]}")

s = cur.execute(
    "SELECT TOP 1 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP=1765 AND PROCESSING_ERROR=83 ORDER BY ID DESC"
).fetchone()
print(f"\nEjemplo DATA:\n{s[0]}")

# contar duplicados HEAT SP / HEAT TIME en estas filas
for header in ['HEAT SP', 'HEAT TIME']:
    tok = f",{header},"
    n = cur.execute(
        f"SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        f"WHERE StationOP=1765 AND PROCESSING_ERROR=83 "
        f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0"
    ).fetchone()[0]
    print(f"Filas con '{header}' duplicado: {n}")

conn.close()

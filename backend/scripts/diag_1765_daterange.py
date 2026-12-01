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
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 12"
).fetchone()
print(f"Total filas: {r[0]}  rango fechas: {r[1]} a {r[2]}")

# confirmar que TODAS tienen ambos headers faltantes (no solo la muestra)
tok1 = ",PRESS A PHA ANG,"
tok2 = ",PRESS B PHA ANG,"
both = cur.execute(
    f"SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=1765 AND PROCESSING_ERROR=12 "
    f"AND DATA LIKE '%{tok1}%' AND DATA LIKE '%{tok2}%'"
).fetchone()[0]
print(f"Filas con AMBOS headers sin mapear: {both} / {r[0]}")

only1 = cur.execute(
    f"SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=1765 AND PROCESSING_ERROR=12 "
    f"AND DATA LIKE '%{tok1}%' AND DATA NOT LIKE '%{tok2}%'"
).fetchone()[0]
print(f"Filas solo con PRESS A PHA ANG: {only1}")

only2 = cur.execute(
    f"SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=1765 AND PROCESSING_ERROR=12 "
    f"AND DATA NOT LIKE '%{tok1}%' AND DATA LIKE '%{tok2}%'"
).fetchone()[0]
print(f"Filas solo con PRESS B PHA ANG: {only2}")

# ejemplo de DATA completo para ver posicion
sample = cur.execute(
    "SELECT TOP 1 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=1765 AND PROCESSING_ERROR=12 ORDER BY ID DESC"
).fetchone()
print(f"\nEjemplo DATA (reciente):\n{sample[0]}")

conn.close()

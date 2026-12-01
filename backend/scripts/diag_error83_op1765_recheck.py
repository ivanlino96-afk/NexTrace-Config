"""
Solo lectura. Re-chequeo del estado actual de PROCESSING_ERROR=83 en StationOP=1765,
un dia despues del fix aplicado el 2026-11-20 (rename HEAT SP/HEAT TIME duplicado + reset a 0).
Objetivo: confirmar si son filas NUEVAS (el importador sigue generando el duplicado)
o si el fix de ayer no se aplico/persistio.
"""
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

total = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83"
).fetchone()
print(f"TOTAL error83 ahora: {total[0]}")

print("\n--- Rango de Timestamp / ID de las filas en error83 (son nuevas?) ---")
row = cur.execute(
    "SELECT MIN(ID) minid, MAX(ID) maxid, MIN(Timestamp) mints, MAX(Timestamp) maxts "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83"
).fetchone()
print(f"ID range: {row.minid} - {row.maxid}")
print(f"Timestamp range: {row.mints} - {row.maxts}")

print("\n--- Muestra DATA (ver si el duplicado HEAT SP/HEAT TIME volvio) ---")
for r in cur.execute(
    "SELECT TOP 3 ID, Timestamp, DATA, ERROR_MESSAGE "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "ORDER BY ID DESC"
):
    print(f"\nID={r.ID} Timestamp={r.Timestamp}")
    print(f"ERROR_MESSAGE={r.ERROR_MESSAGE}")
    print(f"DATA={r.DATA}")

print("\n--- Distinct ERROR_MESSAGE ahora ---")
for r in cur.execute(
    "SELECT ERROR_MESSAGE, COUNT(*) n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "GROUP BY ERROR_MESSAGE ORDER BY n DESC"
):
    print(f"[{r.n}x] {r.ERROR_MESSAGE}")

conn.close()

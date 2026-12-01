"""
Autorizado explicitamente por el usuario (2026-11-20): conexion directa a
10.221.19.106 / NexTrace_CD6 para correr @Debug=1 en _TA_PARSE_RESULTS_NHC
sobre StationOP=1750 (SD802213X01), que esta "stalled" en el drain manual
(3 batches seguidos sin mover ninguna fila del bucket PROCESSING_ERROR=0).
Script de un solo uso, no parte de la app.
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1750

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

before = cur.execute(
    "SELECT COUNT(*), SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?",
    STATION_OP,
).fetchone()
print(f"BEFORE total={before[0]} pending={before[1]}")

cur.execute(f"EXEC dbo._TA_PARSE_RESULTS_NHC @TOP = 10, @StatOP = {STATION_OP}, @Debug = 1;")

while True:
    if cur.description:
        try:
            rows = cur.fetchall()
            cols = [c[0] for c in cur.description]
            print("RESULTSET", cols)
            for r in rows:
                print(" ", tuple(r))
        except Exception as e:
            print("fetch error:", e)
    for m in getattr(cur, "messages", []) or []:
        print("MSG:", m)
    try:
        if not cur.nextset():
            break
    except Exception as e:
        print("nextset error:", e)
        break

after = cur.execute(
    "SELECT COUNT(*), SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?",
    STATION_OP,
).fetchone()
print(f"AFTER  total={after[0]} pending={after[1]}")

conn.close()

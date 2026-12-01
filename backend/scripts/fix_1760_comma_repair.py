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
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND DATA LIKE '%PEAK FORCE 2[0-9]%'",
    STATION_OP,
).fetchone()
print(f"ANTES - filas con coma faltante (PEAK FORCE 2 pegado a digito): {before[0]}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = REPLACE(DATA, 'PEAK FORCE 2', 'PEAK FORCE 2,') "
    "WHERE StationOP = ? AND DATA LIKE '%PEAK FORCE 2[0-9]%'",
    STATION_OP,
)
n1 = cur.rowcount
print(f"UPDATE ejecutado: {n1} filas")

remaining = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND DATA LIKE '%PEAK FORCE 2[0-9]%'",
    STATION_OP,
).fetchone()
print(f"DESPUES - filas con coma faltante restantes: {remaining[0]}")

print("\n--- MUESTRA post-fix (top 3) ---")
for row in cur.execute(
    "SELECT TOP 3 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND DATA LIKE '%PEAK FORCE 2,%' ORDER BY ID",
    STATION_OP,
):
    print(f"ID={row.ID} DATA={row.DATA}")

if n1 == before[0] and remaining[0] == 0:
    conn.commit()
    print(f"\n>>> COMMIT realizado: {n1} filas corregidas, 0 restantes.")
else:
    conn.rollback()
    print(f"\n>>> ROLLBACK - mismatch: before={before[0]} n1={n1} remaining={remaining[0]}")

conn.close()

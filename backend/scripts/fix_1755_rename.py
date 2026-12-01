import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1755

conn = pyodbc.connect(conn_str, autocommit=False, timeout=60)
cur = conn.cursor()

before_sp = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
before_time = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"ANTES - HEAT SP duplicado: {before_sp} | HEAT TIME duplicado: {before_time}")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) + 1, 7, 'HEAT SP 2') "
    "WHERE StationOP = ? "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
)
n1 = cur.rowcount
print(f"UPDATE HEAT SP ejecutado: {n1} filas")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) + 1, 9, 'HEAT TIME 2') "
    "WHERE StationOP = ? "
    "AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0",
    STATION_OP,
)
n2 = cur.rowcount
print(f"UPDATE HEAT TIME ejecutado: {n2} filas")

remaining_sp = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
remaining_time = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0",
    STATION_OP,
).fetchone()[0]
print(f"DESPUES - HEAT SP duplicado restante: {remaining_sp} | HEAT TIME duplicado restante: {remaining_time}")

print("\n--- MUESTRA post-fix (top 3, verificar comas intactas) ---")
for row in cur.execute(
    "SELECT TOP 3 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND DATA LIKE '%HEAT SP 2,%' AND DATA LIKE '%HEAT TIME 2,%' ORDER BY ID",
    STATION_OP,
):
    print(f"ID={row.ID} DATA={row.DATA}")

if n1 == before_sp and n2 == before_time and remaining_sp == 0 and remaining_time == 0:
    conn.commit()
    print(f"\n>>> COMMIT realizado: HEAT SP {n1}, HEAT TIME {n2}, 0 duplicados restantes.")
else:
    conn.rollback()
    print(f"\n>>> ROLLBACK - mismatch: before_sp={before_sp} n1={n1} remaining_sp={remaining_sp} | before_time={before_time} n2={n2} remaining_time={remaining_time}")

conn.close()

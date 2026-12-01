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

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) + 1, 7, 'HEAT SP 2') "
    "WHERE StationOP = ? "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0",
    STATION_OP,
)
n1 = cur.rowcount

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) + 1, 9, 'HEAT TIME 2') "
    "WHERE StationOP = ? "
    "AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0",
    STATION_OP,
)
n2 = cur.rowcount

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

print(f"UPDATE HEAT SP: {n1} filas | UPDATE HEAT TIME: {n2} filas")
print(f"remaining_sp={remaining_sp} remaining_time={remaining_time}")

print("\n--- MUESTRA post-fix (top 3) ---")
for row in cur.execute(
    "SELECT TOP 3 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND DATA LIKE '%HEAT SP 2%' AND DATA LIKE '%HEAT TIME 2%' ORDER BY ID",
    STATION_OP,
):
    print(f"ID={row.ID} DATA={row.DATA}")

if remaining_sp == 0 and remaining_time == 0 and n1 > 0 and n2 > 0:
    conn.commit()
    print(f"\nCOMMIT realizado: HEAT SP {n1} filas, HEAT TIME {n2} filas renombradas. 0 duplicados restantes.")
else:
    conn.rollback()
    print(f"\nROLLBACK - no se cumple criterio remaining==0")

conn.close()

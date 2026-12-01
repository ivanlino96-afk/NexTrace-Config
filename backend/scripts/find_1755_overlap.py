import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1755

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

print("--- Filas donde HEAT SP y HEAT TIME quedan adyacentes (sin valor entremedio) ---")
for pat in [",HEAT SP,HEAT TIME,", ",HEAT TIME,HEAT SP,"]:
    print(f"\npatron: {pat}")
    for row in cur.execute(
        "SELECT ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP = ? AND DATA LIKE ?",
        STATION_OP, f"%{pat}%",
    ):
        print(f"ID={row.ID}")
        print(f"  DATA={row.DATA}")

print("\n--- Totales actuales (post-rollback, deberian ser iguales a antes del intento) ---")
r = cur.execute(
    "SELECT "
    "SUM(CASE WHEN CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0 THEN 1 ELSE 0 END) AS sp_dup, "
    "SUM(CASE WHEN CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0 THEN 1 ELSE 0 END) AS time_dup "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?",
    STATION_OP,
).fetchone()
print(f"sp_dup={r.sp_dup} time_dup={r.time_dup}")

conn.close()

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

print("--- HEAT SP ocurrencias NOT IN (0,2) ---")
for row in cur.execute(
    "SELECT ID, (LEN(DATA) - LEN(REPLACE(DATA, ',HEAT SP,', ''))) / 8 AS n_sp "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
    "AND (LEN(DATA) - LEN(REPLACE(DATA, ',HEAT SP,', ''))) / 8 NOT IN (0,2)",
    STATION_OP,
):
    print(f"ID={row.ID} n_sp={row.n_sp}")

print("\n--- HEAT TIME ocurrencias NOT IN (0,2) ---")
for row in cur.execute(
    "SELECT ID, (LEN(DATA) - LEN(REPLACE(DATA, ',HEAT TIME,', ''))) / 10 AS n_time "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
    "AND (LEN(DATA) - LEN(REPLACE(DATA, ',HEAT TIME,', ''))) / 10 NOT IN (0,2)",
    STATION_OP,
):
    print(f"ID={row.ID} n_time={row.n_time}")

print("\n--- Filas con HEAT SP dup (n=2) pero HEAT TIME NO dup (n!=2), o viceversa ---")
for row in cur.execute(
    "SELECT ID, "
    "(LEN(DATA) - LEN(REPLACE(DATA, ',HEAT SP,', ''))) / 8 AS n_sp, "
    "(LEN(DATA) - LEN(REPLACE(DATA, ',HEAT TIME,', ''))) / 10 AS n_time, DATA "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
    "AND (LEN(DATA) - LEN(REPLACE(DATA, ',HEAT SP,', ''))) / 8 <> "
    "(LEN(DATA) - LEN(REPLACE(DATA, ',HEAT TIME,', ''))) / 10",
    STATION_OP,
):
    print(f"ID={row.ID} n_sp={row.n_sp} n_time={row.n_time}")
    print(f"  DATA={row.DATA}")

conn.close()

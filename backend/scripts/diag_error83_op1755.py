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

lineop = cur.execute("SELECT dbo._TA_GetLineOp(?)", STATION_OP).fetchone()[0]
print(f"StationOP={STATION_OP} LineOpId={lineop}")

print("\n--- TA_LINE_OPERATION_MAPPING completo ---")
for row in cur.execute(
    "SELECT ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION "
    "FROM dbo.TA_LINE_OPERATION_MAPPING WITH (NOLOCK) "
    "WHERE LINE_OPERATION = ? AND DELETED = 0 ORDER BY NAME_IN_TABLE",
    lineop,
):
    print(f"({row.ID}, '{row.NAME_IN_HEADER}', '{row.NAME_IN_TABLE}', '{row.DISPLAY_NAME}', pos={row.POSITION})")

dist = cur.execute(
    "SELECT PROCESSING_ERROR, COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? GROUP BY PROCESSING_ERROR ORDER BY PROCESSING_ERROR",
    STATION_OP,
).fetchall()
print("\n--- Distribucion PROCESSING_ERROR ---")
for r in dist:
    print(f"  {r.PROCESSING_ERROR} -> {r.n}")

print("\n--- Sample ERROR_MESSAGE (error83) ---")
for row in cur.execute(
    "SELECT TOP 3 ID, ERROR_MESSAGE, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 ORDER BY ID",
    STATION_OP,
):
    print(f"\nID={row.ID}")
    print(f"ERROR_MESSAGE={row.ERROR_MESSAGE}")
    print(f"DATA={row.DATA}")

conn.close()

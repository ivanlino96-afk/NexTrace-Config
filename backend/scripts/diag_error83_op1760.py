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

STATION_OP = 1760

row = cur.execute("SELECT dbo._TA_GetLineOp(?) AS LineOpId", STATION_OP).fetchone()
line_op_id = row.LineOpId
print(f"LineOpId = {line_op_id}")

print("\n--- TA_LINE_OPERATION_MAPPING completo para este LineOpId ---")
for r in cur.execute(
    "SELECT ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION "
    "FROM dbo.TA_LINE_OPERATION_MAPPING WITH (NOLOCK) "
    "WHERE LINE_OPERATION = ? ORDER BY NAME_IN_TABLE", line_op_id
):
    print((r.ID, r.NAME_IN_HEADER, r.NAME_IN_TABLE, r.DISPLAY_NAME, r.POSITION))

print("\n--- Fila especifica mapeada a NAME_IN_TABLE='003' ---")
for r in cur.execute(
    "SELECT ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME "
    "FROM dbo.TA_LINE_OPERATION_MAPPING WITH (NOLOCK) "
    "WHERE LINE_OPERATION = ? AND NAME_IN_TABLE = '003'", line_op_id
):
    print((r.ID, r.NAME_IN_HEADER, r.NAME_IN_TABLE, r.DISPLAY_NAME))

print("\n--- Sample DATA (top 3, registros error83) ---")
for r in cur.execute(
    "SELECT TOP 3 ID, StationID, Serial, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 83 ORDER BY ID", STATION_OP
):
    print(f"\nID={r.ID} StationID={r.StationID} Serial={r.Serial}")
    print(f"DATA={r.DATA}")

conn.close()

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

rows = cur.execute(
    "SELECT ID, id_GROUP, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, FTC, TYPE, "
    "FTQ_Error, FTQ_ErrorGroup, FTQ_TestOrder, Report, AssemblyName, Numeric, Multiplier, UOMCode, Y_Axis, X_Axis "
    "FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) WHERE id_GROUP = 120 ORDER BY POSITION"
).fetchall()
for r in rows:
    print(r)

conn.close()

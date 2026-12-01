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

print("--- TA_LINE_OPERATION_MAP id_GROUP=121 (completo) ---")
for r in cur.execute(
    "SELECT NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, TYPE "
    "FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) WHERE id_GROUP = 121 ORDER BY POSITION"
):
    print(r.NAME_IN_HEADER, r.NAME_IN_TABLE, r.DISPLAY_NAME, r.POSITION, r.TYPE)

conn.close()

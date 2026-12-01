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

row = cur.execute("SELECT OBJECT_DEFINITION(OBJECT_ID('dbo._TA_CreateMapping')) AS def").fetchone()
d = row.def_ if hasattr(row, 'def_') else row[0]
print(len(d) if d else 0, "caracteres")
print(d)
conn.close()

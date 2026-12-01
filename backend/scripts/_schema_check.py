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
for tbl in ['TA_LINE_GROUP', 'TA_LINE_OPERATION']:
    print(f"=== {tbl} ===")
    cols = cur.execute(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ?", tbl
    ).fetchall()
    print([c[0] for c in cols])
conn.close()

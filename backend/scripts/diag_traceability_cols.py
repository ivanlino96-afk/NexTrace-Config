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

for t in ["_TRACEABILITY", "_TRACEABILITY_EXT"]:
    print(f"--- columnas de {t} (Data0xx) ---")
    for r in cur.execute(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
        f"WHERE TABLE_NAME = '{t}' AND COLUMN_NAME LIKE 'Data%' ORDER BY ORDINAL_POSITION"
    ):
        print(r.COLUMN_NAME)
    print()

conn.close()

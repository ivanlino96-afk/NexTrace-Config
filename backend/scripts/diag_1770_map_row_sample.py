import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, autocommit=True, timeout=60)
cur = conn.cursor()

cols = [r.COLUMN_NAME for r in cur.execute(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
    "WHERE TABLE_NAME='TA_LINE_OPERATION_MAP' ORDER BY ORDINAL_POSITION"
)]
print("COLUMNS:", cols)

print()
row = cur.execute(
    "SELECT * FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
    "WHERE id_GROUP=121 AND NAME_IN_TABLE='012'"
).fetchone()
print("Sample row (UL TIME, pos 12):")
for c, v in zip(cols, row):
    print(f"  {c} = {v!r}")

conn.close()

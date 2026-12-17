import sys
import pyodbc

db_name = sys.argv[1] if len(sys.argv) > 1 else "NexTrace_CD6"

conn = pyodbc.connect(
    f"DRIVER={{ODBC Driver 17 for SQL Server}};SERVER=10.221.19.106;DATABASE={db_name};UID=nexTrace_Config;PWD=admin;",
    timeout=30,
    autocommit=True,
)
cur = conn.cursor()

with open("backend/sql/nextrace_buffer_stationop_timestamp_index.sql", "r", encoding="utf-8") as f:
    script = f.read()

cur.execute(script)

cur.execute("""
    SELECT i.name, i.type_desc
    FROM sys.indexes i WITH (NOLOCK)
    WHERE i.object_id = OBJECT_ID(N'dbo.TA_BUFFER_TABLE') AND i.name = N'IX_TA_BUF_StationOP_Timestamp_ProcError'
""")
row = cur.fetchone()
print(f"Index: {row.name} ({row.type_desc})" if row else "Index NOT found after apply")

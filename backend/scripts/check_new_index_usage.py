import sys
import pyodbc

db_name = sys.argv[1] if len(sys.argv) > 1 else "NexTrace_CD6"

conn = pyodbc.connect(
    f"DRIVER={{ODBC Driver 17 for SQL Server}};SERVER=10.221.19.106;DATABASE={db_name};UID=nexTrace_Config;PWD=admin;",
    timeout=30,
)
cur = conn.cursor()
cur.execute("""
    SELECT i.name AS IndexName, s.user_seeks, s.user_scans, s.user_lookups, s.last_user_seek, s.last_user_scan
    FROM sys.dm_db_index_usage_stats s
    JOIN sys.indexes i ON i.object_id = s.object_id AND i.index_id = s.index_id
    WHERE s.database_id = DB_ID() AND i.object_id = OBJECT_ID(N'dbo.TA_BUFFER_TABLE')
      AND i.name IN (
        N'IX_TA_BUF_StationOP_Timestamp_Data',
        N'IX_TA_BUF_StationOP_Timestamp_ProcError',
        N'IX_TA_BUF_StationOP_StationID_ProcError',
        N'PK_TA_BUFFER_TABLE'
      )
    ORDER BY i.name
""")
print(f"--- {db_name} ---")
for r in cur.fetchall():
    print(f"{r.IndexName:45s} seeks={r.user_seeks:<8} scans={r.user_scans:<6} lookups={r.user_lookups:<6} last_seek={r.last_user_seek} last_scan={r.last_user_scan}")

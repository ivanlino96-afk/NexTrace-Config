"""
Autorizado explicitamente por el usuario (2026-11-22): verificar el SP
modificado ejecutandolo con @Input_Debug=1 (solo PRINT/SELECT, no INSERT,
no escribe LastRecID) para confirmar que ahora salta filas con Serial NULL
en vez de abortar. Script de un solo uso, no parte de la app.
"""
import pyodbc

HOST = "10.221.19.106"
UID = "nexTrace_Config"
PWD = "admin"

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    f"SERVER={HOST};DATABASE=NexTrace;UID={UID};PWD={PWD};"
)
conn = pyodbc.connect(conn_str, autocommit=True, timeout=60)
cur = conn.cursor()
cur.execute("SET NOCOUNT ON; EXEC dbo.sp_Pre_Proc_Pull_Recs_By_RecID @Input_RecordPullGroupsID = 31, @Input_Debug = 1")

while True:
    try:
        cols = [c[0] for c in cur.description] if cur.description else None
        if cols:
            rows = cur.fetchall()
            for r in rows:
                print(dict(zip(cols, r)))
    except pyodbc.ProgrammingError:
        pass
    if not cur.nextset():
        break

conn.close()

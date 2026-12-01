"""
Autorizado explicitamente por el usuario (2026-11-22): aplicar ALTER PROCEDURE
a dbo.sp_Pre_Proc_Pull_Recs_By_RecID en NexTrace (prod) para que filas con
Serial NULL/vacio se salten en vez de abortar el batch completo (bug que
bloqueaba RecordPullGroups.ID=31 desde 2020). SP original respaldado en
scripts/sp_backups/. Script de un solo uso, no parte de la app.
"""
import pyodbc

HOST = "10.221.19.106"
UID = "nexTrace_Config"
PWD = "admin"

with open("Pre_Proc_Pull_Recs_By_RecID.sql", "r", encoding="utf-8") as f:
    sql_text = f.read()

batches = [b.strip() for b in sql_text.split("\nGO") if b.strip()]

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    f"SERVER={HOST};DATABASE=NexTrace;UID={UID};PWD={PWD};"
)
conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

for i, batch in enumerate(batches):
    print(f"--- batch {i} ({len(batch)} chars) ---")
    cur.execute(batch)
    print("  OK")

conn.close()
print("\nALTER PROCEDURE aplicado correctamente.")

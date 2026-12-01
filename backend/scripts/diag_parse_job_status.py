"""
Autorizado por el usuario (2026-11-22): SOLO LECTURA, revisar por que el job
de Parse Results (NexTrace_CD6) parece congelado. Lee SQL Agent jobs (msdb),
historial reciente, y backlog actual de TA_BUFFER_TABLE por StationOP.
Script de un solo uso, no parte de la app.
"""
import json
import os
import pyodbc

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "db_config.json")
with open(CONFIG_PATH, "r", encoding="utf-8") as f:
    cfg = json.load(f)

HOST = cfg["host"]
UID = cfg["user"]
PWD = cfg["pass"]
DRIVER = cfg["driver"]


def connect(db):
    conn_str = f"DRIVER={{{DRIVER}}};SERVER={HOST};DATABASE={db};UID={UID};PWD={PWD};"
    return pyodbc.connect(conn_str, autocommit=True, timeout=30)


def print_rows(cur, title):
    print(f"\n=== {title} ===")
    if not cur.description:
        print("  (sin resultado)")
        return
    cols = [c[0] for c in cur.description]
    rows = cur.fetchall()
    if not rows:
        print("  (sin filas)")
    for r in rows:
        print(" ", dict(zip(cols, r)))


msdb = connect("msdb")
cur = msdb.cursor()

cur.execute("""
    SELECT j.job_id, j.name, j.enabled, j.date_modified
    FROM msdb.dbo.sysjobs j
    WHERE j.name LIKE '%Parse%' OR j.name LIKE '%CD6%'
""")
print_rows(cur, "SQL Agent jobs matching Parse/CD6")

cur.execute("""
    SELECT j.name AS job_name, s.step_name, s.command, s.database_name
    FROM msdb.dbo.sysjobs j
    JOIN msdb.dbo.sysjobsteps s ON s.job_id = j.job_id
    WHERE j.name LIKE '%Parse%' OR j.name LIKE '%CD6%'
""")
print_rows(cur, "Job steps")

cur.execute("""
    SELECT TOP 20 j.name AS job_name, h.run_date, h.run_time, h.run_duration,
           h.run_status, h.message
    FROM msdb.dbo.sysjobhistory h
    JOIN msdb.dbo.sysjobs j ON j.job_id = h.job_id
    WHERE (j.name LIKE '%Parse%' OR j.name LIKE '%CD6%') AND h.step_id = 1
    ORDER BY h.instance_id DESC
""")
print_rows(cur, "Last 20 job history entries (step 1)")

msdb.close()

cd6 = connect("NexTrace_CD6")
curm = cd6.cursor()

curm.execute("""
    SELECT StationOP, PROCESSING_ERROR, COUNT(*) AS cnt, MIN([Timestamp]) AS oldest, MAX([Timestamp]) AS newest
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    GROUP BY StationOP, PROCESSING_ERROR
    ORDER BY cnt DESC
""")
print_rows(curm, "TA_BUFFER_TABLE backlog por StationOP/PROCESSING_ERROR (top por cantidad)")

cd6.close()
print("\nFIN")

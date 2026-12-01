"""
Autorizado por el usuario (2026-11-22): SOLO LECTURA. Detalle del job
'NexTrace CD6 - Parse Results' (disabled=0 detectado en diag previo) para
confirmar cuando se desactivo y su ultimo historial de ejecucion/error.
Script de un solo uso, no parte de la app.
"""
import json
import os
import pyodbc

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "db_config.json")
with open(CONFIG_PATH, "r", encoding="utf-8") as f:
    cfg = json.load(f)

conn_str = f"DRIVER={{{cfg['driver']}}};SERVER={cfg['host']};DATABASE=msdb;UID={cfg['user']};PWD={cfg['pass']};"
conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()


def print_rows(cur, title):
    print(f"\n=== {title} ===")
    cols = [c[0] for c in cur.description]
    rows = cur.fetchall()
    if not rows:
        print("  (sin filas)")
    for r in rows:
        print(" ", dict(zip(cols, r)))


JOB_ID = "24B476A0-9E91-450E-B2AB-061A44AC15C2"

cur.execute("""
    SELECT TOP 30 run_date, run_time, step_id, step_name, run_status, run_duration, message
    FROM msdb.dbo.sysjobhistory
    WHERE job_id = ?
    ORDER BY instance_id DESC
""", JOB_ID)
print_rows(cur, "Historial completo (todos los steps) - NexTrace CD6 - Parse Results")

cur.execute("""
    SELECT s.name, s.schedule_id, s.enabled AS schedule_enabled, s.freq_type, s.freq_interval, s.freq_subday_type, s.freq_subday_interval
    FROM msdb.dbo.sysschedules s
    JOIN msdb.dbo.sysjobschedules js ON js.schedule_id = s.schedule_id
    WHERE js.job_id = ?
""", JOB_ID)
print_rows(cur, "Schedules asociados al job")

conn.close()
print("\nFIN")

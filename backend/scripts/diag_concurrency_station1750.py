"""
Autorizado explicitamente por el usuario (2026-11-20): conexion directa a
10.221.19.106 / NexTrace_CD6 usando credenciales de db_config.json, saltando
la API de la app, SOLO LECTURA (sys.dm_exec_requests + msdb.sysjobactivity),
para verificar si el SQL Agent job programado corre concurrente con el
drain manual sobre StationOP=1750 (hipotesis de contencion sin locking hints).
Script de un solo uso, no parte de la app.
"""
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

print("=== Active requests referencing TA_BUFFER_TABLE / _TA_PARSE_RESULTS ===")
cur.execute("""
    SELECT r.session_id, r.status, r.start_time, r.command,
           r.wait_type, r.blocking_session_id, r.total_elapsed_time,
           s.program_name, s.login_name, s.host_name,
           SUBSTRING(t.text, 1, 400) AS sql_text
    FROM sys.dm_exec_requests r
    JOIN sys.dm_exec_sessions s ON s.session_id = r.session_id
    CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) t
    WHERE t.text LIKE '%TA_BUFFER_TABLE%' OR t.text LIKE '%_TA_PARSE_RESULTS%'
""")
rows = cur.fetchall()
if not rows:
    print("  (ninguna request activa referenciando TA_BUFFER_TABLE/_TA_PARSE_RESULTS ahora mismo)")
for r in rows:
    print(" ", tuple(r))

print()
print("=== Sesiones bloqueadas/bloqueantes ahora mismo (cualquier recurso) ===")
cur.execute("""
    SELECT session_id, status, blocking_session_id, wait_type, wait_time, command
    FROM sys.dm_exec_requests
    WHERE blocking_session_id <> 0
""")
rows = cur.fetchall()
if not rows:
    print("  (sin bloqueos activos)")
for r in rows:
    print(" ", tuple(r))

print()
print("=== SQL Agent jobs actualmente en ejecucion (msdb.sysjobactivity) ===")
cur.execute("""
    SELECT j.name, ja.start_execution_date, ja.job_history_id,
           js.step_name
    FROM msdb.dbo.sysjobactivity ja
    JOIN msdb.dbo.sysjobs j ON j.job_id = ja.job_id
    LEFT JOIN msdb.dbo.sysjobsteps js ON js.job_id = ja.job_id AND js.step_id = ja.last_executed_step_id + 1
    WHERE ja.start_execution_date IS NOT NULL
      AND ja.stop_execution_date IS NULL
      AND ja.session_id = (SELECT MAX(session_id) FROM msdb.dbo.syssessions)
""")
rows = cur.fetchall()
if not rows:
    print("  (ningun job corriendo en este momento)")
for r in rows:
    print(" ", tuple(r))

conn.close()

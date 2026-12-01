"""
Autorizado explicitamente por el usuario (2026-11-22): diagnostico SOLO LECTURA
de por que RecordPullGroups.ID=31 (Nextrace_CD6_Shafts) no esta moviendo datos
de la tabla de backup a TA_BUFFER_TABLE, a pesar de que el job (SQL Agent)
deberia estar activo. Script de un solo uso, no parte de la app.
"""
import pyodbc

HOST = "10.221.19.106"
UID = "nexTrace_Config"
PWD = "admin"
GROUP_ID = 31


def connect(db):
    conn_str = (
        "DRIVER={ODBC Driver 17 for SQL Server};"
        f"SERVER={HOST};DATABASE={db};UID={UID};PWD={PWD};"
    )
    return pyodbc.connect(conn_str, autocommit=True, timeout=30)


def print_rows(cur, title):
    print(f"\n=== {title} ===")
    cols = [c[0] for c in cur.description]
    rows = cur.fetchall()
    if not rows:
        print("  (sin filas)")
    for r in rows:
        print(" ", dict(zip(cols, r)))
    return rows


nt = connect("NexTrace")
cur = nt.cursor()

cur.execute("SELECT * FROM [dbo].[RecordPullGroups] WITH (NOLOCK) WHERE ID = ?", GROUP_ID)
group_rows = print_rows(cur, "RecordPullGroups ID=31")
group = dict(zip([c[0] for c in cur.description], group_rows[0])) if group_rows else None

if group:
    cur.execute("SELECT * FROM [dbo].[RecordPullSources] WITH (NOLOCK) WHERE ID = ?", group["SourceID"])
    src_rows = print_rows(cur, f"RecordPullSources ID={group['SourceID']}")
    src = dict(zip([c[0] for c in cur.description], src_rows[0])) if src_rows else None

    cur.execute("SELECT * FROM [dbo].[RecordPullDestinations] WITH (NOLOCK) WHERE ID = ?", group["DestinationID"])
    print_rows(cur, f"RecordPullDestinations ID={group['DestinationID']}")

cur.execute("SELECT * FROM [dbo].[RecordPullStations] WITH (NOLOCK) WHERE RecordPullGroupsID = ?", GROUP_ID)
print_rows(cur, "RecordPullStations (group 31)")

cur.execute("""
    SELECT TOP 20 ID, MSG, TimeStamp, RecordsProcessed, RunTimeSeconds, Error
    FROM [dbo].[RecordPullMessages] WITH (NOLOCK)
    WHERE RecordPullGroupsID = ?
    ORDER BY TimeStamp DESC
""", GROUP_ID)
print_rows(cur, "RecordPullMessages recientes (group 31)")

nt.close()

# --- msdb: find SQL Agent job tied to this group ---
msdb = connect("msdb")
cur2 = msdb.cursor()
cur2.execute("""
    SELECT j.name AS job_name, j.enabled AS job_enabled, j.job_id,
           js.command
    FROM msdb.dbo.sysjobsteps js
    JOIN msdb.dbo.sysjobs j ON j.job_id = js.job_id
    WHERE js.command LIKE ?
""", f"%RecordPullGroupsID = {GROUP_ID}%")
job_rows = cur2.fetchall()
if not job_rows:
    cur2.execute("""
        SELECT j.name AS job_name, j.enabled AS job_enabled, j.job_id,
               js.command
        FROM msdb.dbo.sysjobsteps js
        JOIN msdb.dbo.sysjobs j ON j.job_id = js.job_id
        WHERE js.command LIKE ?
    """, f"%RecordPullGroupsID={GROUP_ID}%")
    job_rows = cur2.fetchall()

print("\n=== msdb.dbo.sysjobs matching group 31 ===")
if not job_rows:
    print("  (NINGUN job de SQL Agent referencia RecordPullGroupsID=31)")
for jr in job_rows:
    print(" ", dict(zip([c[0] for c in cur2.description], jr)))

    job_id = jr[2]
    cur2.execute("""
        SELECT s.name AS schedule_name, s.enabled, s.freq_type, s.freq_subday_type,
               s.freq_subday_interval, s.active_start_time
        FROM msdb.dbo.sysjobschedules js
        JOIN msdb.dbo.sysschedules s ON s.schedule_id = js.schedule_id
        WHERE js.job_id = ?
    """, job_id)
    print_rows(cur2, f"  Schedules para job {jr[0]}")

    cur2.execute("""
        SELECT TOP 10 run_date, run_time, run_status, run_duration, message
        FROM msdb.dbo.sysjobhistory
        WHERE job_id = ? AND step_id = 0
        ORDER BY run_date DESC, run_time DESC
    """, job_id)
    print_rows(cur2, f"  Historial reciente job {jr[0]} (step 0 = resumen)")

cur2.execute("""
    SELECT j.name, ja.start_execution_date, ja.stop_execution_date
    FROM msdb.dbo.sysjobactivity ja
    JOIN msdb.dbo.sysjobs j ON j.job_id = ja.job_id
    WHERE ja.session_id = (SELECT MAX(session_id) FROM msdb.dbo.syssessions)
      AND ja.job_id IN (SELECT job_id FROM msdb.dbo.sysjobsteps WHERE command LIKE ?)
""", f"%RecordPullGroupsID%{GROUP_ID}%")
print_rows(cur2, "Actividad actual (sysjobactivity) para jobs del grupo 31")

msdb.close()

# --- source table: pending rows beyond LastRecID ---
if group and src:
    last_rec_id = group.get("LastRecID") or 0
    data_functions = group.get("DataFunctions") or ""
    src_db = src["Database"]
    src_schema = src["Schema"]
    src_table = src["Table"]
    src_server = src["Server"]
    print(f"\n=== Fuente real: {src_server}.{src_db}.{src_schema}.{src_table} (LastRecID={last_rec_id}) ===")

    conn_src = connect(src_db) if (not src_server or src_server.lower() in ("", "(local)", HOST.lower())) else None
    if conn_src is None:
        print(f"  (fuente es servidor externo distinto: {src_server}; no se consulta directo)")
    else:
        curs = conn_src.cursor()
        curs.execute(f"""
            SELECT COUNT(*) AS pending_total, MAX(ID) AS max_id, MIN(ID) AS min_id_pending
            FROM [{src_schema}].[{src_table}] WITH (NOLOCK)
            WHERE ID > ?
        """, last_rec_id)
        print_rows(curs, "Filas pendientes (ID > LastRecID), sin filtro de DataFunction/Station")

        if data_functions:
            quoted = ",".join(f"'{d.strip()}'" for d in data_functions.split(","))
            curs.execute(f"""
                SELECT COUNT(*) AS pending_matching, MAX(ID) AS max_id
                FROM [{src_schema}].[{src_table}] WITH (NOLOCK)
                WHERE ID > ? AND DataFunction IN ({quoted})
            """, last_rec_id)
            print_rows(curs, f"Filas pendientes con DataFunction IN ({data_functions})")

        curs.execute(f"SELECT MAX(ID) AS tabla_max_id FROM [{src_schema}].[{src_table}] WITH (NOLOCK)")
        print_rows(curs, "MAX(ID) actual en tabla fuente (para comparar vs LastRecID)")

        conn_src.close()

print("\nFIN DIAGNOSTICO")

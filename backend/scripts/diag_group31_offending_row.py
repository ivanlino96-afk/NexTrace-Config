"""
Autorizado explicitamente por el usuario (2026-11-22): SOLO LECTURA, via el
linked server [MXCHJRZ-MD01] ya configurado en 10.221.19.106, para identificar
el/los registros con Serial NULL que bloquean el cursor de RecordPullGroups.ID=31
(LastRecID=8759482, nunca avanza porque el INSERT falla en la primera fila).
Script de un solo uso, no parte de la app.
"""
import pyodbc

HOST = "10.221.19.106"
UID = "nexTrace_Config"
PWD = "admin"
GROUP_ID = 31
LAST_REC_ID = 8759482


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
cols = [c[0] for c in cur.description]
group_row = cur.fetchone()
group = dict(zip(cols, group_row)) if group_row else None
print_rows.__globals__  # no-op, keep print simple below
print("\n=== RecordPullGroups ID=31 ===")
print(" ", group)

cur.execute("SELECT StationID FROM [dbo].[RecordPullStations] WITH (NOLOCK) WHERE RecordPullGroupsID = ?", GROUP_ID)
station_rows = [r[0] for r in cur.fetchall()]
print(f"\n=== StationID reales para group 31 ({len(station_rows)}) ===")
print(" ", station_rows)

data_functions = (group.get("DataFunctions") or "").strip() if group else ""
nt.close()

if not group:
    print("Grupo 31 no encontrado, abortando.")
    raise SystemExit(1)

df_list = [d.strip() for d in data_functions.split(",") if d.strip()]
df_sql = ",".join(f"'{d}'" for d in df_list) if df_list else "''"
stations_sql = ",".join(f"'{s}'" for s in station_rows) if station_rows else "''"

main = connect("NexTrace_CD6")
curm = main.cursor()

query = f"""
    SELECT TOP 20 ID, Timestamp, StationID, DataFunction, Serial
    FROM [MXCHJRZ-MD01].[CD6_Shafts].[dbo].[_status_backup] WITH (NOLOCK)
    WHERE ID > {LAST_REC_ID}
      AND DataFunction IN ({df_sql})
      AND StationID IN ({stations_sql})
    ORDER BY ID
"""
curm.execute(query)
print_rows(curm, f"Primeras filas pendientes (ID > {LAST_REC_ID}, DataFunction IN ({data_functions}))")

curm.execute(f"""
    SELECT COUNT(*) AS total_pendientes,
           SUM(CASE WHEN Serial IS NULL OR LEN(LTRIM(RTRIM(Serial))) = 0 THEN 1 ELSE 0 END) AS con_serial_vacio_nulo
    FROM [MXCHJRZ-MD01].[CD6_Shafts].[dbo].[_status_backup] WITH (NOLOCK)
    WHERE ID > {LAST_REC_ID}
      AND DataFunction IN ({df_sql})
      AND StationID IN ({stations_sql})
""")
print_rows(curm, "Resumen conteo")

main.close()
print("\nFIN")

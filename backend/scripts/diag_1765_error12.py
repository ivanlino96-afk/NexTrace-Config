import pyodbc, re

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1765

conn = pyodbc.connect(conn_str, timeout=60)
cur = conn.cursor()

row = cur.execute(
    "SELECT id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP = ?", STATION_OP
).fetchone()
id_group = row[0] if row else None
print(f"id_GROUP para StationOP={STATION_OP}: {id_group}")

mapped = set(r[0] for r in cur.execute(
    "SELECT NAME_IN_HEADER FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) WHERE id_GROUP = ?", id_group
).fetchall())
print(f"Headers mapeados ({len(mapped)}): {sorted(mapped)}")

msgs = cur.execute(
    "SELECT DISTINCT TOP 10 ERROR_MESSAGE FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12", STATION_OP
).fetchall()
print("\nSample ERROR_MESSAGE (distinct, top 10):")
for m in msgs:
    print(" ", m[0])

# rango de fechas del backlog (buscar columna de fecha)
datecols = cur.execute(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'TA_BUFFER_TABLE' "
    "AND (COLUMN_NAME LIKE '%DATE%' OR COLUMN_NAME LIKE '%TIME%')"
).fetchall()
print(f"\nColumnas de fecha candidatas: {[c[0] for c in datecols]}")

rows = cur.execute(
    "SELECT TOP 500 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 ORDER BY ID DESC", STATION_OP
).fetchall()

unmapped_counter = {}
for r in rows:
    parts = [p.strip() for p in r.DATA.split(',')]
    headers = parts[0::2]
    for h in headers:
        if h and not re.match(r'^\d+$', h) and h not in mapped:
            unmapped_counter[h] = unmapped_counter.get(h, 0) + 1

print(f"\nHeaders NO mapeados encontrados en {len(rows)} filas de muestra (ID DESC, mas recientes):")
for h, c in sorted(unmapped_counter.items(), key=lambda x: -x[1]):
    print(f"  '{h}': {c}")

# muestra de filas mas antiguas tambien
rows_old = cur.execute(
    "SELECT TOP 500 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 ORDER BY ID ASC", STATION_OP
).fetchall()
unmapped_counter_old = {}
for r in rows_old:
    parts = [p.strip() for p in r.DATA.split(',')]
    headers = parts[0::2]
    for h in headers:
        if h and not re.match(r'^\d+$', h) and h not in mapped:
            unmapped_counter_old[h] = unmapped_counter_old.get(h, 0) + 1
print(f"\nHeaders NO mapeados en {len(rows_old)} filas mas ANTIGUAS (ID ASC):")
for h, c in sorted(unmapped_counter_old.items(), key=lambda x: -x[1]):
    print(f"  '{h}': {c}")

print(f"\nID range muestra reciente: {rows[-1].ID} a {rows[0].ID}" if rows else "sin filas")
print(f"ID range muestra antigua: {rows_old[0].ID} a {rows_old[-1].ID}" if rows_old else "sin filas")

conn.close()

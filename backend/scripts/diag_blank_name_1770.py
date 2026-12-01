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

total = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE LIKE '%Blank NAME found in PLC element(3)%'"
).fetchone()[0]
print(f"TOTAL filas con este error: {total}")

print("\n--- Donde aparece el token basura: siempre al final? ---")
rows = cur.execute(
    "SELECT TOP 20 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE LIKE '%Blank NAME found in PLC element(3)%' "
    "ORDER BY ID"
).fetchall()

ends_clean = 0
other = 0
for row in rows:
    d = row.DATA
    if d.endswith('Blank NAME found in PLC element(3),'):
        ends_clean += 1
    else:
        other += 1
        idx = d.find('Blank NAME found in PLC element(3)')
        after = d[idx:idx+60]
        print(f"ID={row.ID} NO-termina-asi, contexto: ...{after}...")

print(f"\nMuestra 20: terminan limpio (header+coma+EOF)={ends_clean}  otro-patron={other}")

# Verificar sobre todo el universo si TODAS terminan asi
not_matching = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE LIKE '%Blank NAME found in PLC element(3)%' "
    "AND DATA NOT LIKE '%Blank NAME found in PLC element(3),'"
).fetchone()[0]
print(f"\nFilas que NO terminan en 'Blank NAME found in PLC element(3),': {not_matching}")

conn.close()

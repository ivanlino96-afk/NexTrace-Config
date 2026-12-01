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

ends_clean = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' "
    "AND DATA LIKE '%,TEST 1028,'"
).fetchone()[0]
print(f"Terminan en ',TEST 1028,' (fin de string): {ends_clean}")

not_ends = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' "
    "AND DATA NOT LIKE '%,TEST 1028,'"
).fetchone()[0]
print(f"NO terminan asi (patron distinto): {not_ends}")

print("\n--- Muestra de 'no terminan asi' (si hay) ---")
for row in cur.execute(
    "SELECT TOP 5 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' "
    "AND DATA NOT LIKE '%,TEST 1028,'"
):
    idx = row.DATA.find('TEST 1028')
    print(f"ID={row.ID} contexto: ...{row.DATA[max(0,idx-20):idx+60]}...")

print("\n--- Muestra de 'terminan asi' (confirmar patron) ---")
for row in cur.execute(
    "SELECT TOP 3 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' "
    "AND DATA LIKE '%,TEST 1028,'"
):
    print(f"ID={row.ID} tail: ...{row.DATA[-80:]}")

conn.close()

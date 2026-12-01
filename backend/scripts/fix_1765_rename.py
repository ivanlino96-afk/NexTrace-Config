import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

conn = pyodbc.connect(conn_str, autocommit=False, timeout=30)
cur = conn.cursor()

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) + 1, 7, 'HEAT SP 2') "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0"
)
n1 = cur.rowcount
print(f"HEAT SP -> HEAT SP 2 : {n1} filas")

cur.execute(
    "UPDATE dbo.TA_BUFFER_TABLE "
    "SET DATA = STUFF(DATA, CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) + 1, 9, 'HEAT TIME 2') "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "AND CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0"
)
n2 = cur.rowcount
print(f"HEAT TIME -> HEAT TIME 2 : {n2} filas")

print("\n--- Verificacion: muestra post-UPDATE (dentro de la transaccion, aun sin commit) ---")
for row in cur.execute(
    "SELECT TOP 3 ID, DATA FROM dbo.TA_BUFFER_TABLE "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 ORDER BY ID"
):
    print(f"ID={row.ID}")
    print(f"DATA={row.DATA}\n")

remaining = cur.execute(
    "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83 "
    "AND (CHARINDEX(',HEAT SP,', DATA, CHARINDEX(',HEAT SP,', DATA) + 1) > 0 "
    "OR CHARINDEX(',HEAT TIME,', DATA, CHARINDEX(',HEAT TIME,', DATA) + 1) > 0)"
).fetchone()
print(f"Filas que AUN tienen duplicado sin corregir: {remaining.n}")

if n1 == 8500 and n2 == 8500 and remaining.n == 0:
    conn.commit()
    print("\n>>> COMMIT realizado: 8500/8500 corregidas, 0 duplicados restantes.")
else:
    conn.rollback()
    print(f"\n>>> ROLLBACK: conteos no coinciden con lo esperado (n1={n1}, n2={n2}, remaining={remaining.n}). Nada se modifico.")

conn.close()

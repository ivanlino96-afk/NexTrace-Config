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
    "UPDATE dbo.TA_BUFFER_TABLE SET PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL "
    "WHERE StationOP = 1765 AND PROCESSING_ERROR = 83"
)
n = cur.rowcount
print(f"PROCESSING_ERROR reseteado a 0: {n} filas")

if n == 8500:
    conn.commit()
    print(">>> COMMIT realizado: 8500/8500 reseteadas.")
else:
    conn.rollback()
    print(f">>> ROLLBACK: se esperaban 8500, se afectaron {n}. Nada se modifico.")
conn.close()

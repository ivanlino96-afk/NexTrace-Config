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

print("--- tablas que contienen 'USHFT' en el nombre ---")
for r in cur.execute(
    "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME LIKE '%USHFT%'"
):
    print(r.TABLE_NAME)

print("\n--- columnas 0xx/00x en tablas relacionadas (si existen) ---")
for r in cur.execute(
    "SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
    "WHERE TABLE_NAME LIKE '%USHFT%' ORDER BY TABLE_NAME, ORDINAL_POSITION"
):
    print(f"{r.TABLE_NAME}.{r.COLUMN_NAME}")

conn.close()

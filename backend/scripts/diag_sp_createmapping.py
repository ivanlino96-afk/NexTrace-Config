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

print("--- buscar SPs con 'CreateMapping' en el nombre ---")
for r in cur.execute(
    "SELECT SPECIFIC_NAME FROM INFORMATION_SCHEMA.ROUTINES WHERE SPECIFIC_NAME LIKE '%CreateMapping%'"
):
    print(r.SPECIFIC_NAME)

print()
print("--- tipo de columna Data010 en _TRACEABILITY ---")
for r in cur.execute(
    "SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH FROM INFORMATION_SCHEMA.COLUMNS "
    "WHERE TABLE_NAME = '_TRACEABILITY' AND COLUMN_NAME IN ('Data010','Data013')"
):
    print(r.COLUMN_NAME, r.DATA_TYPE, r.CHARACTER_MAXIMUM_LENGTH)

conn.close()

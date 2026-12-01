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

for row in cur.execute(
    "SELECT TOP 3 ID, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' ORDER BY ID"
):
    print(f"ID={row.ID}")
    print(repr(row.DATA))
    print()

# patron de valor despues de TEST 1028: siempre '*'?
r = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' "
    "AND DATA LIKE '%,TEST 1028,*,'"
).fetchone()[0]
print(f"Patron ',TEST 1028,*,' + fin de string: {r} de 128249")

r2 = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 "
    "AND ERROR_MESSAGE = 'UNKNOWN COLUMN(s) TEST 1028.' "
    "AND DATA LIKE '%,TEST 1028,*,%,%'"
).fetchone()[0]
print(f"Patron con mas datos despues de TEST 1028,*, : {r2}")

conn.close()

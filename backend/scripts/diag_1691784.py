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

row = cur.execute(
    "SELECT ID, StationOP, PROCESSING_ERROR, ERROR_MESSAGE, DATA "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = 1691784"
).fetchone()

print(f"ID={row.ID} StationOP={row.StationOP} PROCESSING_ERROR={row.PROCESSING_ERROR}")
print(f"ERROR_MESSAGE: {row.ERROR_MESSAGE}")
print(f"\nDATA (repr, para ver comas/vacios exactos):")
print(repr(row.DATA))

print("\nDATA tokens numerados:")
tokens = row.DATA.split(',')
for i, t in enumerate(tokens, 1):
    print(f"{i}: {t!r}")

conn.close()

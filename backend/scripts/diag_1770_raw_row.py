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
    "SELECT ID, DATA, LEN(DATA) - LEN(REPLACE(DATA, ',', '')) AS n_commas "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = 3494056"
).fetchone()

print("ID:", row.ID)
print("n_commas:", row.n_commas, "-> n_tokens:", row.n_commas + 1)
print("DATA repr:")
print(repr(row.DATA))
print()
tokens = row.DATA.split(',')
for i, t in enumerate(tokens, start=1):
    print(i, repr(t))

conn.close()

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

group_id = None
print("--- TA_LINE_GROUP para OP=1770 ---")
for row in cur.execute(
    "SELECT id, OP, Description, AssemblyName FROM dbo.TA_LINE_GROUP WITH (NOLOCK) WHERE OP = 1770"
):
    cols = [c[0] for c in cur.description]
    d = dict(zip(cols, row))
    print(d)
    group_id = d["id"]

if group_id is not None:
    print(f"\n--- TA_LINE_OPERATION_MAP para id_GROUP={group_id} ---")
    for row in cur.execute(
        "SELECT ID, NAME_IN_HEADER, NAME_IN_TABLE, DISPLAY_NAME, POSITION, TYPE "
        "FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP = ? ORDER BY POSITION",
        group_id,
    ):
        cols = [c[0] for c in cur.description]
        print(dict(zip(cols, row)))

print("\n--- distinct valores de 'TEST 1028' (ultimo token antes de '*') en DATA, para ver si varia ---")
for r in cur.execute(
    "SELECT TOP 10 SUBSTRING(DATA, CHARINDEX('TEST 1028', DATA), 20) frag, COUNT(*) n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 AND DATA LIKE '%TEST 1028%' "
    "GROUP BY SUBSTRING(DATA, CHARINDEX('TEST 1028', DATA), 20) ORDER BY n DESC"
):
    print(f"[{r.n}x] {r.frag!r}")

print("\n--- cuantas error=12 NO contienen 'TEST 1028' (otro patron distinto) ---")
r = cur.execute(
    "SELECT COUNT(*) n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = 1770 AND PROCESSING_ERROR = 12 AND DATA NOT LIKE '%TEST 1028%'"
).fetchone()
print(f"n={r.n}")

conn.close()

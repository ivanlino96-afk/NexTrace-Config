import pyodbc, re

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, autocommit=True, timeout=60)
cur = conn.cursor()

rows = cur.execute(
    "SELECT TOP 5000 DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = 1770"
).fetchall()

shapes = {}
for r in rows:
    toks = r.DATA.split(',')
    if 'RACK POS' in toks:
        idx = toks.index('RACK POS')
        if idx + 1 < len(toks):
            v = toks[idx + 1]
            seg = v.count('-')
            shapes[seg] = shapes.get(seg, 0) + 1

print("hyphen-count -> frecuencia:", shapes)

import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)
conn = pyodbc.connect(conn_str, autocommit=True, timeout=60)
cur = conn.cursor()

cur.execute("EXEC dbo._TA_CreateMapping @inputID=?, @reprocess=0, @display_only=1", 3494056)
while True:
    try:
        rows = cur.fetchall()
        if rows:
            cols = [c[0] for c in cur.description]
            print(cols)
            for r in rows:
                print(list(r))
            print()
    except pyodbc.ProgrammingError:
        pass
    if not cur.nextset():
        break

conn.close()

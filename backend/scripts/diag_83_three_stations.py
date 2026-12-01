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

for station in (1755, 1760, 1765):
    print(f"=== StationOP={station} ===")
    row = cur.execute(
        "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        "WHERE StationOP=? AND PROCESSING_ERROR=83", station
    ).fetchone()
    print("error83 count:", row.n)

    if row.n > 0:
        grp = cur.execute(
            "SELECT TOP 1 id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP=?", station
        ).fetchone()
        id_group = grp.id_GROUP if grp else None
        print("id_GROUP:", id_group)

        sample = cur.execute(
            "SELECT TOP 1 ID, ERROR_MESSAGE, DATA FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
            "WHERE StationOP=? AND PROCESSING_ERROR=83", station
        ).fetchone()
        print("sample ID:", sample.ID)
        print("ERROR_MESSAGE:", sample.ERROR_MESSAGE)
        print("DATA (first 400 chars):", sample.DATA[:400])
    print()

conn.close()

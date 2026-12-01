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

stations = [1755, 1760, 1765, 1770]

for station in stations:
    grp = cur.execute(
        "SELECT TOP 1 id_GROUP FROM dbo.TA_LINE_OPERATION WITH (NOLOCK) WHERE StationOP=?", station
    ).fetchone()
    id_group = grp.id_GROUP if grp else None

    n83 = cur.execute(
        "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=? AND PROCESSING_ERROR=83",
        station,
    ).fetchone().n

    print(f"=== StationOP={station}  id_GROUP={id_group}  error83={n83} ===")

    print("  -- Mapeo completo --")
    for r in cur.execute(
        "SELECT NAME_IN_HEADER, NAME_IN_TABLE, POSITION FROM dbo.TA_LINE_OPERATION_MAP WITH (NOLOCK) "
        "WHERE id_GROUP=? ORDER BY POSITION", id_group
    ):
        print(f"    {r.NAME_IN_HEADER!r:30} {r.NAME_IN_TABLE} pos={r.POSITION}")

    if n83 > 0:
        dates = cur.execute(
            "SELECT MIN(Timestamp) AS mn, MAX(Timestamp) AS mx FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
            "WHERE StationOP=? AND PROCESSING_ERROR=83", station
        ).fetchone()
        print(f"  rango fechas error83: {dates.mn} .. {dates.mx}")
    print()

conn.close()

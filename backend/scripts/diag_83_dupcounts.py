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

plan = {
    1755: ['HEAT SP', 'HEAT TIME'],
    1760: ['PEAK FORCE'],
    1765: ['HEAT SP', 'HEAT TIME'],
    1770: ['PEAK FORCE'],
}

for station, headers in plan.items():
    total83 = cur.execute(
        "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP=? AND PROCESSING_ERROR=83",
        station,
    ).fetchone().n
    print(f"=== StationOP={station}  total error83={total83} ===")
    for h in headers:
        tok = f",{h},"
        n = cur.execute(
            "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
            "WHERE StationOP=? AND PROCESSING_ERROR=83 "
            f"AND CHARINDEX('{tok}', DATA, CHARINDEX('{tok}', DATA) + 1) > 0",
            station,
        ).fetchone().n
        print(f"  con '{h}' duplicado: {n}")
    # rows without any duplicate from the plan (would indicate a different root cause)
    conds = " AND ".join(
        f"CHARINDEX(',{h},', DATA, CHARINDEX(',{h},', DATA) + 1) = 0" for h in headers
    )
    other = cur.execute(
        "SELECT COUNT(*) AS n FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
        f"WHERE StationOP=? AND PROCESSING_ERROR=83 AND {conds}",
        station,
    ).fetchone().n
    print(f"  SIN ninguno de los duplicados esperados (otra causa?): {other}")
    print()

conn.close()

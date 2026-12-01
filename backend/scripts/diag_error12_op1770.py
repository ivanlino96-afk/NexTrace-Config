"""
Solo lectura, mismo patron que diag_error83_op1765.py (ya autorizado).
Objetivo: StationOP=1770, PROCESSING_ERROR=12 - entender por que el wizard
no separa TEST 1028 vs Blank Name en variant cards distintas.
"""
import pyodbc

conn_str = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)

STATION_OP = 1770

conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
cur = conn.cursor()

total = cur.execute(
    "SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12",
    STATION_OP,
).fetchone()
print(f"TOTAL error12 records: {total[0]}")

print("\n--- DISTINCT ERROR_MESSAGE (top 30) ---")
for row in cur.execute(
    "SELECT ISNULL(ERROR_MESSAGE,'') AS msg, COUNT(*) AS n "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
    "WHERE StationOP = ? AND PROCESSING_ERROR = 12 "
    "GROUP BY ISNULL(ERROR_MESSAGE,'') ORDER BY n DESC",
    STATION_OP,
):
    print(f"[{row.n}x] {row.msg}")

print("\n--- Record ID=1691784 (blank name sample from original diagnosis) ---")
for row in cur.execute(
    "SELECT ID, Timestamp, StationID, Serial, DATA, ERROR_MESSAGE "
    "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID = ?",
    1691784,
):
    print(f"ID={row.ID} Timestamp={row.Timestamp} StationID={row.StationID} Serial={row.Serial}")
    print(f"DATA: {row.DATA}")
    print(f"ERROR_MESSAGE: {row.ERROR_MESSAGE}")

print("\n--- Sample DATA for top ERROR_MESSAGE bucket (5 rows) ---")
for row in cur.execute(
    """
    SELECT TOP 5 ID, DATA, ERROR_MESSAGE
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = ? AND PROCESSING_ERROR = 12
    ORDER BY ID ASC
    """,
    STATION_OP,
):
    print(f"\nID={row.ID}")
    print(f"DATA: {row.DATA}")
    print(f"ERROR_MESSAGE: {row.ERROR_MESSAGE}")

print("\n--- Count of DISTINCT full header count (comma count) in DATA, grouped ---")
for row in cur.execute(
    """
    SELECT LEN(DATA) - LEN(REPLACE(DATA, ',', '')) AS comma_count, COUNT(*) AS n
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = ? AND PROCESSING_ERROR = 12
    GROUP BY LEN(DATA) - LEN(REPLACE(DATA, ',', ''))
    ORDER BY n DESC
    """,
    STATION_OP,
):
    print(f"commas={row.comma_count}  n={row.n}")

conn.close()

import pyodbc

conn = pyodbc.connect(
    "DRIVER={ODBC Driver 17 for SQL Server};SERVER=10.221.19.106;DATABASE=NexTrace_CD6;UID=nexTrace_Config;PWD=admin;",
    timeout=30,
)
cur = conn.cursor()
cur.execute(
    """
    SELECT TOP 5 LEN(CAST(DATA AS NVARCHAR(MAX))) AS Len,
           CONVERT(CHAR(64), HASHBYTES('SHA2_256', ISNULL(CAST(DATA AS NVARCHAR(MAX)), '')), 2) AS Hash
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = 1755 AND PROCESSING_ERROR = 12
    ORDER BY LEN(CAST(DATA AS NVARCHAR(MAX))) DESC
    """
)
for r in cur.fetchall():
    print(r.Len, r.Hash)

cur.execute(
    """
    SELECT COUNT(DISTINCT h) FROM (
        SELECT CONVERT(CHAR(64), HASHBYTES('SHA2_256', ISNULL(CAST(DATA AS NVARCHAR(MAX)), '')), 2) AS h
        FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
        WHERE StationOP = 1755 AND PROCESSING_ERROR = 12
    ) t
    """
)
print("distinct hashes:", cur.fetchone()[0])
conn.close()

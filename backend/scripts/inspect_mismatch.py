import sys
import pyodbc

sys.path.insert(0, r"c:\Users\nz5662\Documents\NexTrace\NexTarce Configurator\backend")
from app.core.variant_parse_worker import _parse_data_string, _detect_variant_from_rows

CONN_STR = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.221.19.106;"
    "DATABASE=NexTrace_CD6;"
    "UID=nexTrace_Config;"
    "PWD=admin;"
)


def classify(raw_data: str):
    data_rows = _parse_data_string(raw_data or '')
    variant = _detect_variant_from_rows(data_rows)
    empty_pairs = tuple(r[0] for r in data_rows if r[3] == 'Empty header')
    duplicate_headers = tuple(dict.fromkeys(r[1] for r in data_rows if r[3] == 'Duplicate'))
    headers = tuple(r[1] for r in data_rows if r[1])
    signature = (
        empty_pairs if variant == 'empty_headers' else
        duplicate_headers if variant == 'duplicate_columns' else
        headers
    )
    return variant, signature


conn = pyodbc.connect(CONN_STR, timeout=30)
cur = conn.cursor()

targets = [
    (1755, 12, 'UNKNOWN COLUMN(s) CAJON A ZONA,CAJON A ESTACION HMP,CAJON A CONDICION%', 20297),
    (1755, 12, 'UNKNOWN COLUMN(s) ZONA,ESTACION HMP,CONDICION MATERIAL.', 14),
]

for op, code, like_msg, expected_cnt in targets:
    print(f"\n=== op={op} code={code} msg LIKE {like_msg!r} ===")
    cur.execute(
        """
        SELECT ID, ISNULL(CAST(DATA AS NVARCHAR(MAX)), '') AS DATA,
               ISNULL(ERROR_MESSAGE,'') AS MSG,
               LEN(CAST(DATA AS NVARCHAR(MAX))) - LEN(REPLACE(CAST(DATA AS NVARCHAR(MAX)),',','')) AS CommaCount
        FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
        WHERE StationOP = ? AND PROCESSING_ERROR = ? AND ISNULL(ERROR_MESSAGE,'') LIKE ?
        ORDER BY ID ASC
        """,
        op, code, like_msg,
    )
    rows = cur.fetchall()
    print(f"total filas con este msg: {len(rows)}")
    seen = {}
    for r in rows:
        key = classify(r.DATA)
        seen.setdefault((key, r.CommaCount), []).append(r.ID)
    for (key, comma), ids in seen.items():
        print(f"  signature={key}  CommaCount={comma}  n_filas={len(ids)}  sample_ids={ids[:3]}")

conn.close()

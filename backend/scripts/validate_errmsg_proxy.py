"""
Valida si ISNULL(ERROR_MESSAGE,'') es un proxy seguro y exacto para (variant, signature)
del clasificador Python real (variant_parse_worker.py), antes de reemplazar el parseo
fila-por-fila por un GROUP BY sobre ERROR_MESSAGE.

Para cada ERROR_MESSAGE distinto en el backlog StationOP/error dado, toma hasta N muestras
(primer, medio, ultimo ID del grupo) y corre el parser Python real sobre cada una. Si TODAS
las muestras del mismo ERROR_MESSAGE producen el mismo (variant, signature) -> proxy seguro.
Si hay alguna discrepancia -> reporta exactamente cual y aborta el veredicto.
"""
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
    return (variant, signature)


def validate(station_op: int, error_code: int, samples_per_group: int = 5):
    conn = pyodbc.connect(CONN_STR, timeout=30)
    cur = conn.cursor()

    cur.execute(
        """
        SELECT ISNULL(ERROR_MESSAGE,'') AS Message, COUNT(*) AS Records
        FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
        WHERE StationOP = ? AND PROCESSING_ERROR = ?
        GROUP BY ISNULL(ERROR_MESSAGE,'')
        ORDER BY COUNT(*) DESC
        """,
        station_op, error_code,
    )
    messages = [(r.Message, r.Records) for r in cur.fetchall()]
    print(f"StationOP={station_op} error={error_code}: {len(messages)} mensajes distintos")

    mismatches = []
    for msg, cnt in messages:
        half = max(1, samples_per_group // 2)
        cur.execute(
            """
            SELECT TOP (?) ID, ISNULL(CAST(DATA AS NVARCHAR(MAX)), '') AS DATA
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ? AND ISNULL(ERROR_MESSAGE,'') = ?
            ORDER BY ID ASC
            """,
            half, station_op, error_code, msg,
        )
        samples = list(cur.fetchall())
        cur.execute(
            """
            SELECT TOP (?) ID, ISNULL(CAST(DATA AS NVARCHAR(MAX)), '') AS DATA
            FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
            WHERE StationOP = ? AND PROCESSING_ERROR = ? AND ISNULL(ERROR_MESSAGE,'') = ?
            ORDER BY ID DESC
            """,
            half, station_op, error_code, msg,
        )
        samples.extend(cur.fetchall())
        classifications = {classify(s.DATA) for s in samples}
        status = "OK" if len(classifications) == 1 else "MISMATCH"
        print(f"  [{status}] cnt={cnt:>8}  msg={msg[:70]!r}  -> {len(classifications)} firma(s) distinta(s) en {len(samples)} muestras")
        if len(classifications) != 1:
            mismatches.append((msg, classifications))

    conn.close()
    return mismatches


if __name__ == "__main__":
    all_mismatches = []
    for op, code in [(1755, 12), (1760, 12), (1765, 12), (1770, 12), (1750, 12)]:
        all_mismatches.extend(validate(op, code))
        print()

    if all_mismatches:
        print(f"!!! {len(all_mismatches)} mensajes con clasificacion INCONSISTENTE. Proxy NO es seguro tal cual.")
    else:
        print(">>> Todos los mensajes probados dieron clasificacion consistente. Proxy ERROR_MESSAGE parece seguro.")

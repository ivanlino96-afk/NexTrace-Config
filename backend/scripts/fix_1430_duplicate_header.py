"""Preview the OP 1430 PLC header repair. Writes require --apply and a reviewed row count."""
import argparse
import base64
import gzip
import hashlib
import json
from collections import Counter
from contextlib import closing
from pathlib import Path

import pyodbc

HEADER = b"SUB STRAP PART NUMBER"
TARGET = HEADER + b" 2"
STATION = "SD803099X01"
BATCH = 1000
CANDIDATES = """
SELECT COMPRESS((SELECT ID, PROCESSING_ERROR, CONVERT(varbinary(max), DATA) AS raw
FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
WHERE StationOP = 1430 AND StationID = ? AND PROCESSING_ERROR IN (0, 12)
  AND ID BETWEEN ? AND ?
  AND DATA LIKE '%,SUB STRAP PART NUMBER,%,SUB STRAP PART NUMBER,%'
FOR JSON PATH)) OPTION (MAXDOP 2)
"""
# The server compares the original bytes again under the update lock. Concurrent
# changes or rows already drained must not silently enter a partially matched batch.
UPDATE_BATCH = """
UPDATE b WITH (ROWLOCK)
SET DATA = STUFF(b.DATA, first_match.pos2 + LEN(',SUB STRAP PART NUMBER'), 0, ' 2')
OUTPUT inserted.ID, inserted.PROCESSING_ERROR, HASHBYTES('SHA2_256', CONVERT(varbinary(max), inserted.DATA))
FROM dbo.TA_BUFFER_TABLE b
JOIN OPENJSON(CAST(? AS nvarchar(max))) WITH (
    id int '$[0]', err int '$[1]', digest varchar(64) '$[2]'
) AS reviewed ON reviewed.id = b.ID AND reviewed.err = b.PROCESSING_ERROR
CROSS APPLY (SELECT CHARINDEX(',SUB STRAP PART NUMBER,', b.DATA COLLATE Latin1_General_100_BIN2,
    CHARINDEX(',SUB STRAP PART NUMBER,', b.DATA COLLATE Latin1_General_100_BIN2) + 1)) first_match(pos2)
WHERE b.StationOP = 1430 AND b.StationID = ? AND first_match.pos2 > 0
  AND HASHBYTES('SHA2_256', CONVERT(varbinary(max), b.DATA)) = CONVERT(binary(32), reviewed.digest, 2)
"""


def repair(data: bytes) -> bytes:
    fields = data.split(b",")
    headers = fields[::2]
    if (len(fields) % 2 or TARGET in headers or
            [i for i, value in enumerate(headers) if value == HEADER] != [4, 6] or
            headers[5] != b"SUB STRAP LOT NUMBER" or fields.count(HEADER) != 2):
        raise ValueError("Unexpected DATA structure")
    fields[12] = TARGET
    return b",".join(fields)


def candidates(cur):
    for lo in range(129712558, 136674393, 200000):
        hi = min(lo + 199999, 136674392)
        packed = cur.execute(CANDIDATES, STATION, lo, hi).fetchval()
        records = json.loads(gzip.decompress(packed).decode("utf-16le")) if packed else []
        for row in records:
            yield row["ID"], row["PROCESSING_ERROR"], base64.b64decode(row["raw"])
        print("Reviewed through ID", hi, flush=True)


def run(conn, apply, expected):

    cur = conn.cursor()
    cur.execute("SET LOCK_TIMEOUT 5000; SET DEADLOCK_PRIORITY LOW; SET XACT_ABORT ON;")
    counts = Counter()
    reviewed = {}
    for row_id, code, data in candidates(cur):
        try:
            corrected = repair(data)
        except ValueError as exc:
            raise ValueError(f"ID {row_id}: {exc}") from exc
        if row_id in reviewed:
            raise ValueError("Duplicate ID in snapshot. Retry preview.")
        counts[code] += 1
        reviewed[row_id] = (code, hashlib.sha256(data).hexdigest(), hashlib.sha256(corrected).digest())
    print("Preview", dict(counts), "Total", len(reviewed), flush=True)
    if not apply:
        return
    if counts != {0: 471577, 12: 4145} or len(reviewed) != expected or not expected:
        raise ValueError("Review the current count before applying.")
    conn.commit()
    ids = sorted(reviewed)
    for start in range(0, len(ids), BATCH):
        batch = ids[start:start + BATCH]
        payload = json.dumps([[i, reviewed[i][0], reviewed[i][1]] for i in batch])
        try:
            result = cur.execute(UPDATE_BATCH, payload, STATION).fetchall()
            if {r[0] for r in result} != set(batch) or any(
                code != reviewed[i][0] or data != reviewed[i][2]
                for i, code, data in result
            ):
                raise ValueError(f"Batch at ID {batch[0]} changed. Stopped after {start} committed rows.")
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        if start % 10000 == 0 or start + len(batch) == len(ids):
            print("Verified and committed", start + len(batch), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--expected", type=int)
    args = parser.parse_args()
    cfg = json.loads((Path(__file__).resolve().parents[1] / "db_config.json").read_text(encoding="utf-8-sig"))
    if cfg["database"] != "NexTrace_CD6" or cfg.get("is_simulation"):
        raise SystemExit("Expected the active NexTrace_CD6 database.")
    dsn = "DRIVER={%(driver)s};SERVER=%(host)s;DATABASE=%(database)s;UID=%(user)s;PWD=%(pass)s;" % cfg
    with closing(pyodbc.connect(dsn, readonly=not args.apply, timeout=10, autocommit=not args.apply)) as connection:
        connection.timeout = 180
        run(connection, args.apply, args.expected)

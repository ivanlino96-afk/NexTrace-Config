# Structure Timeline Fingerprint Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `_calculate_structure_timeline` fast on stations with 1M+ rows by transferring a cheap per-row fingerprint instead of the full `DATA` text for every row, fetching real `DATA` only for the handful of rows where the structure actually changes.

**Architecture:** Two passes over the same cursor on one connection (no MARS available, so passes can't interleave). Pass 1 keeps today's `fetchmany(1000)` loop, pause/progress mechanics untouched, but the SQL now returns a `CHECKSUM(TRANSLATE(...))` fingerprint instead of `DATA`; it only tracks segment boundaries (`sample_id`, timestamps, `record_count`). Pass 2 runs once pass 1's cursor is drained, fetching `DATA` for just the segments' `sample_id`s in chunks of 1000, then runs the existing unchanged `_repair_glued_tokens` → headers logic per segment instead of per row.

**Tech Stack:** FastAPI + pyodbc (backend), pytest.

**Spec:** `docs/superpowers/specs/2026-12-07-structure-timeline-comma-count-optimization-design.md`

## Global Constraints
- No change to `_repair_glued_tokens`, `_load_mapped_headers`, or how `unmapped_headers`/`new_headers_vs_previous` are derived from a segment's `headers`.
- No change to `_calculate_structure_timeline`'s signature, its callers (`get_structure_timeline`, `get_structure_timeline_progress`), or the response shape (`station_op`, `group_id`, `mapped_headers`, `total_records`, `segments`).
- No change to `progress_cb` call sites/arguments or `pause.checkpoint()` placement.
- Pass 2's chunk size is 1000 (same convention as pass 1's `fetchmany(1000)`).
- Requires `TRANSLATE()` (SQL Server 2017+) — not verifiable from this environment; flag at review time if the target server predates it.

## Review Focus
- Two rows with the same comma count but different header text (e.g. a header renamed in place) must still open a new segment — this is the exact regression the fingerprint change (over a plain comma-count) exists to avoid.
- An empty buffer (zero rows for a station) must produce zero segments and must never issue the pass-2 `IN (...)` lookup at all.
- A station with more than 1000 distinct segments must chunk the pass-2 lookup into multiple `IN (...)` queries (SQL Server's ~2100 parameter limit), not one query with thousands of placeholders.
- `new_headers_vs_previous` must compare each segment only against the *immediately preceding* segment's headers (not all prior segments, not reset per chunk) — first segment's is always `[]`.
- A segment whose pass-2 lookup doesn't return its row (e.g. a stale join) must degrade to empty headers, not raise.

---

## File Structure

- Modify: `backend/app/presentation/api/v1/trace_audit_router.py:555-600` (`_calculate_structure_timeline`'s query + loop + return — everything between the existing `COUNT(*)` block and the function's end stays bounded by what's already there).
- Modify: `backend/tests/test_structure_timeline.py` — rewrite 4 existing tests' mock cursors for the new two-query shape (their assertions on `segments`/`progress_cb`/the progress endpoint do not change), add 2 new tests for the chunking and missing-pass-2-row cases.

---

### Task 1: Two-pass fingerprint scan in `_calculate_structure_timeline`

**Files:**
- Modify: `backend/app/presentation/api/v1/trace_audit_router.py:555-600`
- Test: `backend/tests/test_structure_timeline.py`

**Interfaces:**
- Consumes: nothing new.
- Produces: `_calculate_structure_timeline` keeps its existing signature and return shape — no other file needs to change.

- [ ] **Step 1: Rewrite the 4 existing tests' mock cursors for the new query shape, and add 2 new tests**

Replace the bodies of all 4 existing test functions in `backend/tests/test_structure_timeline.py` so their mock `Cursor.fetchmany` returns `(id, timestamp, fingerprint)` tuples (an arbitrary int standing in for the real `CHECKSUM(TRANSLATE(...))` value — same int for rows that must land in the same segment, different int when they must not) instead of `(id, timestamp, data)`, and so `Cursor.fetchall`/`fetchone` branch on `self.last_sql` to serve three different queries: the `NAME_IN_HEADER` list, the `COUNT(*)` total, and the new pass-2 `... WHERE ID IN (...)` lookup (which returns `(id, data)` pairs — the real `DATA` strings, now needed only for the segments' `sample_id` rows). Every test's own assertions (on `segments`, `progress_cb` calls, or the progress endpoint) are unchanged — only the mocks' setup changes, plus 2 new assertions added to the first test (`new_headers_vs_previous` for segments 0 and 1).

```python
def test_timeline_splits_same_day_and_same_size_header_changes():
    class Cursor:
        def __init__(self):
            self.batches = iter([
                [
                    (1, datetime(2021, 1, 1, 8), 1),
                    (2, datetime(2021, 1, 1, 9), 1),
                    (3, datetime(2021, 1, 1, 10), 2),
                    (4, datetime(2021, 1, 1, 11), 3),
                    (5, datetime(2021, 1, 1, 12), 1),
                ],
                [],
            ])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            return (5,) if 'COUNT(*)' in self.last_sql else (140,)

        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',), ('B',)]
            if ' IN (' in self.last_sql:
                return [(1, 'A,1,B,2'), (3, 'A,5,C,6'), (4, 'A,7,,8'), (5, 'A,9,B,10')]
            return []

        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        def __init__(self):
            self.closed = False

        def cursor(self):
            return Cursor()

        def close(self):
            self.closed = True

    conn = Connection()
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn):
        result = router.get_structure_timeline(1865, 'NexTrace_CD6')

    assert result['total_records'] == 5
    assert [segment['record_count'] for segment in result['segments']] == [2, 1, 1, 1]
    assert [segment['headers'] for segment in result['segments']] == [
        ['A', 'B'], ['A', 'C'], ['A', ''], ['A', 'B'],
    ]
    assert result['segments'][1]['unmapped_headers'] == ['C']
    assert result['segments'][1]['first_timestamp'] == datetime(2021, 1, 1, 10)
    assert result['segments'][0]['new_headers_vs_previous'] == []
    assert result['segments'][1]['new_headers_vs_previous'] == ['C']
    assert conn.closed


def test_timeline_reports_progress_via_callback():
    class Cursor:
        def __init__(self):
            self.batches = iter([
                [
                    (1, datetime(2021, 1, 1, 8), 1),
                    (2, datetime(2021, 1, 1, 9), 1),
                ],
                [
                    (3, datetime(2021, 1, 2, 8), 1),
                ],
                [],
            ])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            return (3,) if 'COUNT(*)' in self.last_sql else (140,)

        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',), ('B',)]
            if ' IN (' in self.last_sql:
                return [(1, 'A,1,B,2')]
            return []

        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    calls = []
    conn = Connection()
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn):
        router._calculate_structure_timeline(1865, 'NexTrace_CD6', None, lambda p, t, ts: calls.append((p, t, ts)))

    assert calls[0] == (0, 3, None)
    assert calls[1] == (2, 3, datetime(2021, 1, 1, 9))
    assert calls[2] == (3, 3, datetime(2021, 1, 2, 8))


def test_structure_timeline_progress_tracks_running_scan_and_returns_404_when_unknown():
    class Cursor:
        def __init__(self):
            self.batches = iter([[(1, datetime(2021, 1, 1, 8), 1)], []])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            return (1,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',), ('B',)]
            if ' IN (' in self.last_sql:
                return [(1, 'A,1,B,2')]
            return []
        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        router.get_structure_timeline(1865, 'NexTrace_CD6', run_id='run-1')
        progress = router.get_structure_timeline_progress(1865, run_id='run-1', dbName='NexTrace_CD6')

    assert progress == {'processed': 1, 'total': 1, 'pct': 100.0, 'last_timestamp': datetime(2021, 1, 1, 8)}

    progress['processed'] = 999
    progress_again = router.get_structure_timeline_progress(1865, run_id='run-1', dbName='NexTrace_CD6')
    assert progress_again['processed'] == 1

    with pytest.raises(HTTPException) as exc_info:
        router.get_structure_timeline_progress(1865, run_id='does-not-exist', dbName='NexTrace_CD6')
    assert exc_info.value.status_code == 404


def test_structure_timeline_progress_zero_total_is_not_a_division_error():
    class Cursor:
        def __init__(self):
            self.batches = iter([[]])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            return (0,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            return [('A',)] if 'NAME_IN_HEADER' in self.last_sql else []
        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        router.get_structure_timeline(1865, 'NexTrace_CD6', run_id='run-2')
        progress = router.get_structure_timeline_progress(1865, run_id='run-2', dbName='NexTrace_CD6')

    assert progress == {'processed': 0, 'total': 0, 'pct': 0.0, 'last_timestamp': None}


def test_pass_two_chunks_data_lookup_at_1000_segments():
    total = 1500
    main_rows = [(i, datetime(2021, 1, 1), i) for i in range(1, total + 1)]  # every fingerprint distinct -> every row is its own segment
    in_query_ids: list[list[int]] = []

    class Cursor:
        def __init__(self):
            self.batches = iter([main_rows, []])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            if ' IN (' in sql:
                in_query_ids.append(list(args[0]))
            return self
        def fetchone(self):
            return (total,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',)]
            if ' IN (' in self.last_sql:
                ids = in_query_ids[-1]
                return [(i, f'H{i},1') for i in ids]
            return []
        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        result = router.get_structure_timeline(1865, 'NexTrace_CD6')

    assert result['total_records'] == total
    assert len(result['segments']) == total
    assert len(in_query_ids) == 2
    assert len(in_query_ids[0]) == 1000
    assert len(in_query_ids[1]) == 500


def test_pass_two_missing_row_degrades_to_empty_headers():
    class Cursor:
        def __init__(self):
            self.batches = iter([[(1, datetime(2021, 1, 1, 8), 1)], []])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            return (1,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',)]
            if ' IN (' in self.last_sql:
                return []  # the one segment's row never comes back
            return []
        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        result = router.get_structure_timeline(1865, 'NexTrace_CD6')

    assert result['segments'][0]['headers'] == []
    assert result['segments'][0]['unmapped_headers'] == []
```

- [ ] **Step 2: Run the file to verify the rewritten/new tests fail**

Run: `cd backend && python -m pytest tests/test_structure_timeline.py -v`
Expected: FAIL — the 6 tests above fail (current code reads `DATA` as the 3rd tuple element and treats it as text, not an int fingerprint, and never issues an `IN (...)` query), `test_mapped_headers_returns_group_and_sorted_headers_without_scanning_buffer` still passes unaffected.

- [ ] **Step 3: Implement the two-pass scan**

In `_calculate_structure_timeline`, replace everything from the `cur.execute("""\n            SELECT ID, [Timestamp], CAST(DATA AS NVARCHAR(MAX))` query through the function's final `return {...}` with:

```python
cur.execute("""
    SELECT ID, [Timestamp],
           CHECKSUM(TRANSLATE(ISNULL(CAST(DATA AS NVARCHAR(MAX)), ''), '0123456789', '##########'))
    FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK)
    WHERE StationOP = ?
    ORDER BY [Timestamp], ID
    OPTION (MAXDOP 4)
""", station_op)
segments: list[dict] = []
total_records = 0
previous_fingerprint = None
while True:
    if pause is not None:
        pause.checkpoint()
    rows = cur.fetchmany(1000)
    if not rows:
        break
    for record_id, timestamp, fingerprint in rows:
        total_records += 1
        if segments and fingerprint == previous_fingerprint:
            segments[-1]['record_count'] += 1
            segments[-1]['last_timestamp'] = timestamp
            continue
        segments.append({
            'sample_id': record_id,
            'first_timestamp': timestamp,
            'last_timestamp': timestamp,
            'record_count': 1,
        })
        previous_fingerprint = fingerprint
    if progress_cb is not None:
        progress_cb(total_records, total_count, timestamp)

CHUNK = 1000
data_by_id: dict[int, str] = {}
for start in range(0, len(segments), CHUNK):
    chunk_ids = [seg['sample_id'] for seg in segments[start:start + CHUNK]]
    placeholders = ','.join('?' for _ in chunk_ids)
    cur.execute(
        f"SELECT ID, CAST(DATA AS NVARCHAR(MAX)) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID IN ({placeholders})",
        chunk_ids,
    )
    for row_id, row_data in cur.fetchall():
        data_by_id[row_id] = row_data

previous_headers: set[str] = set()
for i, seg in enumerate(segments):
    tokens, _ = _repair_glued_tokens(data_by_id.get(seg['sample_id']) or '')
    headers = tokens[0:len(tokens) - 1:2]
    seg['headers'] = headers
    seg['unmapped_headers'] = sorted(set(headers) - mapped_headers - {''})
    seg['new_headers_vs_previous'] = sorted(set(headers) - previous_headers) if i > 0 else []
    previous_headers = set(headers)

return {
    "station_op": station_op,
    "group_id": group_id,
    "mapped_headers": sorted(mapped_headers),
    "total_records": total_records,
    "segments": segments,
}
```

- [ ] **Step 4: Run the file to verify all tests pass**

Run: `cd backend && python -m pytest tests/test_structure_timeline.py -v`
Expected: PASS — all 7 tests (the 4 rewritten, the 2 new, plus `test_mapped_headers_returns_group_and_sorted_headers_without_scanning_buffer` unaffected).

- [ ] **Step 5: Run the whole backend suite**

Run: `cd backend && python -m pytest -q`
Expected: same baseline as before this change — the 29 pre-existing Windows tmpdir `PermissionError` collection errors in `test_drain_parallel.py`/`test_drain_recovery.py`/`test_process_reconnect.py` (unrelated, environment-only) still appear unchanged; no new failures.

- [ ] **Step 6: Commit**

```bash
git add backend/app/presentation/api/v1/trace_audit_router.py backend/tests/test_structure_timeline.py
git commit -m "perf: fingerprint-based structure timeline scan instead of full-row parsing"
```

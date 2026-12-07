from datetime import datetime
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from app.presentation.api.v1 import trace_audit_router as router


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
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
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


def test_fingerprint_oversplit_is_merged_by_real_headers():
    # The SQL fingerprint strips digits/punctuation before hashing, but it can still
    # assign two different fingerprints to rows that share the same real headers
    # (e.g. a free-text value differs). Pass 2 must merge such adjacent rows back
    # into one segment by comparing their actual parsed headers, not the fingerprint.
    class Cursor:
        def __init__(self):
            self.batches = iter([
                [
                    (1, datetime(2021, 1, 1, 8), 1),
                    (2, datetime(2021, 1, 1, 9), 2),  # different fingerprint, same real headers
                ],
                [],
            ])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
            return (2,) if 'COUNT(*)' in self.last_sql else (140,)

        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',), ('B',)]
            if ' IN (' in self.last_sql:
                return [(1, 'A,1,B,2'), (2, 'A,9,B,10')]
            return []

        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        result = router.get_structure_timeline(1865, 'NexTrace_CD6')

    assert result['total_records'] == 2
    assert len(result['segments']) == 1
    assert result['segments'][0]['record_count'] == 2
    assert result['segments'][0]['headers'] == ['A', 'B']
    assert result['segments'][0]['first_timestamp'] == datetime(2021, 1, 1, 8)
    assert result['segments'][0]['last_timestamp'] == datetime(2021, 1, 1, 9)


def test_legacy_fallback_when_translate_unavailable():
    class Cursor:
        def __init__(self):
            self.batches = iter([
                [
                    (1, datetime(2021, 1, 1, 8), 'A,1,B,2'),
                    (2, datetime(2021, 1, 1, 9), 'A,5,C,6'),
                ],
                [],
            ])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            if 'ProductMajorVersion' in self.last_sql:
                return (13,)  # SQL Server 2016 — no TRANSLATE()
            return (2,) if 'COUNT(*)' in self.last_sql else (140,)

        def fetchall(self):
            return [('A',), ('B',)] if 'NAME_IN_HEADER' in self.last_sql else []

        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        result = router.get_structure_timeline(1865, 'NexTrace_CD6')

    assert result['total_records'] == 2
    assert [segment['headers'] for segment in result['segments']] == [['A', 'B'], ['A', 'C']]
    assert result['segments'][1]['unmapped_headers'] == ['C']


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
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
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


def test_pass_two_checkpoints_pause_per_chunk():
    checkpoints = []

    class Pause:
        def checkpoint(self):
            checkpoints.append(1)

    total = 1500
    main_rows = [(i, datetime(2021, 1, 1), i) for i in range(1, total + 1)]

    class Cursor:
        def __init__(self):
            self.batches = iter([main_rows, []])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
            return (total,) if 'COUNT(*)' in self.last_sql else (140,)

        def fetchall(self):
            if 'NAME_IN_HEADER' in self.last_sql:
                return [('A',)]
            if ' IN (' in self.last_sql:
                return [(i, f'H{i},1') for i in range(1, total + 1)]
            return []

        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        router._calculate_structure_timeline(1865, 'NexTrace_CD6', Pause())

    # 2 checkpoints before the scan starts (existing: before connecting, before
    # COUNT(*)) + 2 pass-1 fetchmany iterations (1500 rows, then empty) + 2 pass-2
    # chunks of up to 1000 segments each.
    assert len(checkpoints) == 6


def test_structure_timeline_progress_tracks_running_scan_and_returns_404_when_unknown():
    class Cursor:
        def __init__(self):
            self.batches = iter([[(1, datetime(2021, 1, 1, 8), 1)], []])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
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

    # Each response must be an independent snapshot, not a view into the live registry.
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
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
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
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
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
            if 'ProductMajorVersion' in self.last_sql:
                return (15,)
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


def test_mapped_headers_returns_group_and_sorted_headers_without_scanning_buffer():
    executed = []

    class Cursor:
        def execute(self, sql, *args):
            executed.append(sql)
            return self

        def fetchone(self):
            return (140,)

        def fetchall(self):
            return [('B',), ('A',), (None,)]

    class Connection:
        closed = False

        def cursor(self):
            return Cursor()

        def close(self):
            self.closed = True

    conn = Connection()
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn):
        result = router.get_mapped_headers(1865, 'NexTrace_CD6')

    assert result == {'station_op': 1865, 'group_id': 140, 'mapped_headers': ['A', 'B']}
    assert not any('TA_BUFFER_TABLE' in sql for sql in executed)
    assert conn.closed

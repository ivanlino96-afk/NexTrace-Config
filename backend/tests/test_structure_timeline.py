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
                    (1, datetime(2021, 1, 1, 8), 'A,1,B,2'),
                    (2, datetime(2021, 1, 1, 9), 'A,3,B,4'),
                    (3, datetime(2021, 1, 1, 10), 'A,5,C,6'),
                    (4, datetime(2021, 1, 1, 11), 'A,7,,8'),
                    (5, datetime(2021, 1, 1, 12), 'A,9,B,10'),
                ],
                [],
            ])

        def execute(self, *args):
            return self

        def fetchone(self):
            return (140,)

        def fetchall(self):
            return [('A',), ('B',)]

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
    assert conn.closed


def test_timeline_reports_progress_via_callback():
    class Cursor:
        def __init__(self):
            self.batches = iter([
                [
                    (1, datetime(2021, 1, 1, 8), 'A,1,B,2'),
                    (2, datetime(2021, 1, 1, 9), 'A,3,B,4'),
                ],
                [
                    (3, datetime(2021, 1, 2, 8), 'A,5,B,6'),
                ],
                [],
            ])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            if 'COUNT(*)' in self.last_sql:
                return (3,)
            return (140,)  # id_GROUP lookup

        def fetchall(self):
            return [('A',), ('B',)]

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
            self.batches = iter([[(1, datetime(2021, 1, 1, 8), 'A,1,B,2')], []])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            return (1,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            return [('A',), ('B',)]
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
            return (0,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            return [('A',)]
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

import asyncio
from datetime import datetime
from threading import Event
from unittest.mock import patch

import pytest
from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.data.drain_state_store import DrainStateStore
from app.presentation.api.v1 import endpoints


@pytest.fixture
def store(tmp_path, monkeypatch):
    value = DrainStateStore(tmp_path / 'drains.db')
    monkeypatch.setattr(endpoints, '_DRAIN_STORE', value)
    monkeypatch.setattr(endpoints, '_drain_server_identity', lambda: 'sql-server')
    endpoints._DRAIN_RUNS.clear()
    endpoints._ACTIVE_DRAINS.clear()
    yield value
    endpoints._DRAIN_RUNS.clear()
    endpoints._ACTIVE_DRAINS.clear()


def saved_record():
    return {'run_id': 'run-1', 'station_op': 1880, 'db_name': 'CD6', 'server': 'sql-server',
            'chunk_size': 500, 'queue': False, 'date_from': None, 'date_to': None,
            'state': 'running', 'processed_total': 57, 'errors_total': 3, 'remaining': 100,
            'error_breakdown': [], 'cancel_requested': False}


def test_interrupted_runs_are_visible_after_fresh_store_instance(store):
    store.put('run-1', saved_record())
    fresh = DrainStateStore(store.path)
    assert fresh.get('run-1')['processed_total'] == 57
    recovered = endpoints.get_active_drains()['drains']
    assert len(recovered) == 1 and recovered[0]['interrupted'] is True
    store.update('run-1', {'state': 'finished'})
    assert endpoints.get_active_drains()['drains'] == []


def test_old_session_and_missing_permissions_block_recovery(store):
    class Cursor:
        def __init__(self, permission, active):
            self.permission, self.active, self.sql = permission, active, ''
        def execute(self, sql, *args):
            self.sql = sql
            return self
        def fetchone(self):
            return (self.permission, False) if 'HAS_PERMS' in self.sql else (self.active,)

    class Connection:
        def __init__(self, permission, active): self.cur = Cursor(permission, active)
        def cursor(self): return self.cur
        def close(self): pass

    with patch.object(endpoints, '_drain_conn_string', return_value='test'), patch.object(
        endpoints._pyodbc, 'connect', return_value=Connection(True, 1)
    ):
        with pytest.raises(HTTPException) as error:
            endpoints._verify_recovery_session('run-1', saved_record(), 'CD6')
        assert error.value.status_code == 409
    with patch.object(endpoints, '_drain_conn_string', return_value='test'), patch.object(
        endpoints._pyodbc, 'connect', return_value=Connection(False, 0)
    ):
        with pytest.raises(HTTPException) as error:
            endpoints._verify_recovery_session('run-1', saved_record(), 'CD6')
        assert error.value.status_code == 403


def test_recovery_does_not_count_idle_pooled_connections(store):
    with (
        patch.object(endpoints, '_drain_conn_string', return_value='test'),
        patch.object(endpoints._pyodbc, 'connect') as connect,
    ):
        cursor = connect.return_value.cursor.return_value
        cursor.fetchone.side_effect = [(True, False), (0,)]

        endpoints._verify_recovery_session('run-1', saved_record(), 'CD6')

        sql, application_name = cursor.execute.call_args.args
        assert application_name == endpoints._drain_application_name('run-1')
        assert "AND (s.status NOT IN ('sleeping', 'dormant')" in sql
        assert 's.open_transaction_count > 0' in sql
        assert 'sys.dm_exec_requests' in sql
        assert sql.count('?') == 1


def test_recovery_requires_explicit_request_and_matching_identity(store):
    store.put('run-1', saved_record())
    async def run():
        with patch.object(endpoints.db_manager, 'is_simulation', False):
            with pytest.raises(HTTPException) as error:
                await endpoints.drain_station(1880, 'run-1', 'CD6', 500, None, None)
            assert error.value.status_code == 409
            with pytest.raises(HTTPException) as error:
                await endpoints.drain_station(1870, 'run-1', 'CD6', 500, None, None, False, True)
            assert error.value.status_code == 409
    asyncio.run(run())


def test_cancelled_and_discarded_recoveries_cannot_resume(store):
    saved = saved_record()
    saved['cancel_requested'] = True
    store.put('run-1', saved)
    async def run():
        with patch.object(endpoints.db_manager, 'is_simulation', False):
            with pytest.raises(HTTPException) as error:
                await endpoints.drain_station(1880, 'run-1', 'CD6', 500, None, None, False, True)
            assert error.value.status_code == 409
    asyncio.run(run())
    with patch.object(endpoints, '_verify_recovery_session'):
        endpoints.discard_drain_recovery(endpoints.DrainCancelRequest(run_id='run-1'))
    assert store.get('run-1')['state'] == 'dismissed'


def test_snapshot_returns_without_holding_stream_and_stop_is_visible(store):
    async def run():
        endpoints._DRAIN_RUNS['other'] = {'identity': (1880, 'CD6', 500, None, None, False), 'state': 'running'}
        args = (1880, 'run-1', 'CD6', 500, None, None)
        with patch.object(endpoints.db_manager, 'is_simulation', False), patch.object(
            endpoints, '_is_parse_job_enabled', return_value=False
        ), patch.object(endpoints._pyodbc, 'connect') as connect:
            initial = await endpoints.drain_station(*args, queue=True, snapshot=True)
            assert initial['queued'] is True
            task = endpoints._DRAIN_RUNS['run-1']['task']
            assert endpoints.cancel_drain_station(endpoints.DrainCancelRequest(run_id='run-1'), BackgroundTasks()) == {'ok': True}
            stopping = await endpoints.drain_station(*args, queue=True, snapshot=True)
            assert stopping['cancel_requested'] is True
            assert stopping['cancel_requested_at'] == store.get('run-1')['cancel_requested_at']
            await asyncio.wait_for(task, timeout=2)
            final = await endpoints.drain_station(*args, queue=True, snapshot=True)
            assert final['cancelled'] is True
            connect.assert_not_called()

    asyncio.run(run())


@pytest.mark.parametrize('sql_state', ['HY008', '08S01'])
def test_stop_interrupts_the_current_batch_and_keeps_committed_progress(store, sql_state):
    running = Event()
    cancelled = Event()
    commands = []

    class Cursor:
        description = None

        def execute(self, sql, *args):
            commands.append(sql)
            if 'SELECT @@SPID' in sql:
                self.result = (132,)
            elif 'GROUP BY PROCESSING_ERROR' in sql:
                self.result = [(0, 96), (85, 1)] if cancelled.is_set() else [(0, 100)]
            elif 'EXEC dbo._TA_PARSE_RESULTS_NHC' in sql:
                running.set()
                if not cancelled.wait(timeout=3):
                    raise RuntimeError('The running SQL batch was never cancelled.')
                raise endpoints._pyodbc.Error(sql_state, 'The statement was cancelled.')
            else:
                self.result = []
            return self

        def cancel(self):
            cancelled.set()

        def fetchone(self):
            return self.result

        def fetchall(self):
            return self.result

        def close(self):
            pass

    class Connection:
        def cursor(self):
            return Cursor()

        def close(self):
            pass

    app = FastAPI()
    app.include_router(endpoints.router, prefix='/api/v1')
    app.dependency_overrides[endpoints.require_admin] = lambda: None
    params = {'station_op': 1645, 'db_name': 'NexTrace_CD6', 'run_id': 'run-1', 'snapshot': True}
    count_sql = 'GROUP BY PROCESSING_ERROR'
    rollback_sql = 'IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION'
    with (
        patch.object(endpoints.db_manager, 'is_simulation', False),
        patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
        patch.object(endpoints, '_drain_conn_string', return_value='test;'),
        patch.object(endpoints._pyodbc, 'connect', return_value=Connection()) as connect,
        TestClient(app) as client,
    ):
        assert client.get('/api/v1/parse/drain-station', params=params).status_code == 200
        assert running.wait(timeout=2)
        assert client.post('/api/v1/parse/drain-station/cancel', json={'run_id': 'run-1'}).json() == {'ok': True}
        client.portal.call(asyncio.wait_for, endpoints._DRAIN_RUNS['run-1']['task'], 2)
        result = client.get('/api/v1/parse/drain-station', params=params).json()
        assert result['done'] and result['cancelled']
        assert result['processed_total'] == 3
        assert result['errors_total'] == 1
        assert result['error_breakdown'] == [{'code': 85, 'count': 1}]
        assert result['remaining'] == 96
        assert store.get('run-1')['cancel_requested'] is True
        assert store.get('run-1')['state'] == 'finished'
        assert count_sql in commands[commands.index(rollback_sql) + 1]
        assert not any('KILL ' in sql for sql in commands)
        connect.assert_called_once()


@pytest.mark.parametrize(('counts', 'is_paused'), [
    ([(2, 5001)], True),
    ([(2, 5000), (1, 5001)], True),
    ([(1, 5000), (0, 5001)], True),
    ([(1, 5000), (0, 5000)], False),
    ([(1, 0), (0, 0)], False),
])
def test_drain_pauses_at_batch_boundary_only_when_error_12_exceeds_limit(store, counts, is_paused):
    batches = []
    other_errors = [(code, 6000) for code in range(20, 28)]

    class Cursor:
        description = None

        def execute(self, sql, *args):
            if 'SELECT @@SPID' in sql:
                self.result = (132,)
            elif 'GROUP BY PROCESSING_ERROR' in sql:
                assert args == (1685, datetime(2026, 1, 1), datetime(2026, 1, 1),
                                datetime(2026, 2, 1), datetime(2026, 2, 1))
                pending, error_12_count = counts[len(batches)]
                self.result = [*other_errors, (0, pending)]
                if error_12_count:
                    self.result.append((12, error_12_count))
            else:
                assert 'EXEC dbo._TA_PARSE_RESULTS_NHC' in sql
                batches.append(args)
            return self

        def fetchone(self):
            return self.result

        def fetchall(self):
            return self.result

        def nextset(self):
            return False

        def close(self):
            pass

    class Connection:
        def cursor(self):
            return Cursor()

        def close(self):
            pass

    async def run():
        args = (1685, 'run-1', 'NexTrace_CD6', 500, '2026-01-01', '2026-02-01')
        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test;'),
            patch.object(endpoints._pyodbc, 'connect', return_value=Connection()),
        ):
            await endpoints.drain_station(*args, snapshot=True)
            await asyncio.wait_for(endpoints._DRAIN_RUNS['run-1']['task'], 3)
            final = await endpoints.drain_station(*args, snapshot=True)
            assert len(batches) == len(counts) - 1
            assert final['done'] and not final.get('error')
            assert final.get('paused', False) is is_paused
            assert final['remaining'] == counts[-1][0]
            if is_paused:
                assert '5,001 records with error 12' in final['msg']
                assert {'code': 12, 'count': 5001} in final['error_breakdown']
                assert len(final['error_breakdown']) == 9
                saved = endpoints.get_active_drains()['drains'][0]
                assert saved['paused'] and saved['msg'] == final['msg']

    asyncio.run(run())


@pytest.mark.parametrize('kill_sent', [True, False])
def test_force_kill_checks_run_identity_in_its_database(store, monkeypatch, kill_sent):
    store.put('run-1', saved_record())
    endpoints._ACTIVE_DRAINS['run-1'] = {'run_id': 'run-1', 'db_name': 'CD6'}
    monkeypatch.setattr(endpoints, '_DRAIN_CANCEL', {})
    monkeypatch.setattr(endpoints, '_DRAIN_SPIDS', {'run-1': 123})
    with patch.object(endpoints, '_drain_conn_string', return_value='test') as conn_string, patch.object(
        endpoints._pyodbc, 'connect'
    ) as connect:
        cursor = connect.return_value.cursor.return_value
        cursor.fetchone.return_value = (kill_sent,)
        assert endpoints.force_kill_drain_station(endpoints.DrainCancelRequest(run_id='run-1')) == {
            'ok': True, 'kill_sent': kill_sent,
        }
        conn_string.assert_called_once_with('CD6')
        sql, spid, marker = cursor.execute.call_args.args
        assert 's.program_name = ? AND s.database_id = DB_ID()' in sql
        assert spid == 123 and marker == endpoints._drain_application_name('run-1')
        assert store.get('run-1')['cancel_requested'] is True


def test_new_run_cannot_bypass_an_interrupted_run_for_same_station(store):
    store.put('run-1', saved_record())
    async def run():
        with patch.object(endpoints.db_manager, 'is_simulation', False):
            with pytest.raises(HTTPException) as error:
                await endpoints.drain_station(1880, 'new-run', 'CD6', 500, None, None)
            assert error.value.status_code == 409
    asyncio.run(run())


def test_resume_keeps_checkpoint_and_finishes_without_replaying_active_worker(store):
    store.put('run-1', saved_record())

    class Cursor:
        description = None
        def execute(self, sql, *args):
            self.value = (123,) if 'SELECT @@SPID' in sql else []
            return self
        def fetchone(self): return self.value
        def fetchall(self): return self.value
        def close(self): pass

    class Connection:
        def cursor(self): return Cursor()
        def close(self): pass

    async def run():
        with patch.object(endpoints.db_manager, 'is_simulation', False), patch.object(
            endpoints, '_verify_recovery_session'
        ) as verify, patch.object(endpoints, '_is_parse_job_enabled', return_value=False), patch.object(
            endpoints, '_drain_conn_string', return_value='test;'
        ), patch.object(endpoints._pyodbc, 'connect', return_value=Connection()) as connect:
            response = await endpoints.drain_station(1880, 'run-1', 'CD6', 500, None, None, False, True)
            events = [event async for event in response.body_iterator]
            assert '"processed_total": 57' in events[-1]
            assert '"done": true' in events[-1]
            assert store.get('run-1')['state'] == 'finished'
            assert connect.call_count == 1 and 'APP=NHC_DRAIN_' in connect.call_args.args[0]
            verify.assert_called_once()
    asyncio.run(run())


@pytest.mark.parametrize('failure', ['error', 'stalled'])
def test_retry_of_terminal_drain_preserves_progress_and_deduplicates_requests(store, failure):
    record = saved_record()
    record.update(state='finished', terminal_event={'done': True, failure: True}, buffer_total=103)
    store.put('run-1', record)

    class Cursor:
        def execute(self, sql, *args):
            self.result = (123,) if 'SELECT @@SPID' in sql else [(85, 3)]
            return self

        def fetchone(self):
            return self.result

        def fetchall(self):
            return self.result

        def close(self):
            pass

    class Connection:
        def cursor(self):
            return Cursor()

        def close(self):
            pass

    async def collect(response):
        return [event async for event in response.body_iterator]

    async def run():
        args = (1880, 'run-1', 'CD6', 500, None, None)
        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_verify_recovery_session') as verify,
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test;'),
            patch.object(endpoints._pyodbc, 'connect', side_effect=[endpoints._pyodbc.Error('42000', 'Test query error'), Connection()]) as connect,
        ):
            replay = await endpoints.drain_station(*args)
            assert f'"{failure}": true' in (await collect(replay))[-1]
            first = await endpoints.drain_station(*args, recover=True, retry_id='attempt-one')
            events = await collect(first)
            assert 'Test query error' in events[-1]
            same = await endpoints.drain_station(*args, recover=True, retry_id='attempt-one')
            assert await collect(same) == [events[-1]]
            assert connect.call_count == 1
            second = await endpoints.drain_station(*args, recover=True, retry_id='attempt-two')
            events = await collect(second)
            assert '"processed_total": 157' in events[-1]
            assert '"remaining": 0' in events[-1]
            assert store.get('run-1')['state'] == 'finished'
            assert connect.call_count == verify.call_count == 2

    asyncio.run(run())

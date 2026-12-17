import asyncio
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import pytest
from fastapi import BackgroundTasks, HTTPException

from app.presentation.api.v1 import endpoints, trace_audit_router
from app.core.process_pause import ProcessPause
from app.data.drain_state_store import DrainStateStore


@pytest.fixture(autouse=True)
def isolated_drain_store(tmp_path, monkeypatch):
    monkeypatch.setattr(endpoints, '_DRAIN_STORE', DrainStateStore(tmp_path / 'drains.db'))
    monkeypatch.setattr(endpoints, '_drain_server_identity', lambda: 'test-server')


def test_drain_reconnect_does_not_start_another_worker():
    async def run():
        endpoints._DRAIN_RUNS.clear()
        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test'),
            patch.object(endpoints._pyodbc, 'connect', side_effect=ConnectionError('offline')) as connect,
        ):
            first = await endpoints.drain_station(1865, 'reconnect-test', 'db', 500, None, None)
            await asyncio.sleep(0.05)
            second = await endpoints.drain_station(1865, 'reconnect-test', 'db', 500, None, None)
            assert endpoints._DRAIN_RUNS['reconnect-test']['event'] is not None
            async def collect(response):
                return [event async for event in response.body_iterator]
            first_events = await asyncio.wait_for(collect(first), 3)
            second_events = await asyncio.wait_for(collect(second), 3)
            assert connect.call_count == 1
            assert 'offline' in first_events[-1]
            assert 'offline' in second_events[-1]
            with pytest.raises(HTTPException) as error:
                await endpoints.drain_station(1810, 'reconnect-test', 'db', 500, None, None)
            assert error.value.status_code == 409
        endpoints._DRAIN_RUNS.clear()

    asyncio.run(run())


def test_classification_reconnect_shares_worker():
    async def run():
        trace_audit_router._VARIANT_STREAMS.clear()
        with (
            patch.object(trace_audit_router, '_sim_check'),
            patch.object(trace_audit_router.db_manager, 'get_session', side_effect=ConnectionError('offline')) as session,
        ):
            first = await trace_audit_router.get_error_variants_stream(1865, 12, 'same-run')
            await asyncio.sleep(0.05)
            second = await trace_audit_router.get_error_variants_stream(1865, 12, 'same-run')
            first_events = [event async for event in first.body_iterator]
            second_events = [event async for event in second.body_iterator]
            assert session.call_count == 1
            assert 'offline' in first_events[-1]
            assert 'offline' in second_events[-1]
        trace_audit_router._VARIANT_STREAMS.clear()

    asyncio.run(run())


def test_classification_can_retry_a_failed_sql_session():
    async def run():
        trace_audit_router._VARIANT_STREAMS.clear()
        sql_error = endpoints._pyodbc.Error('08S01', 'Connection lost')
        with (
            patch.object(trace_audit_router, '_sim_check'),
            patch.object(trace_audit_router.db_manager, 'get_session', side_effect=[sql_error, RuntimeError('Next attempt')]) as session,
        ):
            first = await trace_audit_router.get_error_variants_stream(1865, 12, 'retry-run')
            first_events = [event async for event in first.body_iterator]
            assert '"retryable": true' in first_events[-1]
            second = await trace_audit_router.get_error_variants_stream(1865, 12, 'retry-run')
            second_events = [event async for event in second.body_iterator]
            assert 'Next attempt' in second_events[-1]
            assert session.call_count == 2
        trace_audit_router._VARIANT_STREAMS.clear()

    asyncio.run(run())


def test_drain_retries_transient_sql_connection_twice():
    async def run():
        endpoints._DRAIN_RUNS.clear()
        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test'),
            patch.object(endpoints._time, 'sleep'),
            patch.object(endpoints._pyodbc, 'connect', side_effect=endpoints._pyodbc.Error('08001', 'offline')) as connect,
        ):
            response = await endpoints.drain_station(1865, 'sql-retry-test', 'db', 500, None, None)
            async def collect():
                return [event async for event in response.body_iterator]
            events = await asyncio.wait_for(collect(), 5)
            assert connect.call_count == 3
            assert '"retry_attempt": 1' in events[0]
            assert '"retry_attempt": 2' in events[1]
            assert '"error": true' in events[-1]
        endpoints._DRAIN_RUNS.clear()

    asyncio.run(run())


@pytest.mark.parametrize('automatic', [True, False])
def test_drain_resumes_after_sql_disconnect_during_batch(automatic):
    run_id = 'batch-disconnect'
    batch_seconds = [10, 2, 2, 2, 2, 2, 600, 1]
    remaining = len(batch_seconds)
    now = 1000.0
    closed = []
    executed = []

    def advance(seconds):
        nonlocal now
        now += seconds

    class Cursor:
        description = None

        def __init__(self, disconnect):
            self.disconnect = disconnect

        def execute(self, sql, *args):
            nonlocal remaining
            if 'SELECT @@SPID' in sql:
                self.result = (123,)
            elif 'GROUP BY PROCESSING_ERROR' in sql:
                self.result = [(0, remaining)]
            else:
                advance(batch_seconds[len(executed)])
                executed.append(args)
                remaining -= 1
            return self

        def fetchone(self):
            return self.result

        def fetchall(self):
            return self.result

        def nextset(self):
            if self.disconnect and len(executed) == 7:
                raise endpoints._pyodbc.Error('08S01', 'Connection lost after commit')
            return False

        def close(self):
            pass

    class Connection:
        def __init__(self, disconnect):
            self.disconnect = disconnect

        def cursor(self):
            return Cursor(self.disconnect)

        def close(self):
            closed.append(self.disconnect)

    def verify(*args):
        assert closed == [True]

    async def collect(response):
        return [json.loads(event[6:]) async for event in response.body_iterator if event.startswith('data: ')]

    async def run():
        endpoints._DRAIN_RUNS.clear()
        connections = [Connection(True)]
        if not automatic:
            connections.extend([endpoints._pyodbc.Error('08001', 'Offline')] * 2)
        connections.append(Connection(False))
        args = (1865, run_id, 'db', 500, '2022-07-01', '2022-07-21')
        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test'),
            patch.object(endpoints, '_verify_recovery_session', side_effect=verify) as guard,
            patch.object(endpoints, '_time') as clock,
            patch.object(endpoints._pyodbc, 'connect', side_effect=connections) as connect,
        ):
            clock.time.side_effect = lambda: now
            clock.monotonic.side_effect = lambda: now
            clock.sleep.side_effect = advance
            first = await endpoints.drain_station(*args)
            events = await asyncio.wait_for(collect(first), 5)
            completed = [event for event in events if 'chunk_attempted' in event]
            assert completed[0]['recent_records_per_minute'] == 6
            assert completed[4]['recent_records_per_minute'] == pytest.approx(5 * 60 / 18)
            assert completed[5]['recent_records_per_minute'] == 30
            assert all(event['recent_records_per_minute'] is None for event in events if event.get('retry_attempt'))
            if not automatic:
                assert events[-1]['recoverable']
                assert events[-1]['recent_records_per_minute'] is None
                saved = endpoints.get_active_drains()['drains'][0]
                assert saved['interrupted'] and saved['run_id'] == run_id
                assert clock.sleep.call_args_list[1].args == (5,)
                resumed = await endpoints.drain_station(*args, recover=True)
                events = await asyncio.wait_for(collect(resumed), 5)
            assert clock.sleep.call_args_list[0].args == (2,)
            assert events[-1]['done'] and not events[-1].get('error')
            assert events[-1]['processed_total'] == len(batch_seconds)
            assert events[-1]['remaining'] == 0
            assert events[-1]['recent_records_per_minute'] == 60
            assert executed == [executed[0]] * len(batch_seconds)
            assert guard.call_count == (1 if automatic else 3)
            assert connect.call_count == (2 if automatic else 4)
            reattached = await endpoints.drain_station(*args, recover=True)
            assert await collect(reattached) == [events[-1]]
        endpoints._DRAIN_RUNS.clear()

    asyncio.run(run())


def test_queue_starts_one_drain_for_each_freed_slot():
    async def run():
        endpoints._DRAIN_RUNS.clear()
        endpoints._ACTIVE_DRAINS.clear()
        endpoints._DRAIN_QUEUE.clear()
        starts = {op: threading.Event() for op in (1, 2, 3, 4, 5, 6)}
        releases = {op: threading.Event() for op in starts}

        class Cursor:
            def __init__(self):
                self.op = None
                self.done = False
                self.description = None

            def execute(self, sql, *args):
                if 'SELECT @@SPID' in sql:
                    self.result = (123,)
                elif 'GROUP BY PROCESSING_ERROR' in sql:
                    self.op = args[0]
                    self.result = [] if self.done else [(0, 1)]
                else:
                    starts[self.op].set()
                    if not releases[self.op].wait(8):
                        raise TimeoutError('test drain timed out')
                    self.done = True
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

        async def wait_for_event(event):
            for _ in range(50):
                if event.is_set():
                    return
                await asyncio.sleep(0.1)
            raise AssertionError('drain did not start')

        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test'),
            patch.object(endpoints._pyodbc, 'connect', side_effect=lambda *args, **kwargs: Connection()),
        ):
            try:
                await endpoints.drain_station(1, 'first', 'db', 500, None, None, False)
                await endpoints.drain_station(2, 'second', 'db', 500, None, None, False)
                await wait_for_event(starts[1])
                await wait_for_event(starts[2])
                await endpoints.drain_station(3, 'third', 'db', 500, None, None, True)
                await endpoints.drain_station(4, 'fourth', 'db', 500, None, None, True)
                await endpoints.drain_station(5, 'cancelled', 'db', 500, None, None, True)
                endpoints.cancel_drain_station(endpoints.DrainCancelRequest(run_id='cancelled'), BackgroundTasks())
                await asyncio.sleep(0.1)
                assert not starts[3].is_set() and not starts[4].is_set()
                assert [item['run_id'] for item in endpoints.get_active_drains()['drains'] if item.get('queued')] == ['third', 'fourth']
                await endpoints.drain_station(6, 'manual', 'db', 500, None, None, False)
                await wait_for_event(starts[6])
                releases[1].set()
                await wait_for_event(starts[3])
                assert not starts[4].is_set()
                releases[2].set()
                await wait_for_event(starts[4])
                assert not starts[5].is_set()
            finally:
                for release in releases.values():
                    release.set()
                for _ in range(50):
                    if not endpoints._DRAIN_TASKS:
                        break
                    await asyncio.sleep(0.1)
                endpoints._DRAIN_RUNS.clear()
                endpoints._ACTIVE_DRAINS.clear()
                endpoints._DRAIN_QUEUE.clear()

    asyncio.run(run())


def test_timeline_reconnect_shares_in_progress_result():
    trace_audit_router._STRUCTURE_TIMELINE_RUNS.clear()
    entered = threading.Event()
    release = threading.Event()
    result = {'segments': ['same result']}

    def calculate(*args):
        entered.set()
        assert release.wait(5)
        return result

    with patch.object(trace_audit_router, '_calculate_structure_timeline', side_effect=calculate) as mock:
        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(trace_audit_router.get_structure_timeline, 1865, 'db', 'same-run')
            assert entered.wait(5)
            second = pool.submit(trace_audit_router.get_structure_timeline, 1865, 'db', 'same-run')
            release.set()
            assert first.result(timeout=5) == result
            assert second.result(timeout=5) == result
        assert mock.call_count == 1
    trace_audit_router._STRUCTURE_TIMELINE_RUNS.clear()


def test_timeline_reconnect_retries_after_sql_unavailable():
    trace_audit_router._STRUCTURE_TIMELINE_RUNS.clear()
    result = {'segments': []}
    with patch.object(trace_audit_router, '_calculate_structure_timeline', side_effect=[HTTPException(503), result]) as calculate:
        with pytest.raises(HTTPException):
            trace_audit_router.get_structure_timeline(1865, 'db', 'retry-run')
        assert trace_audit_router.get_structure_timeline(1865, 'db', 'retry-run') == result
        assert calculate.call_count == 2
    trace_audit_router._STRUCTURE_TIMELINE_RUNS.clear()


@pytest.mark.parametrize('restart,disconnect,first_batch_error', [
    (False, False, False), (True, False, False), (False, True, False), (False, False, True),
])
def test_pause_drain_finishes_the_batch_and_recovers_the_same_checkpoint(restart, disconnect, first_batch_error):
    run_id = 'manual-pause'
    first_batch = threading.Event()
    release = threading.Event()
    closing = threading.Event()
    release_close = threading.Event()
    batches = []
    available = 2
    error_count = 0

    class Cursor:
        description = None

        def execute(self, sql, *args):
            nonlocal available, error_count
            if 'SELECT @@SPID' in sql:
                self.result = (123,)
            elif 'GROUP BY PROCESSING_ERROR' in sql:
                self.result = [(0, available)]
                if error_count:
                    self.result.append((12, error_count))
            else:
                batches.append(args)
                if len(batches) == 1:
                    first_batch.set()
                    assert release.wait(5)
                    error_count = int(first_batch_error)
                available -= 1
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
            if disconnect and len(batches) == 1:
                closing.set()
                assert release_close.wait(5)

    async def last_event(response):
        events = [json.loads(event[6:]) async for event in response.body_iterator if event.startswith('data: ')]
        return events[-1]

    async def run():
        nonlocal available, error_count
        args = (1865, run_id, 'db', 1, '2022-07-01', '2022-07-21')
        with (
            patch.object(endpoints.db_manager, 'is_simulation', False),
            patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
            patch.object(endpoints, '_drain_conn_string', return_value='test'),
            patch.object(endpoints, '_verify_recovery_session') as verify,
            patch.object(endpoints._pyodbc, 'connect', side_effect=lambda *a, **k: Connection()),
        ):
            try:
                response = await endpoints.drain_station(*args)
                assert await asyncio.to_thread(first_batch.wait, 5)
                await endpoints.pause_drain_station(endpoints.DrainCancelRequest(run_id=run_id))
                release.set()
                if disconnect:
                    reader = asyncio.create_task(last_event(response))
                    assert await asyncio.to_thread(closing.wait, 5)
                    reader.cancel()
                    with pytest.raises(asyncio.CancelledError):
                        await reader
                    assert not endpoints._DRAIN_RUNS[run_id]['task'].cancelled()
                    release_close.set()
                    paused = endpoints._DRAIN_STORE.get(run_id)['terminal_event']
                else:
                    paused = await asyncio.wait_for(last_event(response), 5)
                assert paused['paused'] and paused['processed_total'] == int(not first_batch_error) and paused['remaining'] == 1
                expected_errors = [{'code': 12, 'count': 1}] if first_batch_error else []
                assert paused['errors_total'] == int(first_batch_error)
                assert paused['error_breakdown'] == expected_errors
                assert len(batches) == 1
                await endpoints._DRAIN_RUNS[run_id]['task']
                if restart:
                    endpoints._DRAIN_RUNS.clear()
                saved = endpoints.get_active_drains()['drains'][0]
                assert saved['paused'] and not saved['interrupted'] and saved['run_id'] == run_id
                assert saved['error_breakdown'] == expected_errors
                available += error_count
                error_count = 0
                resumed = await endpoints.drain_station(*args, recover=True, retry_id='manual-resume')
                final = await asyncio.wait_for(last_event(resumed), 5)
                assert final['done'] and final['processed_total'] == 2 and final['remaining'] == 0
                assert batches[0] == batches[1]
                verify.assert_called_once()
                assert not verify.call_args.kwargs
                await endpoints._DRAIN_RUNS[run_id]['task']
            finally:
                release.set()
                release_close.set()
                endpoints._DRAIN_RUNS.pop(run_id, None)

    asyncio.run(run())


@pytest.mark.parametrize('timeline', [False, True])
def test_audit_pause_controls_the_existing_run_and_its_workers(timeline, monkeypatch):
    pause = ProcessPause()
    workers = threading.Event()
    run = {'pause': pause, 'finished_at': None}
    variants = {('db', 1865, 12, 'variant'): run}
    timelines = {('db', 1865, 'timeline'): run}
    monkeypatch.setattr(trace_audit_router, '_VARIANT_STREAMS', {} if timeline else variants)
    monkeypatch.setattr(trace_audit_router, '_STRUCTURE_TIMELINE_RUNS', timelines if timeline else {})
    run_id = 'timeline' if timeline else 'variant'
    entered = threading.Event()

    def set_paused(value):
        request = trace_audit_router.AuditProcessPauseRequest(run_id=run_id, paused=value)
        asyncio.run(trace_audit_router.set_audit_process_paused(request))

    def checkpoint():
        entered.set()
        pause.checkpoint()

    with pause.worker_gate(workers), ThreadPoolExecutor(max_workers=1) as pool:
        set_paused(True)
        assert not workers.is_set()
        wait = pool.submit(checkpoint)
        try:
            assert entered.wait(5) and not wait.done()
        finally:
            set_paused(False)
        wait.result(timeout=5)
        assert workers.is_set()

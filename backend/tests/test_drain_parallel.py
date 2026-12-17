import asyncio
import threading
from datetime import datetime
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from app.data.drain_state_store import DrainStateStore
from app.presentation.api.v1 import endpoints


@pytest.fixture(autouse=True)
def isolated_drain_store(tmp_path, monkeypatch):
    monkeypatch.setattr(endpoints, '_DRAIN_STORE', DrainStateStore(tmp_path / 'drains.db'))
    monkeypatch.setattr(endpoints, '_drain_server_identity', lambda: 'test-server')


def day(n):
    return None if n is None else datetime(2026, 1, n)


@pytest.mark.parametrize('a_from,a_to,b_from,b_to,expected', [
    (None, None, 1, 2, True),
    (1, 2, 2, 3, False),
    (1, 3, 2, 4, True),
    (3, None, 1, 2, False),
    (3, None, 1, 4, True),
])
def test_ranges_overlap(a_from, a_to, b_from, b_to, expected):
    assert endpoints._drain_ranges_overlap(day(a_from), day(a_to), day(b_from), day(b_to)) is expected
    assert endpoints._drain_ranges_overlap(day(b_from), day(b_to), day(a_from), day(a_to)) is expected


class DrainHarness:
    def __init__(self):
        self.releases = {}

    def fake_connect(self, conn_str, **kwargs):
        for run_id, event in self.releases.items():
            if endpoints._drain_application_name(run_id) in conn_str:
                event.wait(8)
        raise ConnectionError('test drain finished')

    async def start(self, run_id, op, date_from, date_to, queue=False):
        self.releases[run_id] = threading.Event()
        return await endpoints.drain_station(op, run_id, 'db', 500, date_from, date_to, queue)

    async def finish(self):
        for event in self.releases.values():
            event.set()
        for _ in range(50):
            if not endpoints._DRAIN_TASKS:
                break
            await asyncio.sleep(0.1)
        endpoints._DRAIN_RUNS.clear()
        endpoints._ACTIVE_DRAINS.clear()
        endpoints._DRAIN_QUEUE.clear()


def patched(harness):
    return (
        patch.object(endpoints.db_manager, 'is_simulation', False),
        patch.object(endpoints, '_is_parse_job_enabled', return_value=False),
        patch.object(endpoints, '_drain_conn_string', return_value='test;'),
        patch.object(endpoints._pyodbc, 'connect', side_effect=harness.fake_connect),
    )


def test_same_op_disjoint_ranges_start_together():
    async def run():
        endpoints._DRAIN_RUNS.clear()
        harness = DrainHarness()
        p1, p2, p3, p4 = patched(harness)
        with p1, p2, p3, p4:
            try:
                await harness.start('a', 1870, '2026-01-01', '2026-01-02')
                await harness.start('b', 1870, '2026-01-02', '2026-01-03')
                with pytest.raises(HTTPException) as overlap:
                    await harness.start('c', 1870, '2026-01-01T12:00:00', '2026-01-02T12:00:00')
                assert overlap.value.status_code == 409
                with pytest.raises(HTTPException) as full:
                    await harness.start('d', 1870, None, None)
                assert full.value.status_code == 409
                await harness.start('e', 1871, '2026-01-01', '2026-01-02')
            finally:
                await harness.finish()

    asyncio.run(run())


def test_queued_run_waits_for_every_running_run_of_the_same_op():
    async def run():
        endpoints._DRAIN_RUNS.clear()
        endpoints._DRAIN_QUEUE.clear()
        harness = DrainHarness()
        p1, p2, p3, p4 = patched(harness)
        with p1, p2, p3, p4:
            try:
                await harness.start('a', 1870, '2026-01-01', '2026-01-02')
                await harness.start('x', 1871, None, None)
                await harness.start('y', 1872, None, None)
                await harness.start('g', 1870, '2026-01-05', '2026-01-06', queue=True)
                harness.releases['x'].set()
                await asyncio.sleep(1.6)
                assert endpoints._DRAIN_RUNS['a']['state'] == 'running'
                assert endpoints._DRAIN_RUNS['g']['state'] == 'queued'
                harness.releases['a'].set()
                for _ in range(50):
                    if endpoints._DRAIN_RUNS['g']['state'] == 'running':
                        break
                    await asyncio.sleep(0.1)
                assert endpoints._DRAIN_RUNS['g']['state'] == 'running'
            finally:
                await harness.finish()

    asyncio.run(run())

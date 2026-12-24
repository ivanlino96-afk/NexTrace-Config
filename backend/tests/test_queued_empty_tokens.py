from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from pyodbc import OperationalError as OdbcOperationalError
from sqlalchemy.exc import OperationalError

from app.data.repositories.queued_empty_tokens import QUEUED_EMPTY_TOKEN_PAGE_SIZE
from app.data.repositories.sql_repositories import TraceRepositoryImpl
from app.presentation.api.v1 import trace_audit_router
from app.usecases.hierarchy_usecases import TraceAuditUseCase


def make_repository():
    driver = SimpleNamespace(timeout=15)
    connection = Mock(connection=SimpleNamespace(driver_connection=driver), invalidated=False)
    session = Mock()
    session.connection.return_value = connection
    return TraceRepositoryImpl(session), connection, driver


def test_page_without_matches_still_advances_the_scan():
    repo, connection, driver = make_repository()
    connection.execute.return_value.one.return_value = (0, None, QUEUED_EMPTY_TOKEN_PAGE_SIZE, 30, 50)

    page = repo.preview_queued_empty_token_repair('NexTrace_CD6', 1247, after_id=0)

    assert page.records == 0
    assert page.sql is None
    assert page.next_after_id == 30
    assert page.through_id == 50
    assert driver.timeout == 15


def test_last_page_bounds_cleanup_by_the_latest_match():
    repo, connection, _ = make_repository()
    connection.execute.return_value.one.return_value = (1, 44, 5, 50, 50)

    page = repo.preview_queued_empty_token_repair('NexTrace_CD6', 1247, after_id=30, through_id=50)

    assert page.records == 1 and page.scanned == 5 and page.next_after_id is None
    assert 'b.StationOP = 1247 AND b.PROCESSING_ERROR = 0 AND b.ID <= 44' in page.sql
    assert connection.execute.call_args.args[1] == {'station_op': 1247, 'after_id': 30, 'through_id': 50}


def test_preview_response_preserves_existing_clients_and_exposes_page_cursor(monkeypatch):
    repo, connection, _ = make_repository()
    use_case = TraceAuditUseCase(repo)
    endpoint = trace_audit_router.preview_queued_empty_token_repair
    monkeypatch.setattr(trace_audit_router, '_sim_check', lambda: None)

    connection.execute.return_value.one.return_value = (0, None)
    legacy = endpoint(1247, 'NexTrace_CD6', None, None, use_case)
    assert legacy.model_dump(exclude_unset=True) == {'records': 0, 'sql': None}

    connection.execute.return_value.one.return_value = (0, None, 3, 50, 50)
    page = endpoint(1247, 'NexTrace_CD6', 42, 50, use_case)
    assert page.model_dump(exclude_unset=True) == {
        'records': 0, 'sql': None, 'scanned': 3, 'next_after_id': None, 'through_id': 50,
    }


def test_invalidated_connection_preserves_timeout_and_returns_retryable_error(monkeypatch):
    repo, connection, driver = make_repository()
    timeout = OperationalError(None, None, OdbcOperationalError('HYT00', 'Query timeout expired'), connection_invalidated=True)

    def time_out(*_):
        connection.invalidated = True
        raise timeout

    connection.execute.side_effect = time_out
    monkeypatch.setattr(trace_audit_router, '_sim_check', lambda: None)

    with pytest.raises(HTTPException) as failure:
        trace_audit_router.preview_queued_empty_token_repair(1247, 'NexTrace_CD6', 0, None, TraceAuditUseCase(repo))

    assert failure.value.status_code == 503
    assert failure.value.__cause__ is timeout
    assert driver.timeout == 45

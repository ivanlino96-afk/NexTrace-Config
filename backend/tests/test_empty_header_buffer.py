from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from pydantic import ValidationError

from app.data.repositories.empty_header_buffer import PAGE_SIZE, empty_header_scan_sql, empty_header_update_sql
from app.data.repositories.sql_repositories import TraceRepositoryImpl
from app.domain.entities import EmptyHeaderBufferScope, EmptyHeaderRename
from app.presentation.schemas.hierarchy_schemas import EmptyHeaderBufferScanRequest


def test_scan_advances_past_unmatched_page_and_bounds_repair_to_matching_ids():
    driver = SimpleNamespace(timeout=20)
    connection = Mock(connection=SimpleNamespace(driver_connection=driver), invalidated=False)
    session = Mock()
    session.connection.return_value = connection
    connection.execute.return_value.all.side_effect = [
        [(None, 0, None, PAGE_SIZE, 30_000, 80_000, 2)],
        [(0, 2, 39_000, 4, 80_000, 80_000, 0), (85, 1, 41_000, 4, 80_000, 80_000, 0),
         (None, 1, 48_000, 4, 80_000, 80_000, 0)],
    ]
    repo = TraceRepositoryImpl(session)
    scope = EmptyHeaderBufferScope('SD803466X01', ['TORQUE', ''], [EmptyHeaderRename(1, 'Eng', False)])

    first = repo.scan_empty_header_buffer_page('NexTrace_CD6', 1255, scope, 0, None)
    assert first.scanned == PAGE_SIZE and first.next_after_id == 30_000 and first.through_id == 80_000
    assert not first.counts and first.sql is None
    assert first.incompatible_records == 2

    last = repo.scan_empty_header_buffer_page('NexTrace_CD6', 1255, scope, first.next_after_id, first.through_id)
    assert [(c.error_code, c.records) for c in last.counts] == [(0, 2), (85, 1), (None, 1)]
    assert last.next_after_id is None and 'b.ID <= 48000' in last.sql
    assert driver.timeout == 20


def test_update_only_renames_blank_headers_and_preserves_values_and_other_statuses():
    scope = EmptyHeaderBufferScope('SD803466X01', ['A%_[]', '', ''], [EmptyHeaderRename(1, "Part's time", True)])
    sql = empty_header_update_sql('NexTrace_CD6', 1255, scope, 44)
    assert 'WHEN 2 THEN N\'Part\'\'s time\' ELSE token.[value]' in sql
    assert "LIKE N'A~%~_~[],%,,%,,%' ESCAPE N'~'" in sql
    assert 'token.[key]) IN (3)' in sql
    assert "b.StationID = N'SD803466X01' AND b.PROCESSING_ERROR <> 12 AND b.ID <= 44" in sql
    assert 'SET PROCESSING_ERROR' not in sql and ', PROCESSING_ERROR =' not in sql


@pytest.mark.parametrize(('position', 'name'), [(0, 'Other'), (1, 'torque'), (1, ','), (2, 'Other')])
def test_scan_rejects_renames_that_cannot_be_safely_reused(position, name):
    with pytest.raises(ValidationError):
        EmptyHeaderBufferScanRequest(db_name='Line', scope={
            'station_id': 'SD803466X01', 'headers': ['TORQUE', ''],
            'renames': [{'pair_index': position, 'new_name': name, 'numeric': False}],
        })


def test_duplicate_repair_targets_numeric_values_at_the_two_positions_across_all_states():
    header = 'RIGHT RIVET POSITION'
    scope = EmptyHeaderBufferScanRequest(db_name='Line', scope={
        'station_id': 'SD803099X01', 'headers': [header, 'EFFORT', header], 'mode': 'duplicate',
        'renames': [{'pair_index': index, 'new_name': f'{header} {suffix}', 'numeric': True}
                    for index, suffix in [(0, 'MAX'), (2, 'MIN')]],
    }).scope
    scan = empty_header_scan_sql('Line', scope)
    update = empty_header_update_sql('Line', 1490, scope, 44)
    for sql in (scan, update):
        assert 'PROCESSING_ERROR <>' not in sql
        assert f"LIKE N'{header},%,EFFORT,%,{header},%'" in sql
        assert 'token.[key]) IN (1, 5)' in sql
        assert 'TRY_CONVERT(float' in sql
    assert 'GROUP BY b.PROCESSING_ERROR' in scan
    assert f"WHEN 0 THEN N'{header} MAX' WHEN 4 THEN N'{header} MIN' ELSE token.[value]" in update
    assert 'PROCESSING_ERROR' not in update and 'Counter' not in update


@pytest.mark.parametrize(('headers', 'new_name'), [(['A', 'B'], 'C'), (['A', 'A', 'B'], 'B')])
def test_duplicate_scan_rejects_unique_source_or_duplicate_result(headers, new_name):
    with pytest.raises(ValidationError):
        EmptyHeaderBufferScanRequest(db_name='Line', scope={
            'station_id': 'SD803099X01', 'headers': headers, 'mode': 'duplicate',
            'renames': [{'pair_index': 1, 'new_name': new_name, 'numeric': False}],
        })

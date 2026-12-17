import asyncio
import gzip
import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from pyodbc import IntegrityError

from app.core import variant_parse_worker as worker
from app.presentation.api.v1 import trace_audit_router as router


@pytest.mark.parametrize('classify', [router._accumulate_row, worker._accumulate_row])
def test_groups_use_complete_ordered_structure(classify):
    groups = {}
    for record in [
        (1, ',11,A,12', 'unknown', '2022-01-01 10:00:00.000'),
        (2, ',21,B,22', 'unknown', '2022-01-01 10:01:00.000'),
        (3, ',31,A,32', 'unknown', '2022-01-01 10:02:00.000'),
    ]:
        classify(record, groups)
    assert len(groups) == 2
    assert sorted(len(group['ids']) for group in groups.values()) == [1, 2]
    assert {tuple(group['headers']) for group in groups.values()} == {('', 'A'), ('', 'B')}


@pytest.mark.parametrize('classify', [router._accumulate_row, worker._accumulate_row])
def test_groups_distinguish_trailing_header_and_order(classify):
    groups = {}
    classify((1, 'A,1,B,2,C', '', None), groups)
    classify((2, 'A,1,B,2,D', '', None), groups)
    classify((3, 'B,2,A,1,C', '', None), groups)
    assert len(groups) == 3


@pytest.mark.parametrize('classify', [router._accumulate_row, worker._accumulate_row])
def test_same_structure_at_different_stations_is_separated(classify):
    groups = {}
    classify((1, 'A,1', '', None, 'S1'), groups)
    classify((2, 'A,2', '', None, 'S2'), groups)
    assert {group['station_id'] for group in groups.values()} == {'S1', 'S2'}


def test_mapping_status_uses_each_station_group():
    groups = {
        ('no_mapping', ('S1', 'A')): {'variant': 'no_mapping', 'station_id': 'S1'},
        ('no_mapping', ('S2', 'A')): {'variant': 'no_mapping', 'station_id': 'S2'},
    }
    session = MagicMock()
    session.execute.return_value.fetchall.return_value = [('S1', 143, 0), ('S2', 144, 1)]
    router._classify_mapping_status(groups, 1880, 12, session)
    assert [group['variant'] for group in groups.values()] == ['no_mapping', 'missing_columns']


@pytest.mark.parametrize(('rows', 'expected'), [
    ([('S1', 143, 0)], 'no_mapping'),
    ([('S1', 143, 1)], 'missing_columns'),
    ([('S1', 143, 0), ('S2', 144, 1)], 'mapping_review'),
    ([], 'mapping_review'),
])
def test_mapping_label_reflects_actual_group_configuration(rows, expected):
    groups = {('no_mapping', ('A',)): {'variant': 'no_mapping'}}
    session = MagicMock()
    session.execute.return_value.fetchall.return_value = rows
    router._classify_mapping_status(groups, 1880, 12, session)
    assert next(iter(groups.values()))['variant'] == expected


def test_reclassifies_modified_data_even_when_row_count_is_unchanged():
    sample = [(1, ',1,A,2', '', None)]

    def read_current(*args, **kwargs):
        result = {}
        for row in sample:
            router._accumulate_row(row, result)
        return result

    with patch.object(router, '_fetch_and_group', side_effect=read_current), patch.object(
        router, '_load_variant_cache', side_effect=AssertionError('stale cache must not be used')
    ):
        first = router._fetch_and_group_incremental(None, 1880, 12, 1, 1, 1, 1, lambda _: None)
        sample[0] = (1, ',1,B,2', '', None)
        second = router._fetch_and_group_incremental(None, 1880, 12, 1, 1, 1, 1, lambda _: None)
    assert next(iter(first.values()))['headers'] == ['', 'A']
    assert next(iter(second.values()))['headers'] == ['', 'B']


def test_classification_does_not_chase_new_buffer_records():
    with patch.object(router, '_fetch_and_group', return_value={}) as fetch:
        progress = MagicMock()
        assert router._fetch_and_group_incremental(None, 1880, 12, 0, None, None, 1, progress) == {}
        fetch.assert_not_called()
        router._fetch_and_group_incremental(None, 1880, 12, 20, 1, 25, 1, progress)
        assert fetch.call_args.kwargs['id_hi'] == 25


@pytest.mark.parametrize('version', [(15, 0), (12, 0)])
def test_variant_read_reports_progress_between_bounded_batches(version):
    ts = '2026-12-10 11:52:00.000'
    rows = [(10, 'Torsión,2', "Header O'Reilly", ts, 'SD1'), (12, 'B,3', '', ts, 'SD1'), (20, 'Torsión,4', '', None, None)]
    session = MagicMock()
    session.get_bind.return_value.dialect = SimpleNamespace(name='mssql', server_version_info=version)
    responses = []
    for batch in (rows[:2], rows[2:]):
        result = MagicMock()
        result.fetchall.return_value = batch
        records = [dict(zip(('ID', 'DATA', 'ERROR_MESSAGE', 'Timestamp', 'StationID'), row)) for row in batch]
        result.scalar_one.return_value = gzip.compress(json.dumps(records, ensure_ascii=False).encode('utf-16-le'))
        responses.append(result)
    session.execute.side_effect = responses
    progress = MagicMock()

    actual = router._fetch_and_group(session, 1685, 12, id_lo=9, id_hi=20, chunk_size=2, on_progress=progress)
    expected = {}
    for row in rows:
        router._accumulate_row(row, expected)

    assert actual == expected
    assert [c.args for c in progress.call_args_list] == [(2,), (1,)]
    assert [c.args[1] for c in session.execute.call_args_list] == [
        {'op': 1685, 'ec': 12, 'id_hi': 20, 'last_id': 9},
        {'op': 1685, 'ec': 12, 'id_hi': 20, 'last_id': 12},
    ]
    assert ('COMPRESS' in str(session.execute.call_args.args[0])) is (version[0] >= 13)


@pytest.mark.parametrize('packed', [None, gzip.compress(b'')])
def test_compressed_variant_read_accepts_empty_sql_json(packed):
    session = MagicMock()
    session.get_bind.return_value.dialect = SimpleNamespace(name='mssql', server_version_info=(15, 0))
    session.execute.return_value.scalar_one.return_value = packed
    progress = MagicMock()

    assert router._fetch_and_group(session, 1685, 12, on_progress=progress) == {}
    progress.assert_not_called()


def test_variant_stream_sends_final_result_after_all_processing_phases():
    session = MagicMock()
    session.execute.return_value.fetchone.return_value = (1, 10, 10)

    def fetch(*args, **kwargs):
        args[-1](1)
        groups = {}
        router._accumulate_row((10, 'A,1,A,2', '', None), groups)
        return groups

    async def run():
        with (
            patch.object(router, '_sim_check'),
            patch.object(router.db_manager, 'get_session', return_value=session),
            patch.object(router, '_fetch_and_group_incremental', side_effect=fetch),
        ):
            stream = await router.get_error_variants_stream(1880, 12, 'phase-test')
            events = [json.loads(event[6:]) async for event in stream.body_iterator if event.startswith('data: ')]
        assert [event['phase'] for event in events if 'phase' in event] == ['fetch', 'fetch', 'mapping', 'finalize', 'finalize']
        assert all(not event.get('done') for event in events[:-1])
        assert events[-1]['done'] and events[-1]['result'][0]['sample_id'] == 10

    asyncio.run(run())


def test_wizard_sql_summary_keeps_code_totals_when_only_top_messages_are_returned():
    session = MagicMock()
    session.get_bind.return_value.url.database = 'NexTrace_GM'
    totals = {
        'Error_Code': 85, 'Records': 120, 'Oldest_ID': 1, 'Latest_ID': 120,
        'Date_From': None, 'Date_To': None, 'message_groups': 9,
    }
    session.execute.return_value.mappings.return_value = [
        {**totals, 'station_id': 'SD1', 'message': 'First error', 'message_records': 30},
        {**totals, 'station_id': 'SD2', 'message': 'Second error', 'message_records': 25},
    ]
    with patch.object(router, '_sim_check'):
        (error,) = router.get_wizard_error_summary(1005, 'NexTrace_GM', session)
        with pytest.raises(HTTPException) as different_db:
            router.get_wizard_error_summary(1005, 'NexTrace_CD6', session)
    assert different_db.value.status_code == 409
    assert error['Records'] == 120
    assert error['message_groups'] == 9
    assert error['messages'] == [
        {'station_id': 'SD1', 'message': 'First error', 'records': 30},
        {'station_id': 'SD2', 'message': 'Second error', 'records': 25},
    ]
    assert session.execute.call_count == 1


def test_wizard_analysis_reconnect_reuses_job_and_resumes_after_completed_codes():
    factory = MagicMock()
    engine = factory.kw['bind']
    engine.url.database = 'NexTrace_GM'
    engine.url.host = 'test'
    engine.url.port = None
    session = factory.return_value.__enter__.return_value
    session.execute.return_value.scalars.return_value.all.return_value = [12, 85]
    variants = [{'Records': 4}]
    with (
        patch.object(router, '_sim_check'),
        patch.object(router.db_manager, 'SessionLocal', factory),
        patch.object(router.db_manager, 'engine', engine),
        patch.object(router, '_WIZARD_ANALYSIS_RUNS', {}),
        patch.object(router._WIZARD_ANALYSIS_EXECUTOR, 'submit') as submit,
        patch.object(router, '_classify_variant_records', side_effect=[
            (variants, 4, 4), RuntimeError('SQL connection lost'), (variants, 4, 4),
        ]) as classify,
    ):
        def run_submitted_job():
            worker, *args = submit.call_args.args
            worker(*args)

        assert router.start_wizard_analysis(1015, 'same-id', 'NexTrace_GM')['state'] == 'queued'
        assert router.start_wizard_analysis(1015, 'same-id', 'NexTrace_GM', resume=True)['state'] == 'queued'
        assert submit.call_count == 1
        run_submitted_job()
        failed = router.get_wizard_analysis(1015, 'same-id', 'NexTrace_GM')
        assert failed['state'] == 'error' and failed['completed_codes'] == 1
        router.start_wizard_analysis(1015, 'same-id', 'NexTrace_GM', resume=True)
        run_submitted_job()
        result = router.get_wizard_analysis(1015, 'same-id', 'NexTrace_GM')
        assert result['state'] == 'done'
        assert result['results'] == {12: variants, 85: variants}
        assert [call.args[2] for call in classify.call_args_list] == [12, 85, 85]
        assert session.execute.call_count == 1


def test_validation_bounds_query_and_closes_connection_on_timeout():
    from pyodbc import OperationalError

    conn = MagicMock()
    conn.cursor.return_value.execute.side_effect = OperationalError('HYT00', 'Query timed out')
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn) as connect:
        with pytest.raises(HTTPException) as error:
            router.validate_fix(router.ValidateFixRequest(station_op=1880, error_code=12, db_name='GM'))
    assert error.value.status_code == 503
    connect.assert_called_once_with(db_name='GM', query_timeout=45)
    conn.close.assert_called_once()


@pytest.mark.parametrize(('constraint', 'field'), [
    ('CHK_TA_LINE_OPERATION_MAP_AssemblyName', 'Assembly solo'),
    ('CHK_TA_LINE_OPERATION_MAP_TYPE', 'TYPE solo'),
])
def test_mapping_constraint_returns_a_clear_error_without_committing(constraint, field):
    conn = MagicMock()
    conn.cursor.return_value.execute.side_effect = [None, IntegrityError('23000', f'CHECK {constraint} (547)')]
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn):
        with pytest.raises(HTTPException) as error:
            router.run_sql(router.RunSqlRequest(sql='INSERT INTO dbo.TA_LINE_OPERATION_MAP VALUES (90)'))

    assert error.value.status_code == 422
    assert error.value.detail.startswith(field)
    conn.commit.assert_not_called()
    conn.close.assert_called_once()


def test_mapping_insert_returns_the_committed_row_count():
    conn = MagicMock()
    conn.cursor.return_value.rowcount = 18
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn):
        result = router.run_sql(router.RunSqlRequest(sql='INSERT INTO dbo.TA_LINE_OPERATION_MAP VALUES (90)'))

    assert result == {'success': True, 'rows_affected': 18}
    conn.commit.assert_called_once()
    conn.close.assert_called_once()


def test_isolation_filter_keeps_clause_limit_at_the_boundary():
    limit = router._MAX_RESET_ID_CLAUSES
    ids = list(range(1, 2 * limit + 1, 2))
    assert router._capped_id_filter(ids).count(' OR ') + 1 == limit
    assert router._capped_id_filter([*ids, 2 * limit + 1]) is None


def test_overlapping_stations_get_separate_filters_with_interleaved_ids():
    ts = '2019-06-06 18:58:55.643'
    groups = {}
    for i in range(601):
        router._accumulate_row((2 * i + 1, 'A,1', '', ts, 'SD802553X01'), groups)
        router._accumulate_row((2 * i + 2, 'A,1', '', ts, 'SD802554X01'), groups)

    first, second = router._finalize_groups(groups)
    assert first['Records'] == second['Records'] == 601
    for variant, station, id_range in [
        (first, 'SD802553X01', 'ID BETWEEN 1 AND 1201'),
        (second, 'SD802554X01', 'ID BETWEEN 2 AND 1202'),
    ]:
        pattern = variant['pattern_sql']
        assert f"StationID COLLATE Latin1_General_100_BIN2 = N'{station}'" in pattern
        assert id_range in pattern
        assert ' AND NOT ' not in pattern


def test_filter_still_excludes_other_header_variants_at_the_same_station():
    ts = '2019-06-06 18:58:55.643'
    station = "Station O'Reilly "
    groups = {}
    for record in [(1, 'A,1'), (2, 'B,2'), (3, 'A,3'), (4, 'B,4')]:
        router._accumulate_row((*record, '', ts, station), groups)
    router._accumulate_row((5, 'C,5', '', ts, None), groups)

    first, _, no_station = router._finalize_groups(groups)
    assert "= N'Station O''Reilly '" in first['pattern_sql']
    assert "DATALENGTH(N'Station O''Reilly ')" in first['pattern_sql']
    assert 'AND NOT (ID = 2)' in first['pattern_sql']
    assert 'StationID IS NULL' in no_station['pattern_sql']


@pytest.mark.parametrize(('foreign_count', 'uses_id_list'), [(43, True), (501, False)])
def test_filter_bounds_exact_exclusions_for_dispersed_ids(foreign_count, uses_id_list):
    ts = '2021-05-05 11:34:21.973'
    station = 'SD802445X01'
    groups = {}
    own_ids = range(2, 1205, 2)
    foreign_ids = range(3, 3 + 2 * foreign_count, 2)

    for record_id in own_ids:
        router._accumulate_row((record_id, 'NEST NUMBER,1', 'unknown', ts, station), groups)
    for record_id in foreign_ids:
        router._accumulate_row((record_id, 'NEST NUMBER,1,NULL,2,NULL,3', 'unknown', ts, station), groups)

    main, _ = router._finalize_groups(groups)
    if uses_id_list:
        expected_ids = ', '.join(map(str, foreign_ids))
        assert f'ID NOT IN ({expected_ids})' in main['pattern_sql']
        assert 'ID BETWEEN 2 AND 1204' in main['pattern_sql']
        assert main['Records'] == len(own_ids)
    else:
        assert main['pattern_sql'] is None


@pytest.mark.parametrize('shared_message', [False, True])
def test_large_interleaved_variant_uses_only_an_exclusive_error_message(shared_message):
    ts = '2023-09-28 16:13:50.400'
    station = 'SD803925x03'
    message = "UNKNOWN COLUMN(s) Stroke B's header. "
    other_message = message if shared_message else message.rstrip()
    groups = {}
    for index in range(25_277):
        record_id = 100 + 3 * index
        router._accumulate_row((record_id, 'STROKEB,1', message, ts, station), groups)
        router._accumulate_row((record_id + 1, 'STROKEB,1,TORQUE,2', other_message, ts, station), groups)
    router._accumulate_row((102, 'STROKEA,1', message, ts, 'SD803925x02'), groups)

    main, *_ = router._finalize_groups(groups)
    assert main['Records'] == 25_277
    if shared_message:
        assert main['pattern_sql'] is None
    else:
        pattern = main['pattern_sql']
        assert "StationID COLLATE Latin1_General_100_BIN2 = N'SD803925x03'" in pattern
        assert "ERROR_MESSAGE COLLATE Latin1_General_100_BIN2 = N'UNKNOWN COLUMN(s) Stroke B''s header. '" in pattern
        assert "DATALENGTH(N'UNKNOWN COLUMN(s) Stroke B''s header. ')" in pattern
        assert 'ID BETWEEN 100 AND 75928' in pattern


@pytest.mark.parametrize(('matches', 'group_id'), [([(1645, 90)], 90), ([(1645, 90), (1645, 91)], None)])
def test_missing_mapping_resolves_the_sample_station_group(matches, group_id):
    preview, lookup = MagicMock(), MagicMock()
    query = lookup.cursor.return_value.execute
    query.return_value.fetchall.return_value = matches
    with (
        patch.object(router, '_sim_check'),
        patch.object(router, '_get_pyodbc_conn', side_effect=[preview, lookup]),
        patch.object(router, '_fetch_all_rs', return_value=[]),
    ):
        result = router.analyze_mapping(router.AnalyzeMappingRequest(record_id=74606130, db_name='NexTrace_CD6'))

    assert result['station_op'] == 1645
    assert result['group_id'] == group_id
    sql, record_id = query.call_args.args
    assert 'o.StationID = b.StationID' in sql
    assert record_id == 74606130
    lookup.close.assert_called_once()


@pytest.mark.parametrize('classify', [router._accumulate_row, worker._accumulate_row])
def test_empty_measurement_repair_separates_approved_empty_values(classify):
    message = 'UNKNOWN COLUMN(s) CD6 RAKE.'
    groups = {}
    for row in [
        (10, 'CD6 RAKE,', message, None, 'SD802594X01'),
        (11, 'CD6 RAKE,2', message, None, 'SD802594X01'),
        (12, 'CD6 RAKE, ,', message, None, 'SD802594X01'),
        (13, 'CD6 RAKE,', message, None, 'OTHER'),
        (14, ' CD6 RAKE , ', message, None, 'SD802594X01'),
        (15, 'CD6 RAKE,', 'A different error', None, 'SD802594X01'),
        (16, 'CD6 RAKE,', message, None, 'SD802594X01'),
    ]:
        classify(row, groups, split_empty_measurements=row[0] != 16)

    repair, = (group for group in router._finalize_groups(groups) if group['variant'] == 'empty_measurement')
    assert repair['Records'] == 2
    assert repair['sample_id'] == 10
    assert 'ID BETWEEN 10 AND 14' in repair['pattern_sql']
    assert "N'SD802594X01'" in repair['pattern_sql']
    assert "N'UNKNOWN COLUMN(s) CD6 RAKE.'" in repair['pattern_sql']
    assert 'DATALENGTH(' in repair['pattern_sql']


@pytest.mark.parametrize('scope', [('NexTrace_GM', 1920, 12), ('NexTrace_CD6', 1880, 12), ('NexTrace_CD6', 1920, 85)])
def test_empty_measurement_repair_requires_confirmed_scope(scope):
    assert not router.allows_empty_measurement_repair(*scope)
    assert router.allows_empty_measurement_repair('NexTrace_CD6', 1920, 12)

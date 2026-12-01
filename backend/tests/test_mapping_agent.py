import asyncio, json, os, tempfile, unittest
from unittest import mock
from app.usecases import mapping_agent_usecases as mau
from app.data.llm import anthropic_client as mau_llm

from fastapi.testclient import TestClient
from app.main import app
from app.core.security import get_current_user, AuthenticatedUser

app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
    oid="test-oid", name="Test User", email="test@example.com", is_admin=True,
)
client = TestClient(app)

class TestScanTargets(unittest.TestCase):
    def test_load_scan_targets_missing_file_and_no_active_db_returns_empty(self):
        with mock.patch.object(mau, '_SCAN_TARGETS_FILE', '/tmp/does-not-exist-xyz.json'), \
             mock.patch.object(mau.db_manager, 'current_config', {}):
            with self.assertLogs(mau.logger, level='WARNING'):
                self.assertEqual(mau.load_scan_targets(), [])

    def test_load_scan_targets_missing_file_falls_back_to_active_db_with_warning(self):
        with mock.patch.object(mau, '_SCAN_TARGETS_FILE', '/tmp/does-not-exist-xyz.json'), \
             mock.patch.object(mau.db_manager, 'current_config', {"database": "NexTrace_CD6"}):
            with self.assertLogs(mau.logger, level='WARNING') as logs:
                self.assertEqual(mau.load_scan_targets(), ['NexTrace_CD6'])
        self.assertIn('does-not-exist-xyz.json', logs.output[0])

    def test_save_then_load_round_trip(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'mapping_scan_targets.json')
            with mock.patch.object(mau, '_SCAN_TARGETS_FILE', path):
                mau.save_scan_targets(['NexTrace_CD6', 'NexTrace_P68_Ford'])
                self.assertEqual(mau.load_scan_targets(), ['NexTrace_CD6', 'NexTrace_P68_Ford'])

class TestProposalsCache(unittest.TestCase):
    def test_read_missing_cache_returns_empty_shape(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=os.path.join(d, 'nope.json')):
                cache = mau.read_mapping_proposals('NexTrace_CD6')
                self.assertEqual(cache, {"db": "NexTrace_CD6", "generated_at": None, "operations": []})

    def test_dismiss_adds_header_and_removes_matching_proposal(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'cache.json')
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=path):
                mau._write_mapping_proposals('NexTrace_CD6', {
                    "db": "NexTrace_CD6", "generated_at": "2026-12-01T00:00:00Z",
                    "operations": [{"station_op": 1835, "dismissed_headers": [],
                        "proposals": [{"name_in_header": "CAM_LABEL", "suggested_role": "component"}]}],
                })
                updated = mau.dismiss_mapping_proposal('NexTrace_CD6', 1835, 'CAM_LABEL')
                op = updated["operations"][0]
                self.assertIn('CAM_LABEL', op["dismissed_headers"])
                self.assertEqual(op["proposals"], [])
                on_disk = mau.read_mapping_proposals('NexTrace_CD6')["operations"][0]
                self.assertIn('CAM_LABEL', on_disk["dismissed_headers"])
                self.assertEqual(on_disk["proposals"], [])
                self.assertEqual(os.listdir(d), ['cache.json'])

    def test_dismiss_creates_operation_entry_if_missing(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'cache.json')
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=path):
                updated = mau.dismiss_mapping_proposal('NexTrace_CD6', 1835, 'CAM_LABEL')
                self.assertEqual(updated["operations"][0]["station_op"], 1835)
                self.assertIn('CAM_LABEL', updated["operations"][0]["dismissed_headers"])
                on_disk = mau.read_mapping_proposals('NexTrace_CD6')["operations"][0]
                self.assertEqual(on_disk["station_op"], 1835)
                self.assertIn('CAM_LABEL', on_disk["dismissed_headers"])

    def test_dismiss_raises_when_write_fails(self):
        with tempfile.TemporaryDirectory() as d:
            missing_dir_path = os.path.join(d, 'no_such_dir', 'cache.json')
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=missing_dir_path):
                with self.assertRaises(OSError):
                    mau.dismiss_mapping_proposal('NexTrace_CD6', 1835, 'CAM_LABEL')

class TestCandidateOperations(unittest.TestCase):
    def _mock_conn(self, rows):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.fetchall.return_value = rows
        cur.description = [('StationOP',), ('StationName',), ('id_GROUP',), ('AssemblyName',)]
        return conn

    def test_excludes_blacklisted_keyword_case_insensitive(self):
        conn = self._mock_conn([
            (1835, 'Rundown Angle', 134, 'SHFLB'),
            (1840, 'recovery station', 135, 'CAMLB'),
        ])
        result = mau.get_candidate_operations(conn)
        self.assertEqual([r['station_op'] for r in result], [1835])

    def test_returns_empty_list_when_no_rows(self):
        conn = self._mock_conn([])
        self.assertEqual(mau.get_candidate_operations(conn), [])

    def test_deduplicates_parallel_stations_sharing_station_op(self):
        # Real seed data: SD702524A01/A02 both StationOP=1610.
        conn = self._mock_conn([
            (1610, 'OP83A: Assemble Tele Bushing', 101, 'SHFLB'),
            (1610, 'OP83B: Assemble Tele Bushing', 101, 'SHFLB'),
            (1835, 'Rundown Angle', 134, 'SHFLB'),
        ])
        result = mau.get_candidate_operations(conn)
        self.assertEqual([r['station_op'] for r in result], [1610, 1835])

    def test_excluded_duplicate_row_does_not_drop_real_station(self):
        conn = self._mock_conn([
            (1610, 'OP83 TEST bench', 101, 'SHFLB'),
            (1610, 'OP83B: Assemble Tele Bushing', 101, 'SHFLB'),
        ])
        result = mau.get_candidate_operations(conn)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]['station_name'], 'OP83B: Assemble Tele Bushing')

    def test_query_filters_deleted_operations(self):
        conn = self._mock_conn([])
        mau.get_candidate_operations(conn)
        sql = conn.cursor.return_value.execute.call_args[0][0]
        self.assertIn('ISNULL(o.Deleted, 0) = 0', sql)

class TestUnmappedHeaders(unittest.TestCase):
    def test_raises_on_internal_exception(self):
        # Must not return [] on failure: the scan would then wipe that op's proposals.
        conn = mock.MagicMock()
        conn.cursor.side_effect = RuntimeError("boom")
        with self.assertRaises(RuntimeError):
            mau.get_unmapped_headers_with_samples(conn, 1835)

    def test_recent_month_wins_over_bigger_older_month(self):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.description = [('yr',), ('mo',), ('cc',), ('cnt',), ('sample_id',)]
        cur.fetchall.side_effect = [
            [
                (2026, 9, 1, 100000, 100),   # older month, old structure, far more rows
                (2026, 11, 3, 40, 900),      # current month, new structure (rare shape)
                (2026, 11, 5, 120, 950),     # current month, new structure (dominant shape)
            ],
            [(950, 'CAM_LABEL,X9T,TORQUE_FINAL,12.4,NEW_ANGLE,45.2')],
            [('CAM_LABEL',), ('TORQUE_FINAL',)],
        ]
        cur.fetchone.return_value = (134,)
        result = mau.get_unmapped_headers_with_samples(conn, 1835)
        sample_query_args = cur.execute.call_args_list[1][0]
        self.assertEqual(sample_query_args[1], 950)
        self.assertEqual([r['name_in_header'] for r in result], ['NEW_ANGLE'])
        self.assertEqual(result[0]['record_count'], 120)

    def test_bucket_query_is_bounded_to_lookback_window(self):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.description = [('yr',), ('mo',), ('cc',), ('cnt',), ('sample_id',)]
        cur.fetchall.return_value = []
        self.assertEqual(mau.get_unmapped_headers_with_samples(conn, 1835), [])
        sql, station_op, offset_days = cur.execute.call_args_list[0][0]
        self.assertIn('DATEADD(DAY, ?, GETDATE())', sql)
        self.assertEqual(station_op, 1835)
        self.assertEqual(offset_days, -mau._BUCKET_LOOKBACK_DAYS)

    def test_extracts_sample_value_for_unmapped_header(self):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.description = [('yr',), ('mo',), ('cc',), ('cnt',), ('sample_id',)]  # used by _rows_to_dicts for the bucket query only
        # 1) month/shape buckets, 2) sample DATA row, 3) id_GROUP lookup, 4) mapped headers
        cur.fetchall.side_effect = [
            [(2026, 11, 3, 10, 501)],                       # bucket: 1 segment
            [(501, 'TORQUE_FINAL,12.4,CAM_LABEL,X9T')],      # sample DATA for that segment
            [('CAM_LABEL',)],                                # already-mapped headers
        ]
        cur.fetchone.return_value = (134,)                  # id_GROUP
        result = mau.get_unmapped_headers_with_samples(conn, 1835)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]['name_in_header'], 'TORQUE_FINAL')
        self.assertEqual(result[0]['sample_values'], ['12.4'])

    def test_glued_token_does_not_desync_header_value_pairing(self):
        # 'TORQUE_FINAL12.4' is a header+value glued together (missing comma) —
        # _repair_glued_tokens splits it into 'TORQUE_FINAL1' / '2.4', shifting every
        # token after it by one position relative to a naive raw.split(','). Headers
        # after the glue point must still get their own correct value, not an empty
        # string or the wrong header's value.
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.description = [('yr',), ('mo',), ('cc',), ('cnt',), ('sample_id',)]
        cur.fetchall.side_effect = [
            [(2026, 11, 5, 7, 777)],
            [(777, 'CAM_LABEL,X9T,TORQUE_FINAL12.4,ANGLE,45.2,NEXT,99')],
            [('CAM_LABEL',)],  # already-mapped headers
        ]
        cur.fetchone.return_value = (134,)  # id_GROUP
        result = mau.get_unmapped_headers_with_samples(conn, 1835)
        by_header = {r['name_in_header']: r['sample_values'] for r in result}
        self.assertEqual(by_header.get('TORQUE_FINAL1'), ['2.4'])
        self.assertEqual(by_header.get('ANGLE'), ['45.2'])
        self.assertEqual(by_header.get('NEXT'), ['99'])

class TestCandidateComponents(unittest.TestCase):
    def test_returns_deduplicated_sorted_names(self):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.fetchall.return_value = [('SHFLB',), ('CAMLB',), ('SHFLB',)]
        result = mau.get_assembly_candidates(conn)
        self.assertEqual(result, ['CAMLB', 'SHFLB'])

    def test_returns_empty_list_when_no_rows(self):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.fetchall.return_value = []
        self.assertEqual(mau.get_assembly_candidates(conn), [])


class TestRunMappingScan(unittest.TestCase):
    def setUp(self):
        # The scan now gates on LLM availability and pauses between ops; these tests
        # exercise the scan body, so assume a configured key and skip real sleeps.
        for target, attr, value in [
            (mau.anthropic_client, 'is_available', mock.MagicMock(return_value=True)),
            (mau.time, 'sleep', mock.MagicMock()),
        ]:
            patcher = mock.patch.object(target, attr, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_skips_entirely_in_simulation_mode(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', True):
            result = mau.run_mapping_scan()
        self.assertEqual(result['skipped'], 'simulation_mode')

    def test_empty_scan_targets_produces_empty_result(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=[]):
            result = mau.run_mapping_scan()
        self.assertEqual(result['databases'], {})

    def test_one_db_failure_does_not_block_the_next_db(self):
        def fake_conn(db_name=None, autocommit=True):
            if db_name == 'DB_BROKEN':
                raise RuntimeError("connection refused")
            return mock.MagicMock()
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_BROKEN', 'DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', side_effect=fake_conn), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[]), \
             mock.patch.object(mau, '_write_mapping_proposals'):
            result = mau.run_mapping_scan()
        self.assertIn('error', result['databases']['DB_BROKEN'])
        self.assertEqual(result['databases']['DB_OK']['operations_scanned'], 0)

    def test_db_with_zero_candidate_operations_produces_empty_cache(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_EMPTY']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=mock.MagicMock()), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[]), \
             mock.patch.object(mau, '_write_mapping_proposals') as write_mock:
            result = mau.run_mapping_scan()
        self.assertEqual(result['databases']['DB_EMPTY']['operations_scanned'], 0)
        written_cache = write_mock.call_args[0][1]
        self.assertEqual(written_cache['operations'], [])

    def test_dismissed_header_excluded_from_new_proposals(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=mock.MagicMock()), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[{"station_op": 1835, "station_name": "Rundown Angle", "id_group": 134, "assembly_name": "SHFLB"}]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=[{"name_in_header": "CAM_LABEL", "sample_values": ["X9T"], "record_count": 10}]), \
             mock.patch.object(mau, 'get_assembly_candidates', return_value=["SHFLB", "CAMLB"]), \
             mock.patch.object(mau, 'read_mapping_proposals', return_value={"db": "DB_OK", "generated_at": None, "operations": [{"station_op": 1835, "dismissed_headers": ["CAM_LABEL"], "proposals": []}]}), \
             mock.patch('app.data.llm.anthropic_client.classify_mapping_header') as classify_mock, \
             mock.patch.object(mau, '_write_mapping_proposals') as write_mock:
            mau.run_mapping_scan()
        written_cache = write_mock.call_args[0][1]
        self.assertEqual(written_cache['operations'][0]['proposals'], [])
        # Dismissed headers are filtered out BEFORE classification, not after —
        # no need to pay for an LLM call on a header Ivan already said no to.
        classify_mock.assert_not_called()

    def test_non_dismissed_header_is_classified_and_merged_into_proposal(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=mock.MagicMock()), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[{"station_op": 1835, "station_name": "Rundown Angle", "id_group": 134, "assembly_name": "SHFLB"}]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=[{"name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 50}]), \
             mock.patch.object(mau, 'get_assembly_candidates', return_value=["SHFLB", "CAMLB"]), \
             mock.patch.object(mau, 'read_mapping_proposals', return_value={"db": "DB_OK", "generated_at": None, "operations": []}), \
             mock.patch('app.data.llm.anthropic_client.classify_mapping_header', return_value={
                 "suggested_numeric": True, "suggested_x_axis": True, "suggested_y_axis": True,
                 "suggested_role": "process_value", "candidate_components": [], "confidence": "high",
                 "rationale": "Numeric torque reading",
             }) as classify_mock, \
             mock.patch.object(mau, '_write_mapping_proposals') as write_mock:
            mau.run_mapping_scan()
        classify_mock.assert_called_once_with('TORQUE_FINAL', ['12.4'], ["SHFLB", "CAMLB"])
        written_cache = write_mock.call_args[0][1]
        proposal = written_cache['operations'][0]['proposals'][0]
        self.assertEqual(proposal['name_in_header'], 'TORQUE_FINAL')
        self.assertEqual(proposal['record_count'], 50)
        self.assertTrue(proposal['suggested_numeric'])
        self.assertEqual(proposal['confidence'], 'high')

    def test_connection_is_closed_after_successful_scan(self):
        conn = mock.MagicMock()
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=conn), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[]), \
             mock.patch.object(mau, '_write_mapping_proposals'):
            mau.run_mapping_scan()
        conn.close.assert_called_once()

    def test_connection_is_closed_even_when_scan_body_raises(self):
        conn = mock.MagicMock()
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=conn), \
             mock.patch.object(mau, 'get_candidate_operations', side_effect=RuntimeError("boom")):
            result = mau.run_mapping_scan()
        conn.close.assert_called_once()
        self.assertIn('error', result['databases']['DB_OK'])


_OP_1835 = {"station_op": 1835, "station_name": "Rundown Angle", "id_group": 134, "assembly_name": "SHFLB"}
_REAL_CLASSIFICATION = {
    "suggested_numeric": True, "suggested_x_axis": True, "suggested_y_axis": True,
    "suggested_role": "process_value", "candidate_components": [], "confidence": "high",
    "rationale": "Numeric torque reading",
}


class TestRunMappingScanCacheMerge(unittest.TestCase):
    """Disk-backed: exercises the real read/merge/write path of the proposals cache."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        path = os.path.join(self.tmp.name, 'cache.json')
        for target, attr, kwargs in [
            (mau.anthropic_client, 'is_available', {"return_value": True}),
            (mau.time, 'sleep', {}),
            (mau.db_manager, 'is_simulation', {"new": False}),
            (mau, 'load_scan_targets', {"return_value": ['DB_OK']}),
            (mau, '_get_pyodbc_conn', {"return_value": mock.MagicMock()}),
            (mau, 'get_assembly_candidates', {"return_value": ['SHFLB']}),
            (mau, '_proposals_cache_filename', {"return_value": path}),
        ]:
            patcher = mock.patch.object(target, attr, **kwargs)
            patcher.start()
            self.addCleanup(patcher.stop)

    def _seed(self, operations, generated_at="2026-11-01T00:00:00+00:00"):
        mau._write_mapping_proposals('DB_OK', {"db": "DB_OK", "generated_at": generated_at, "operations": operations})

    def _ops_on_disk(self):
        return mau.read_mapping_proposals('DB_OK')['operations']

    def test_dismissed_header_on_duplicate_station_op_survives_rescan(self):
        # Finding 1 regression: two TA_LINE_OPERATION rows share StationOP=1610.
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.description = [('StationOP',), ('StationName',), ('id_GROUP',), ('AssemblyName',)]
        cur.fetchall.return_value = [
            (1610, 'OP83A: Assemble Tele Bushing', 101, 'SHFLB'),
            (1610, 'OP83B: Assemble Tele Bushing', 101, 'SHFLB'),
        ]
        headers = [{"name_in_header": "CAM_LABEL", "sample_values": ["X9T"], "record_count": 10}]
        with mock.patch.object(mau, '_get_pyodbc_conn', return_value=conn), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=headers) as scan_mock, \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header', return_value=_REAL_CLASSIFICATION) as classify_mock:
            mau.run_mapping_scan()
            self.assertEqual(scan_mock.call_count, 1)
            self.assertEqual([o['station_op'] for o in self._ops_on_disk()], [1610])
            mau.dismiss_mapping_proposal('DB_OK', 1610, 'CAM_LABEL')
            mau.run_mapping_scan()
        ops = self._ops_on_disk()
        self.assertEqual(len(ops), 1)
        self.assertIn('CAM_LABEL', ops[0]['dismissed_headers'])
        self.assertEqual(ops[0]['proposals'], [])
        classify_mock.assert_called_once()

    def test_duplicate_prior_entries_union_their_dismissals(self):
        self._seed([
            {"station_op": 1835, "dismissed_headers": ["CAM_LABEL"], "proposals": []},
            {"station_op": 1835, "dismissed_headers": [], "proposals": []},
        ])
        headers = [{"name_in_header": "CAM_LABEL", "sample_values": ["X9T"], "record_count": 10}]
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=headers), \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header') as classify_mock:
            mau.run_mapping_scan()
        classify_mock.assert_not_called()
        ops = self._ops_on_disk()
        self.assertEqual(len(ops), 1)
        self.assertEqual(ops[0]['dismissed_headers'], ['CAM_LABEL'])

    def test_real_prior_proposal_is_reused_without_llm_call(self):
        prior = {**_REAL_CLASSIFICATION, "name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 5}
        self._seed([{"station_op": 1835, "dismissed_headers": [], "proposals": [prior]}])
        headers = [{"name_in_header": "TORQUE_FINAL", "sample_values": ["13.0"], "record_count": 50}]
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=headers), \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header') as classify_mock:
            result = mau.run_mapping_scan()
        classify_mock.assert_not_called()
        proposal = self._ops_on_disk()[0]['proposals'][0]
        self.assertEqual(proposal['rationale'], 'Numeric torque reading')
        self.assertEqual(proposal['sample_values'], ['12.4'])
        self.assertEqual(proposal['record_count'], 50)
        self.assertEqual(result['databases']['DB_OK']['proposals_reused'], 1)

    def test_fallback_prior_proposal_is_retried(self):
        fallback = {**mau.anthropic_client._classification_fallback("timeout"),
                    "name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 5}
        self._seed([{"station_op": 1835, "dismissed_headers": [], "proposals": [fallback]}])
        headers = [{"name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 50}]
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=headers), \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header', return_value=_REAL_CLASSIFICATION) as classify_mock:
            mau.run_mapping_scan()
        classify_mock.assert_called_once()
        self.assertEqual(self._ops_on_disk()[0]['proposals'][0]['confidence'], 'high')

    def test_genuine_low_confidence_is_not_treated_as_fallback(self):
        low = {**_REAL_CLASSIFICATION, "confidence": "low", "rationale": "Ambiguous label",
               "name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 5}
        self._seed([{"station_op": 1835, "dismissed_headers": [], "proposals": [low]}])
        headers = [{"name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 50}]
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=headers), \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header') as classify_mock:
            mau.run_mapping_scan()
        classify_mock.assert_not_called()

    def test_llm_unavailable_skips_and_leaves_cache_untouched(self):
        prior = {**_REAL_CLASSIFICATION, "name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 5}
        self._seed([{"station_op": 1835, "dismissed_headers": [], "proposals": [prior]}])
        before = mau.read_mapping_proposals('DB_OK')
        with mock.patch.object(mau.anthropic_client, 'is_available', return_value=False), \
             mock.patch.object(mau, '_get_pyodbc_conn') as conn_mock, \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header') as classify_mock:
            with self.assertLogs(mau.logger, level='WARNING'):
                result = mau.run_mapping_scan()
        self.assertEqual(result['databases']['DB_OK'], {'skipped': 'llm_unavailable'})
        conn_mock.assert_not_called()
        classify_mock.assert_not_called()
        self.assertEqual(mau.read_mapping_proposals('DB_OK'), before)

    def test_recently_scanned_db_is_skipped(self):
        from datetime import datetime, timezone
        self._seed([], generated_at=datetime.now(timezone.utc).isoformat())
        with mock.patch.object(mau, '_get_pyodbc_conn') as conn_mock:
            result = mau.run_mapping_scan(min_cache_age_hours=12)
        self.assertEqual(result['databases']['DB_OK'], {'skipped': 'recently_scanned'})
        conn_mock.assert_not_called()

    def test_stale_cache_is_rescanned(self):
        self._seed([], generated_at="2026-01-01T00:00:00+00:00")
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[]):
            result = mau.run_mapping_scan(min_cache_age_hours=12)
        self.assertEqual(result['databases']['DB_OK']['operations_scanned'], 0)

    def test_failed_operation_keeps_prior_proposals_and_is_reported(self):
        prior = {**_REAL_CLASSIFICATION, "name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 5}
        self._seed([{"station_op": 1835, "dismissed_headers": ["X"], "proposals": [prior]}])
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', side_effect=RuntimeError("timeout")) as scan_mock:
            with self.assertLogs(mau.logger, level='ERROR'):
                result = mau.run_mapping_scan()
        self.assertEqual(scan_mock.call_count, 2)  # original attempt + one retry
        self.assertEqual(result['databases']['DB_OK']['operations_failed'], 1)
        op = self._ops_on_disk()[0]
        self.assertEqual(op['proposals'], [prior])
        self.assertEqual(op['dismissed_headers'], ['X'])

    def test_transient_failure_is_retried_once_and_succeeds(self):
        headers = [{"name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 50}]
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', side_effect=[RuntimeError("deadlock"), headers]), \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header', return_value=_REAL_CLASSIFICATION):
            with self.assertLogs(mau.logger, level='WARNING'):
                result = mau.run_mapping_scan()
        self.assertEqual(result['databases']['DB_OK']['operations_failed'], 0)
        self.assertEqual(self._ops_on_disk()[0]['proposals'][0]['name_in_header'], 'TORQUE_FINAL')
        mau.time.sleep.assert_called_with(mau._OP_RETRY_DELAY_SECONDS)

    def test_pauses_between_operations(self):
        ops = [_OP_1835, {**_OP_1835, "station_op": 1840}, {**_OP_1835, "station_op": 1850}]
        with mock.patch.object(mau, 'get_candidate_operations', return_value=ops), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=[]):
            mau.run_mapping_scan()
        self.assertEqual(mau.time.sleep.call_args_list, [mock.call(mau._OP_DELAY_SECONDS)] * 2)

    def test_dismiss_during_scan_is_not_lost(self):
        # Finding 7: dismiss lands while the scan is mid-classification with a stale
        # in-memory copy of the cache; the scan's final write must keep it.
        headers = [
            {"name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 50},
            {"name_in_header": "CAM_LABEL", "sample_values": ["X9T"], "record_count": 50},
        ]

        def classify_and_dismiss_mid_scan(name, samples, components):
            if name == 'TORQUE_FINAL':
                mau.dismiss_mapping_proposal('DB_OK', 1835, 'CAM_LABEL')
            return _REAL_CLASSIFICATION

        with mock.patch.object(mau, 'get_candidate_operations', return_value=[_OP_1835]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=headers), \
             mock.patch.object(mau.anthropic_client, 'classify_mapping_header', side_effect=classify_and_dismiss_mid_scan):
            mau.run_mapping_scan()
        op = self._ops_on_disk()[0]
        self.assertIn('CAM_LABEL', op['dismissed_headers'])
        self.assertEqual([p['name_in_header'] for p in op['proposals']], ['TORQUE_FINAL'])

    def test_dismiss_for_op_outside_scan_is_preserved(self):
        self._seed([{"station_op": 9999, "dismissed_headers": ["OLD"], "proposals": []}])
        with mock.patch.object(mau, 'get_candidate_operations', return_value=[]):
            mau.run_mapping_scan()
        ops = {o['station_op']: o for o in self._ops_on_disk()}
        self.assertEqual(ops[9999]['dismissed_headers'], ['OLD'])

    def test_lock_serialises_dismiss_with_scan_write(self):
        import threading
        with mau._cache_lock:
            done = threading.Event()
            t = threading.Thread(target=lambda: (mau.dismiss_mapping_proposal('DB_OK', 1835, 'H'), done.set()))
            t.start()
            self.assertFalse(done.wait(0.2))
        t.join(2)
        self.assertTrue(done.is_set())


class TestClassifyMappingHeader(unittest.TestCase):
    def test_parses_valid_json_response(self):
        fake_response = mock.MagicMock()
        fake_response.content = [mock.MagicMock(text='{"suggested_numeric": true, "suggested_x_axis": true, "suggested_y_axis": true, "suggested_role": "process_value", "candidate_components": [], "confidence": "high", "rationale": "Header name and samples are numeric torque readings"}')]
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.return_value = fake_response
            result = mau_llm.classify_mapping_header('TORQUE_FINAL', ['12.4', '11.9'], ['SHFLB', 'CAMLB'])
        self.assertTrue(result['suggested_numeric'])
        self.assertEqual(result['suggested_role'], 'process_value')
        self.assertEqual(result['confidence'], 'high')

    def test_malformed_response_degrades_to_low_confidence(self):
        fake_response = mock.MagicMock()
        fake_response.content = [mock.MagicMock(text='not json at all')]
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.return_value = fake_response
            result = mau_llm.classify_mapping_header('CAM_LABEL', ['X9T'], ['SHFLB'])
        self.assertEqual(result['confidence'], 'low')
        self.assertEqual(result['suggested_role'], 'process_value')

    def test_api_exception_degrades_to_low_confidence(self):
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.side_effect = RuntimeError("timeout")
            result = mau_llm.classify_mapping_header('CAM_LABEL', ['X9T'], ['SHFLB'])
        self.assertEqual(result['confidence'], 'low')

    def test_valid_json_missing_keys_degrades_to_low_confidence(self):
        fake_response = mock.MagicMock()
        fake_response.content = [mock.MagicMock(text='{"confidence": "high"}')]
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.return_value = fake_response
            result = mau_llm.classify_mapping_header('CAM_LABEL', ['X9T'], ['SHFLB'])
        self.assertEqual(result['confidence'], 'low')
        self.assertEqual(result['suggested_role'], 'process_value')
        self.assertEqual(result['candidate_components'], [])

class TestMappingScanLoop(unittest.IsolatedAsyncioTestCase):
    async def test_loop_does_not_run_at_boot(self):
        with mock.patch.object(mau, 'run_mapping_scan', return_value={}) as scan_mock, \
             mock.patch('asyncio.sleep', side_effect=asyncio.CancelledError):
            with self.assertRaises(asyncio.CancelledError):
                await mau.mapping_scan_loop(2, 24.0)
        scan_mock.assert_not_called()

    async def test_loop_sleeps_until_scan_hour_then_runs_with_half_interval_freshness(self):
        with mock.patch.object(mau, 'run_mapping_scan', return_value={}) as scan_mock, \
             mock.patch.object(mau, '_seconds_until_next_run', return_value=123.0) as until_mock, \
             mock.patch('asyncio.sleep', side_effect=[None, asyncio.CancelledError]) as sleep_mock:
            with self.assertRaises(asyncio.CancelledError):
                await mau.mapping_scan_loop(2, 24.0)
        until_mock.assert_called_with(2)
        sleep_mock.assert_any_call(123.0)
        scan_mock.assert_called_once_with(12.0)


class TestSecondsUntilNextRun(unittest.TestCase):
    def test_later_today(self):
        from datetime import datetime
        self.assertEqual(mau._seconds_until_next_run(2, datetime(2026, 12, 1, 1, 30)), 30 * 60)

    def test_already_past_rolls_to_tomorrow(self):
        from datetime import datetime
        self.assertEqual(mau._seconds_until_next_run(2, datetime(2026, 12, 1, 9, 0)), 17 * 3600)

    def test_exactly_at_hour_rolls_to_tomorrow(self):
        from datetime import datetime
        self.assertEqual(mau._seconds_until_next_run(2, datetime(2026, 12, 1, 2, 0)), 24 * 3600)

class TestMappingProposalsEndpoints(unittest.TestCase):
    def test_get_mapping_proposals_returns_cache_shape(self):
        with mock.patch('app.presentation.api.v1.trace_audit_router.read_mapping_proposals',
                         return_value={"db": "NexTrace_CD6", "generated_at": None, "operations": []}):
            resp = client.get("/api/v1/trace-audit/mapping-proposals?dbName=NexTrace_CD6")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["db"], "NexTrace_CD6")

    def test_dismiss_endpoint_calls_usecase_with_body_fields(self):
        with mock.patch('app.presentation.api.v1.trace_audit_router.dismiss_mapping_proposal',
                         return_value={"db": "NexTrace_CD6", "operations": []}) as dismiss_mock:
            resp = client.post("/api/v1/trace-audit/mapping-proposals/dismiss",
                                json={"dbName": "NexTrace_CD6", "station_op": 1835, "header": "CAM_LABEL"})
        self.assertEqual(resp.status_code, 200)
        dismiss_mock.assert_called_once_with("NexTrace_CD6", 1835, "CAM_LABEL")

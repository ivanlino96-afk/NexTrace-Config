import json, os, tempfile, unittest
from unittest import mock
from app.usecases import mapping_agent_usecases as mau
from app.data.llm import anthropic_client as mau_llm

class TestScanTargets(unittest.TestCase):
    def test_load_scan_targets_missing_file_returns_empty(self):
        with mock.patch.object(mau, '_SCAN_TARGETS_FILE', '/tmp/does-not-exist-xyz.json'):
            self.assertEqual(mau.load_scan_targets(), [])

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

class TestUnmappedHeaders(unittest.TestCase):
    def test_returns_empty_list_on_internal_exception(self):
        conn = mock.MagicMock()
        conn.cursor.side_effect = RuntimeError("boom")
        result = mau.get_unmapped_headers_with_samples(conn, 1835)
        self.assertEqual(result, [])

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

import json, os, tempfile, unittest
from unittest import mock
from app.usecases import mapping_agent_usecases as mau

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

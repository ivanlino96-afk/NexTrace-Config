import gzip
import json
from datetime import datetime
from unittest import TestCase
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.data.repositories.plc_header_history import (
    _affected_records, _buffer_evidence, _preview_zero_data_cleanup, _processed_evidence, _source_evidence, _update_sql,
    _confirmed_hint, _verify_buffer, preview_plc_header_repair, preview_zero_data_cleanup, station_header_samples,
)
from app.domain.plc_header_repair import ZeroDataCleanupSelection, assess_plc_header, find_missing_plc_header, is_two_unnamed_zeros


MARKER = 'Blank NAME found in PLC element(62)'
MESSAGE = f'UNKNOWN COLUMN(s) {MARKER}.'


class TestPlcHeaderRepair(TestCase):
    def setUp(self):
        self.damaged = find_missing_plc_header(f'TORQUE,1,{MARKER}, 07 ,ANGLE,3')
        self.assertIsNotNone(self.damaged)

    def test_plc_element_and_data_pair_are_independent(self):
        damaged = self.damaged
        self.assertEqual((damaged.element, damaged.index, damaged.value), (62, 1, ' 07 '))
        self.assertEqual(damaged.reference_name(('TORQUE', 'First Piece', 'ANGLE')), 'FIRST PIECE')
        self.assertIsNone(damaged.reference_name(('ANGLE', 'First Piece', 'TORQUE')))
        self.assertIsNone(damaged.reference_name(('TORQUE', 'First Piece', 'ANGLE', 'OTHER')))
        self.assertIsNone(damaged.reference_name(('TORQUE', 'ANGLE', 'ANGLE')))
        self.assertIsNone(damaged.reference_name(('TORQUE', 'First, Piece', 'ANGLE')))

    def test_source_position_can_differ_from_buffer_position(self):
        archived = ('TORQUE', 'RETRY', None, MARKER, 'ANGLE')
        source = self.damaged.from_source(archived, 3, '07')
        self.assertIsNotNone(source)
        self.assertEqual(source.index, 2)
        self.assertEqual(source.reference_name(('TORQUE', 'RETRY', 'First Piece', 'ANGLE')), 'FIRST PIECE')
        self.assertIsNone(self.damaged.from_source(archived, 3, '08'))
        self.assertIsNone(self.damaged.from_source((MARKER, 'RETRY', None, MARKER), 3, '07'))

    def test_rejects_errors_that_cannot_be_repaired_as_one_plc_header(self):
        cases = [
            f'TORQUE,{MARKER},ANGLE,3',
            f'TORQUE,1,{MARKER},2,ANGLE',
            'TORQUE,1,ANGLE,3,,',
        ]
        for data in cases:
            with self.subTest(data=data):
                self.assertIsNone(find_missing_plc_header(data))
        with self.assertRaisesRegex(ValueError, 'multiple unnamed headers'):
            find_missing_plc_header(f'TORQUE,1,{MARKER},2,,3')

    def test_detects_missing_header_from_data_without_a_plc_marker(self):
        damaged = find_missing_plc_header('TORQUE,1, , 07 ,ANGLE,3')
        self.assertIsNotNone(damaged)
        self.assertEqual((damaged.element, damaged.index, damaged.value), (None, 1, ' 07 '))

        archived_blank = damaged.from_source(('TORQUE', 'RETRY', '', 'ANGLE'), 2, '07')
        self.assertEqual(archived_blank.index, 2)
        self.assertEqual(archived_blank.reference_name(('TORQUE', 'RETRY', 'First Piece', 'ANGLE')), 'FIRST PIECE')

        archived_named = damaged.from_source(('TORQUE', None, 'First Piece', 'ANGLE'), 2, '07')
        self.assertEqual(archived_named.reference_name(('TORQUE', 'First Piece', 'ANGLE')), 'FIRST PIECE')
        self.assertIsNone(damaged.from_source(('TORQUE', 'OTHER', 'First Piece', 'ANGLE'), 2, '07'))

    def test_sql_handles_a_missing_error_message(self):
        damaged = find_missing_plc_header('TORQUE,1,,07,ANGLE,3')
        scope = {'op': 1341, 'station': 'SD803072X03', 'model': 'A', 'data_function': '10', 'message': None}
        sql = _update_sql('[NexTrace_CD6]', scope, [17], damaged, 'First Piece')
        self.assertIn('AND b.ERROR_MESSAGE IS NULL', sql)
        self.assertIn("= N'TORQUE,,ANGLE'", sql)

    def test_same_structure_is_partitioned_by_the_exact_unnamed_value(self):
        scope = dict(op=1441, station='Station', model='A', data_function='10', message='Missing')
        rows = [
            dict(ID=i, StationID='Station', Model='A', DataFunction='10', ERROR_MESSAGE='Missing',
                 Timestamp='2025-08-11T08:00:00', DATA=f'Torque,12,,{value},Time,15')
            for i, value in enumerate(['PRIMERA PIEZA', 'OK', 'OK ', 'PRIMERA PIEZA'], 1)
        ]
        rows.extend([{**rows[0], 'Model': 'B'}, {**rows[0], 'DATA': 'Torque,12,,PRIMERA PIEZA,Other,15'}])
        with patch('app.data.repositories.plc_header_history._buffer_error_rows', return_value=rows):
            affected, other = _affected_records(None, '[db]', scope, find_missing_plc_header(rows[0]['DATA']))
        self.assertEqual([item[0] for item in affected], [1, 4])
        self.assertEqual([(g.sample_id, g.value, g.records) for g in other], [(2, 'OK', 1), (3, 'OK ', 1)])

    @patch('app.data.repositories.plc_header_history._history_rows')
    def test_plc_matches_require_value_and_structure_and_preserve_conflicts(self, history):
        event = datetime(2025, 8, 11)
        sample = SimpleNamespace(Timestamp=event, Serial='unit')
        source = SimpleNamespace(Database='PLC', Schema='dbo', Table='events', Pairs=' '.join(
            f'NAME{i:03} IS NULL AND DATA{i:03} IS NULL' for i in range(3)))
        conn = MagicMock()
        conn.execute.return_value.all.return_value = [source]
        damaged = find_missing_plc_header('Torque,1,,OK,Time,2')
        anchor = [(event, 'Torque', '', 'Time', '1', 'OK', '2')]
        rows = [(event, 'PRIMERA PIEZA', 'Torque', 'PRIMERA PIEZA', 'Time'),
                (event, 'OK', 'Torque', 'EPV', 'Time'),
                (event, 'OK', 'Torque', 'Other', 'Wrong'),
                (event, None, 'Torque', 'Other', 'Time')]
        history.side_effect = [anchor, rows, anchor, [*rows, (event, 'OK', 'Torque', 'Other', 'Time')]]
        mapping = ['Torque', 'EPV', 'Other', 'Time']
        _, matches, hints = _source_evidence(conn, sample, damaged, {}, {})
        self.assertEqual(hints, ['OTHER'])
        self.assertEqual(matches, [('EPV', event, 'PLC.dbo.events')])
        self.assertEqual(assess_plc_header(damaged, mapping, matches, event)[1], 'repair')
        _, matches, _ = _source_evidence(conn, sample, damaged, {}, {})
        self.assertEqual(assess_plc_header(damaged, mapping, matches, event)[1], 'ambiguous')

    @patch('app.data.repositories.plc_header_history._history_rows')
    def test_processed_history_never_supplies_a_name_for_a_different_value(self, history):
        event = datetime(2025, 8, 11)
        history.return_value = [(event, 'Torque,1,EPV,OK'), (event, 'Torque,1,First,First'),
                                (event, 'Torque,1'), (event, 'Torque,1,Empty,')]
        for value, names in [('OK', ['EPV']), ('Other', []), ('ok', [])]:
            damaged = find_missing_plc_header(f'Torque,1,,{value}')
            _, matches = _processed_evidence(None, '[db]', damaged, {'op': 1441}, {})
            self.assertEqual([name for name, *_ in matches], names)

    def test_buffer_evidence_requires_matching_layout_and_reading(self):
        event = datetime(2025, 8, 11)
        rows = [
            f'TORQUE,1,{MARKER},07,ANGLE,2',
            'TORQUE,1,Rundown,07,ANGLE,2',
            'TORQUE,1,Other,08,ANGLE,2',
            'TORQUE,1,Other,07,Speed,2',
            'TORQUE,1,Other,07,ANGLE',
        ]
        conn = MagicMock()
        conn.execute.return_value.scalar.return_value = gzip.compress(json.dumps([
            {'event': event.isoformat(), 'data': row} for row in rows
        ]).encode('utf-16-le'))
        history = dict(op=1025, station='Station', data_function='10', start=event, end=event)
        checked, matches = _buffer_evidence(conn, '[db]', self.damaged, history)
        self.assertEqual(checked, len(rows))
        self.assertEqual(matches, [('RUNDOWN', event, 'TA_BUFFER_TABLE')])
        sql, params = conn.execute.call_args.args
        self.assertEqual(params, {**history, 'reading': '07'})
        self.assertNotIn('b.Model', str(sql))
        self.assertNotIn('b.PROCESSING_ERROR', str(sql))

    @patch('app.data.repositories.plc_header_history._processed_evidence', return_value=(0, []))
    @patch('app.data.repositories.plc_header_history._source_evidence', return_value=(0, [], []))
    @patch('app.data.repositories.plc_header_history._affected_records')
    def test_preview_shows_buffer_candidates_after_no_historical_match(self, affected, source, processed):
        event = datetime(2025, 8, 11)
        sample = SimpleNamespace(
            Timestamp=event, StationID='Station', Model='A', DataFunction='10',
            PROCESSING_ERROR=12, ERROR_MESSAGE=MESSAGE, id_GROUP=7,
            DATA=f'TORQUE,1,{MARKER},07,ANGLE,2',
        )
        conn = MagicMock()
        conn.execute.return_value.one_or_none.return_value = sample
        affected.return_value = ([(123, event)], [])
        conn.execute.return_value.all.return_value = []
        for mapping, names, expected in [
            (['TORQUE', 'ANGLE'], ['RUNDOWN'], 'mapping_review'),
            (['TORQUE', 'ANGLE', 'RUNDOWN'], ['RUNDOWN'], 'buffer_match'),
            (['TORQUE', 'ANGLE'], ['RUNDOWN', 'OTHER'], 'ambiguous'),
            (['TORQUE', 'ANGLE'], [], 'no_match'),
        ]:
            with self.subTest(expected=expected):
                conn.execute.return_value.scalars.return_value.all.return_value = mapping
                conn.execute.return_value.scalar.return_value = gzip.compress(json.dumps([
                    {'event': '2025-08-15T00:00:00', 'data': f'TORQUE,1,{name},07,ANGLE,2'} for name in names
                ]).encode('utf-16-le'))
                result = preview_plc_header_repair(conn, 'db', 1025, 123)
                self.assertEqual(result.recommendation, expected)
                self.assertEqual({candidate.name for candidate in result.candidates}, set(names))
                self.assertIsNone(result.sql)
                self.assertEqual(result.sample_scope.headers, f'TORQUE,{MARKER},ANGLE')
                self.assertEqual((result.sample_scope.oldest_id, result.sample_scope.latest_id), ('123', '123'))
                self.assertEqual(result.sample_scope.error_message, MESSAGE)
        self.assertEqual(source.call_count, 4)
        self.assertEqual(processed.call_count, 4)

    @patch('app.data.repositories.plc_header_history._buffer_evidence', return_value=(0, []))
    @patch('app.data.repositories.plc_header_history._processed_evidence', return_value=(0, []))
    @patch('app.data.repositories.plc_header_history._source_evidence', return_value=(0, [], []))
    @patch('app.data.repositories.plc_header_history._affected_records')
    def test_suggests_header_from_successful_layout_even_when_readings_differ(self, affected, source, processed, buffer):
        event = datetime(2025, 8, 11)
        historical = datetime(2025, 7, 1)
        affected.return_value = ([(123, event)], [])
        conn = MagicMock()
        conn.execute.return_value.one_or_none.return_value = SimpleNamespace(
            Timestamp=event, StationID='Station', Model='A', DataFunction='10', PROCESSING_ERROR=12,
            ERROR_MESSAGE=MESSAGE, id_GROUP=7, DATA=f'EA STRAP LOT NUMBER,,{MARKER},56,Torque Retry 1,0',
        )
        conn.execute.return_value.scalars.return_value.all.return_value = [
            'EA STRAP LOT NUMBER', 'SUB STRAP PART NUMBER', 'SUB STRAP LOT NUMBER', 'Torque Retry 1',
        ]
        matching = (historical, 'EA STRAP LOT NUMBER   ,,SUB STRAP PART NUMBER,72,Torque Retry 1,0')
        different = (historical, 'EA STRAP LOT NUMBER,,SUB STRAP LOT NUMBER,56,Rundown Retry 1,0')
        conn.execute.return_value.all.return_value = [matching, different]

        preview = preview_plc_header_repair(conn, 'db', 1235, 123)

        self.assertEqual(preview.recommendation, 'layout_match')
        self.assertEqual([(item.name, item.records) for item in preview.candidates], [('SUB STRAP PART NUMBER', 1)])
        self.assertEqual(preview.history_from, historical)
        self.assertIsNone(preview.sql)
        buffer.assert_not_called()
        query, params = conn.execute.call_args.args
        self.assertIn('b.PROCESSING_ERROR = 0', str(query))
        self.assertEqual((params['op'], params['station'], params['model'], params['data_function']), (1235, 'Station', 'A', '10'))

        conn.execute.return_value.all.return_value.append(
            (historical, 'EA STRAP LOT NUMBER,,SUB STRAP LOT NUMBER,81,Torque Retry 1,0')
        )
        preview = preview_plc_header_repair(conn, 'db', 1235, 123)
        self.assertEqual(preview.recommendation, 'ambiguous')
        self.assertIsNone(preview.sql)

    @patch('app.data.repositories.plc_header_history._processed_evidence', return_value=(0, []))
    @patch('app.data.repositories.plc_header_history._source_evidence')
    @patch('app.data.repositories.plc_header_history._affected_records')
    def test_mapped_name_equal_to_measurement_is_only_a_hint_without_a_historical_reading(
        self, affected, source, processed,
    ):
        event = datetime(2024, 2, 20)
        sample = SimpleNamespace(Timestamp=event, StationID='Station', Model='A', DataFunction='10',
                                 PROCESSING_ERROR=12, ERROR_MESSAGE='Missing', id_GROUP=51, DATA='Torque,1,,PRIMERA PIEZA')
        conn = MagicMock()
        conn.execute.return_value.one_or_none.return_value = sample
        conn.execute.return_value.scalars.return_value.all.return_value = ['Torque', 'PRIMERA PIEZA']
        conn.execute.return_value.scalar.return_value = None
        affected.return_value = ([(123, event)], [])
        source.return_value = (12, [], ['PRIMERA PIEZA'])
        preview = preview_plc_header_repair(conn, 'db', 1441, 123)
        processed.assert_called_once()
        self.assertEqual(preview.names_without_reading, ['PRIMERA PIEZA'])
        self.assertEqual(preview.recommendation, 'no_match')
        self.assertIsNone(preview.sql)

    def test_verify_all_models_includes_pending_and_preserves_unrelated_errors(self):
        sample = dict(ID=1, Model='A', PROCESSING_ERROR=12, ERROR_MESSAGE='Missing', DATA='Torque,1,,OK,Time,2')
        damaged = find_missing_plc_header(sample['DATA'])
        scope = dict(op=1441, station='Station', model='A', message='Missing', data_function='10')
        rows = [
            sample, sample,
            dict(ID=2, Model='B', PROCESSING_ERROR=0, DATA='Torque,2,,OK,Time,4'),
            {**sample, 'ID': 3, 'PROCESSING_ERROR': 85},
            {**sample, 'ID': 4, 'ERROR_MESSAGE': 'Other'},
            {**sample, 'ID': 5, 'DATA': 'Torque,1,,PRIMERA PIEZA,Time,2'},
            {**sample, 'ID': 6, 'DATA': 'Torque,1,EPV,OK,Time,2'},
            {**sample, 'ID': 7, 'DATA': 'Torque,1,,OK,Speed,2'},
            {**sample, 'ID': 8, 'DATA': 'Torque,1,,OK ,Time,2'},
        ]
        conn = MagicMock()
        conn.execute.return_value.scalar.return_value = gzip.compress(json.dumps(rows).encode('utf-16-le'))
        conn.execute.return_value.all.return_value = [(1441, 50000)]
        check, groups = _verify_buffer(conn, '[db]', scope, damaged, 'EPV')
        ids = [item for group in groups.values() for item in group]
        self.assertEqual(ids, [1, 2, 3, 4, 7])
        self.assertEqual((check.records, check.models, check.pending, check.requeue, check.other), (5, 2, 1, 2, 2))
        self.assertEqual((check.scanned, check.structures, check.already_named), (50000, 2, 1))
        self.assertEqual(check.conflicts, [])
        query, params = conn.execute.call_args.args
        self.assertEqual(params['needle'], ',OK')
        self.assertNotIn('PROCESSING_ERROR =', str(query))
        self.assertNotIn('b.Model =', str(query))
        self.assertNotIn('DataFunction', str(query))
        sql = _update_sql('[db]', scope, ids, damaged, 'EPV', groups=groups)
        self.assertIn('"ids":[1,2,3,4]', sql)
        self.assertIn('"headers":"Torque,,Speed","ids":[7]', sql)
        self.assertIn('CASE WHEN b.PROCESSING_ERROR = 12 AND', sql)
        self.assertIn('THEN 0 ELSE b.PROCESSING_ERROR END', sql)
        self.assertIn('THEN NULL ELSE b.ERROR_MESSAGE END', sql)
        self.assertNotIn('ISNULL(b.Model', sql)
        self.assertIn("original.Reading COLLATE Latin1_General_100_BIN2 = N'OK'", sql)
        self.assertIn('original.OldHeaders COLLATE Latin1_General_100_BIN2 = layout.headers', sql)
        self.assertIn('original.Tokens = layout.tokens', sql)

    def test_station_verification_covers_ten_thousand_records_and_multiple_layouts(self):
        field = find_missing_plc_header('Torque,1,Part,2,,OK,Time,3')
        scope = dict(op=1441, station='Station', message='Missing')
        variants = ['Torque,1,Part,2,,OK', 'Torque,1,Part,2, ,OK,Time,4,Extra,0',
                    'Start,6,Torque,1,Part,2,,OK,Time,4', 'Torque,3,Part,1,,OK,Time,8']
        rows = [dict(ID=i, DATA=variants[i % 4], PROCESSING_ERROR=0) for i in range(10000)]
        rows.extend(dict(ID=i, DATA=data) for i, data in enumerate([
            'Other,1,,OK', 'Torque,1,Part,2,,OK,Time,2,EPV,3', 'Torque,1,Part,2,,OK,Time',
            'Torque,1,Part,2,,PRIMERA PIEZA', 'Torque,1,Part,2,EPV,OK',
        ], 10000))
        conn = MagicMock()
        conn.execute.return_value.all.return_value = [(1441, 10005)]
        conn.execute.return_value.scalar.return_value = gzip.compress(json.dumps(rows).encode('utf-16-le'))
        check, groups = _verify_buffer(conn, '[db]', scope, field, 'EPV')
        self.assertEqual((check.scanned, check.pending, check.structures, check.positions), (10005, 10000, 4, [3, 4]))
        self.assertEqual({i for group in groups.values() for i in group}, set(range(10000)))
        self.assertEqual(check.already_named, 1)

    def test_station_discovery_includes_pending_and_requires_a_single_missing_name(self):
        conn = MagicMock()
        rows = [dict(ID=i, DATA=data) for i, data in enumerate([
            'Part,2,,OK', 'Part,3,,OK,Time,1', 'Part,3,,', ',0,,0', 'Part,1,,OK,,2', 'Part,1,EPV,OK',
        ], 1)]
        conn.execute.return_value.scalar.return_value = gzip.compress(json.dumps(rows).encode('utf-16-le'))
        groups = station_header_samples(conn, 'db', 1441, 'station')
        self.assertEqual([(s.pair_position, s.value, s.records) for s in groups], [(2, 'OK', 2)])

    def test_recent_successful_records_must_corroborate_the_plc_hint(self):
        conn = MagicMock()
        field = find_missing_plc_header('Part,2,,OK,Time,1')
        event = datetime(2025, 8, 11)
        conn.execute.return_value.all.return_value = [(event, 'Part,1,EPV,OK'), (event, 'Part,1,Other,NO')]
        self.assertEqual(_confirmed_hint(conn, '[db]', {}, field, ['EPV']), [('EPV', event, 'TA_BUFFER_TABLE_DONE + PLC')])
        conn.execute.return_value.all.return_value.append((event, 'Part,1,Other,OK'))
        self.assertFalse(_confirmed_hint(conn, '[db]', {}, field, ['EPV']))

    @patch('app.data.repositories.plc_header_history._source_evidence')
    @patch('app.data.repositories.plc_header_history._affected_records')
    def test_conflicting_named_header_in_another_model_blocks_buffer_repair(self, affected, source):
        event = datetime(2025, 8, 11)
        sample = SimpleNamespace(Timestamp=event, StationID='Station', Model='A', DataFunction='10',
                                 PROCESSING_ERROR=12, ERROR_MESSAGE='Missing', id_GROUP=51, DATA='Torque,1,,OK')
        conn = MagicMock()
        conn.execute.return_value.one_or_none.return_value = sample
        conn.execute.return_value.scalars.return_value.all.return_value = ['Torque', 'EPV', 'Other']
        conn.execute.return_value.all.return_value = [(1441, 2)]
        rows = [dict(ID=1, Model='A', DATA=sample.DATA, PROCESSING_ERROR=12, ERROR_MESSAGE='Missing'),
                dict(ID=2, Model='B', DATA='Torque,2,Other,OK', PROCESSING_ERROR=0)]
        conn.execute.return_value.scalar.return_value = gzip.compress(json.dumps(rows).encode('utf-16-le'))
        affected.return_value = ([(1, event)], [])
        source.return_value = (1, [('EPV', event, 'PLC')], [])
        preview = preview_plc_header_repair(conn, 'db', 1441, 1, verify_buffer=True)
        self.assertEqual(preview.buffer_check.conflicts, ['OTHER'])
        self.assertIsNone(preview.sql)

    def test_accepts_exactly_two_unnamed_blank_or_zero_values(self):
        for data in (',0,,0.0', ' , -0.000,\t,+0', ',.00,,0E+16', ',0,,', ',,,'):
            with self.subTest(data=data):
                self.assertTrue(is_two_unnamed_zeros(data))

        for data in (
            ',0,,1', ',0,,0.000000000000000000000001', ',1e-400,,0', 'TORQUE,0,,0',
            ',0,,0,', ',0,,0,,0', ',0,Blank NAME found in PLC element(2),0',
        ):
            with self.subTest(data=data):
                self.assertFalse(is_two_unnamed_zeros(data))

    @patch('app.data.repositories.plc_header_history._buffer_evidence', return_value=(0, []))
    @patch('app.data.repositories.plc_header_history._processed_evidence', return_value=(0, []))
    @patch('app.data.repositories.plc_header_history._source_evidence', return_value=(0, [], []))
    @patch('app.data.repositories.plc_header_history._affected_records')
    @patch('app.data.repositories.plc_header_history._preview_zero_data_cleanup')
    def test_two_unnamed_pairs_with_one_reading_use_plc_history(self, cleanup, affected, source, processed, buffer):
        event = datetime(2025, 8, 11)
        sample = SimpleNamespace(
            Timestamp=event, StationID='Station', Model='A', DataFunction='10',
            PROCESSING_ERROR=12, ERROR_MESSAGE='UNKNOWN COLUMN(s) ,.', id_GROUP=7, DATA=',0,,A23',
        )
        conn = MagicMock()
        conn.execute.return_value.one_or_none.return_value = sample
        conn.execute.return_value.scalars.return_value.all.return_value = []
        affected.return_value = ([(123, event)], [])

        preview = preview_plc_header_repair(conn, 'db', 1025, 123)

        cleanup.assert_not_called()
        source.assert_called_once()
        self.assertEqual((preview.pair_position, preview.value, preview.recommendation), (2, 'A23', 'no_match'))

        sample.DATA = ',0,,'
        preview_plc_header_repair(conn, 'db', 1025, 123)
        cleanup.assert_called_once_with(conn, '[db]', 1025, 'Station')

    def test_zero_cleanup_proposes_only_validated_rows_across_models(self):
        station = 'SD803117X01'
        rows = [
            {'ID': 11, 'DATA': ',0,,0.0', 'StationID': station, 'Model': 'A'},
            {'ID': 12, 'DATA': ',0,,1', 'StationID': station, 'Model': 'A'},
            {'ID': 13, 'DATA': ',0,,0.0', 'StationID': station, 'Model': 'B'},
            {'ID': 14, 'DATA': ',0,,0.0', 'StationID': 'Other station', 'Model': 'B'},
            {'ID': 15, 'DATA': 'TORQUE,0,,0', 'StationID': station, 'Model': 'B'},
        ]
        with patch('app.data.repositories.plc_header_history._buffer_error_rows', return_value=rows):
            preview = _preview_zero_data_cleanup(None, '[NexTrace_CD6]', 1300, station)
        self.assertEqual(preview.recommendation, 'clear_zero_data')
        self.assertEqual(preview.records, 2)
        self.assertIn('"data":",0,,0.0","ids":[11,13]', preview.sql)
        self.assertIn("SET DATA = '', PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL", preview.sql)
        self.assertIn('DATALENGTH(CONVERT(nvarchar(max), b.DATA))', preview.sql)
        self.assertIn('b.PROCESSING_ERROR = 12', preview.sql)

    def test_bulk_zero_cleanup_previews_all_states_and_rechecks_the_same_data_pattern(self):
        conn = MagicMock()
        conn.execute.return_value.one.return_value = (5620, 9500)
        preview = preview_zero_data_cleanup(conn, 'Line]1', 1300, None)

        query, params = conn.execute.call_args.args
        self.assertEqual(params, {'op': 1300})
        self.assertIn('[Line]]1].[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)', str(query))
        self.assertNotIn('PROCESSING_ERROR', str(query))
        self.assertNotIn('StationID', str(query))
        self.assertEqual(preview.records, 5620)
        self.assertIsNone(preview.station_id)
        self.assertIn('WHERE b.StationOP = 1300 AND b.ID <= 9500', preview.sql)
        self.assertNotIn('AND b.PROCESSING_ERROR', preview.sql)
        self.assertIn('THEN 0 ELSE b.PROCESSING_ERROR END', preview.sql)
        self.assertIn('THEN NULL ELSE b.ERROR_MESSAGE END', preview.sql)
        predicate = str(query).split('AND EXISTS', 1)[1]
        self.assertIn('WHEN DATALENGTH(clean.token_text) = 0', predicate)
        self.assertIn("WHEN token.[key] IN ('1', '3')", predicate)
        self.assertIn('HAVING COUNT(*) = 4', predicate)
        self.assertIn(predicate.strip().replace('OPTION (MAXDOP 2)', '').strip(), preview.sql)

    def test_selected_zero_cleanup_keeps_station_and_range_and_omits_sql_without_matches(self):
        conn = MagicMock()
        conn.execute.return_value.one.side_effect = [(1, 40), (0, None)]
        selection = ZeroDataCleanupSelection("Station'B", 10, 50)
        preview = preview_zero_data_cleanup(conn, 'Line', 1300, selection)

        query, params = conn.execute.call_args.args
        self.assertEqual(params, {'op': 1300, 'station': "Station'B", 'oldest': 10, 'latest': 50})
        self.assertIn('AND b.PROCESSING_ERROR = 12 AND b.StationID = :station', str(query))
        self.assertIn("AND b.StationID = N'Station''B' AND b.ID >= 10", preview.sql)
        self.assertIn('b.ID <= 40', preview.sql)
        self.assertIsNone(preview_zero_data_cleanup(conn, 'Line', 1300, selection).sql)

    def test_requires_one_mapped_candidate_and_an_existing_mapping(self):
        before, failure, after = (datetime(2024, 6, day) for day in (18, 19, 20))
        mapping = ['TORQUE', 'First Piece', 'ANGLE', 'Cycle Time']
        matches = [('FIRST PIECE', before, 'Archive'), ('FIRST PIECE', after, 'Archive')]
        candidates, recommendation = assess_plc_header(self.damaged, mapping, matches, failure)
        self.assertEqual(recommendation, 'repair')
        self.assertEqual(candidates[0].name, 'First Piece')
        self.assertEqual(candidates[0].last_before_failure, before)
        self.assertEqual(candidates[0].last_seen, after)
        self.assertEqual(candidates[0].records, 2)

        self.assertEqual(assess_plc_header(self.damaged, mapping, [], failure)[1], 'no_match')
        conflict = matches + [('CYCLE TIME', before, 'Archive')]
        self.assertEqual(assess_plc_header(self.damaged, mapping, conflict, failure)[1], 'ambiguous')
        self.assertEqual(assess_plc_header(self.damaged, ['First Piece'], matches, failure)[1], 'mapping_review')

    def test_update_guards_ids_and_structure_and_only_replaces_the_header(self):
        scope = {'op': 1335, 'station': 'SD803102X01', 'model': 'A', 'data_function': '10', 'message': MESSAGE}
        sql = _update_sql('[NexTrace_CD6]', scope, [11, 17], self.damaged, "Supplier's label")
        self.assertIn("OPENJSON(N'[11,17]')", sql)
        self.assertIn("WHEN CONVERT(int, token.[key]) = 2", sql)
        self.assertIn("THEN N'Supplier''s label' ELSE token.[value]", sql)
        self.assertIn(f"original.OldHeaders COLLATE Latin1_General_100_BIN2 = N'TORQUE,{MARKER},ANGLE'", sql)
        self.assertIn("PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL", sql)
        self.assertIn("token.[key]) = 3 THEN token.[value]", sql)
        self.assertIn("DATALENGTH(original.Reading) = DATALENGTH(N' 07 ')", sql)
        self.assertIn("original.Reading COLLATE Latin1_General_100_BIN2 = N' 07 '", sql)

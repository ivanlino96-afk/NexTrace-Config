import assert from 'node:assert/strict';
import { buildEmptyHeaderRepairSql, buildHeaderStructureGuard, canAnalyzeMissingHeader, getEmptyHeaderRepairScope, hasTwoUnnamedHeaders, zeroDataCleanupStations } from '../src/presentation/viewmodels/emptyHeaderRepair';
import { buildZeroDataCleanup } from '../src/domain/zeroDataCleanup';

const sql = buildEmptyHeaderRepairSql('NexTrace_CD6', 1880, 12, "ERROR_MESSAGE = 'test'", ['', ''], [
  { pairIndex: 0, action: 'rename', newName: 'Customer Barcode' },
  { pairIndex: 1, action: 'rename', newName: "Hall's Pulses" },
]);
assert.match(sql, /WHEN 0 THEN N'Customer Barcode'/);
assert.match(sql, /WHEN 2 THEN N'Hall''s Pulses'/);
assert.match(sql, /COUNT\(\*\) FROM OPENJSON/);
assert.match(sql, /NOT EXISTS/);
assert.match(sql, /WITHIN GROUP \(ORDER BY CONVERT\(int, token\.\[key\]\)\)/);
const resetGuard = buildHeaderStructureGuard(['Customer Barcode', 'Hall Pulses']);
assert.match(resetGuard, /WHEN 0 THEN N'Customer Barcode'/);
assert.match(resetGuard, /WHEN 2 THEN N'Hall Pulses'/);

const raw = ' STATION ,S1,,000123';
const rows = [{ header: 'STATION', value: 'S1' }, { header: '', value: '000123' }];
assert.deepEqual(getEmptyHeaderRepairScope(44884879, 'ID BETWEEN 44884879 AND 44884900', raw, rows), {
  filter: 'ID BETWEEN 44884879 AND 44884900', headers: [' STATION ', ''],
});
assert.deepEqual(getEmptyHeaderRepairScope(44884879, null, raw, rows), {
  filter: 'ID = 44884879', headers: [' STATION ', ''],
});
assert.equal(getEmptyHeaderRepairScope(44884879, null, `${raw},`, rows), null);
assert.equal(getEmptyHeaderRepairScope(44884879, null, raw, [{ header: 'STATION', value: 'S1' }, { header: 'BARCODE', value: '000123' }]), null);

assert.equal(canAnalyzeMissingHeader({ variant: 'empty_headers', sample_message: 'UNKNOWN COLUMN(s) .' }), true);
assert.equal(canAnalyzeMissingHeader({
  variant: 'missing_columns', headers: ['TORQUE', 'Blank NAME found in PLC element(62)'], sample_message: 'A different SQL message',
}), true);
assert.equal(canAnalyzeMissingHeader({
  variant: 'missing_columns', sample_message: 'UNKNOWN COLUMN(s) Blank NAME found in PLC element(62), OTHER.',
}), true);
assert.equal(canAnalyzeMissingHeader({ variant: 'missing_columns', sample_message: 'UNKNOWN COLUMN(s) OTHER.' }), false);
assert.equal(canAnalyzeMissingHeader({ variant: 'trailing_empty_tokens', headers: ['TORQUE', ''] }), false);
assert.equal(canAnalyzeMissingHeader({ variant: 'no_headers', headers: ['', ''] }), true);
assert.equal(hasTwoUnnamedHeaders([' ', '']), true);
assert.equal(hasTwoUnnamedHeaders(['', 'TORQUE']), false);
assert.equal(hasTwoUnnamedHeaders(['', '', '']), false);

assert.deepEqual(zeroDataCleanupStations([
  { station_id: 'SD803117X01', message: 'UNKNOWN COLUMN(s) ,.', records: 5500 },
  { station_id: 'S2', message: 'UNKNOWN COLUMN(s) TORQUE.', records: 3 },
], []), ['SD803117X01']);

const cleanupScope = { stationOp: 1300, stationId: 'SD803117X01', dbName: 'NexTrace_CD6', oldestId: 90610743, latestId: 90616243 };
const zeroCleanup = buildZeroDataCleanup(cleanupScope);
assert.match(zeroCleanup.sql, /SET DATA = '', PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL/);
assert.match(zeroCleanup.filter, /ID\] BETWEEN 90610743 AND 90616243/);
assert.ok(zeroCleanup.sql.includes(zeroCleanup.filter));
assert.throws(() => buildZeroDataCleanup({ ...cleanupScope, oldestId: 0 }));

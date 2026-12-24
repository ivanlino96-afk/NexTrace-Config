import assert from 'node:assert/strict';
import { buildEmptyHeaderRepairSql, buildHeaderStructureGuard, canAnalyzeMissingHeader, getEmptyHeaderRepairScope, getOtherBufferHeaderScope, getPlcHeaderTarget, hasTwoUnnamedHeaders } from '../src/presentation/viewmodels/emptyHeaderRepair';
import type { WizardErrorSummary } from '../src/domain/entities';
import { buildPlcHeaderEditSql, plcHeaderMarkersInData } from '../src/domain/plcHeaderEdit';
import type { PlcBufferLayout } from '../src/domain/plcHeaderEdit';
import { matchPlcHeaderLayouts } from '../src/domain/plcHeaderMatch';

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
const confirmedActions = [
  { action: 'rename' as const, pairIndex: 1, newName: ' Part to Part ', numeric: true },
  { action: 'delete' as const, pairIndex: 2, newName: '', numeric: false },
];
const sampleScope = { station_id: 'SD803466X01', station_op: 1255 };
assert.deepEqual(getOtherBufferHeaderScope(1255, sampleScope, ['TORQUE', '', ''], confirmedActions), {
  station_id: 'SD803466X01', headers: ['TORQUE', '', ''],
  renames: [{ pair_index: 1, new_name: 'Part to Part', numeric: true }],
});
assert.equal(getOtherBufferHeaderScope(1256, sampleScope, ['TORQUE', '', ''], confirmedActions), null);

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

const summary: WizardErrorSummary = {
  Error_Code: 12, Records: 5500, Oldest_ID: 90610743, Latest_ID: 90616243,
  Date_From: '2026-12-16', Date_To: '2026-12-17', message_groups: 1,
  messages: [{ station_id: 'SD803117X01', message: 'UNKNOWN COLUMN(s) ,.', records: 5500 }],
};
const unnamed = { ...summary, headers: ['', ''] };
for (const data of [',0,,0.0', ',, ,0', ',,,']) {
  assert.deepEqual(getPlcHeaderTarget('NexTrace_CD6', 1300, unnamed, summary, [], { data }), {
    stationOp: 1300,
    dbName: 'NexTrace_CD6',
    selection: { stationId: 'SD803117X01', oldestId: 90610743, latestId: 90616243 },
  });
}
for (const data of [undefined, ',0,,A23', ',1e-400,,0', 'TORQUE,0,,N123', ',A23']) {
  assert.deepEqual(getPlcHeaderTarget('NexTrace_CD6', 1300, unnamed, summary, [], { data }), {
    stationOp: 1300, dbName: 'NexTrace_CD6', sampleId: 90610743,
  });
}

const firstPieceError = { ...summary, Oldest_ID: 1015001, headers: ['TORQUE', ''] };
assert.deepEqual(getPlcHeaderTarget('NexTrace_GM', 1015, firstPieceError, undefined, [], { data: 'TORQUE,1,,First Piece' }), {
  stationOp: 1015, dbName: 'NexTrace_GM', sampleId: 1015001,
});
assert.deepEqual(getPlcHeaderTarget('NexTrace_GM', 1015, { ...firstPieceError, Error_Code: 85 }, undefined, [], { hasMissingHeader: true }), {
  stationOp: 1015, dbName: 'NexTrace_GM', sampleId: 1015001,
});
assert.equal(getPlcHeaderTarget('NexTrace_GM', 1015, firstPieceError), null);

const marker = 'Blank NAME found in PLC element(6)';
assert.deepEqual(plcHeaderMarkersInData(`TORQUE,1,${marker},ABC,LOT,${marker}`), [marker]);
assert.deepEqual(plcHeaderMarkersInData(`TORQUE,1,${marker},ABC,${marker},DEF`), []);
assert.deepEqual(plcHeaderMarkersInData(`TORQUE,1,${marker}`), []);
assert.deepEqual(plcHeaderMarkersInData('BLANK NAME FOUND IN PLC,ABC'), ['BLANK NAME FOUND IN PLC']);
const candidate = { token: marker, stationId: 'SD803089X01', latestId: 157830766n, records: 4860 };
const rename = buildPlcHeaderEditSql('NexTrace_CD6', 1235, candidate, 'header', 'SUB STRAP PART NUMBER');
assert.ok(rename);
assert.match(rename, /b\.StationOP = 1235 AND b\.StationID = N'SD803089X01' AND b\.ID <= 157830766/);
assert.match(rename, /structure\.tokens % 2 = 0 AND structure\.markers = 1 AND structure\.duplicates = 0/);
assert.match(rename, /structure\.position THEN N'SUB STRAP PART NUMBER'/);
const valueEdit = buildPlcHeaderEditSql('NexTrace_CD6', 1235, candidate, 'value', "PART'S CODE");
assert.ok(valueEdit);
assert.match(valueEdit, /structure\.position \+ 1 THEN N'PART''S CODE'/);
assert.doesNotMatch(valueEdit, /PROCESSING_ERROR|structure\.duplicates/);
assert.equal(buildPlcHeaderEditSql('NexTrace_CD6', 1235, candidate, 'header', 'BAD,HEADER'), null);

const sampleRename = buildPlcHeaderEditSql('NexTrace_CD6', 1235, candidate, 'header', "Supplier's code", undefined, {
  oldestId: 157830700n,
  requireMappedNameToRequeue: true,
  sample: {
    headers: `TORQUE,${marker},LOT`, reading: ' 07 ', model: 'A', dataFunction: '10', processingError: 12,
    errorMessage: `UNKNOWN COLUMN(s) ${marker},OTHER.`,
  },
});
assert.ok(sampleRename);
assert.match(sampleRename, /b\.ID BETWEEN 157830700 AND 157830766/);
assert.match(sampleRename, /structure\.headers COLLATE Latin1_General_100_BIN2 = N'TORQUE,Blank NAME found in PLC element\(6\),LOT'/);
assert.match(sampleRename, /structure\.reading COLLATE Latin1_General_100_BIN2 = N' 07 '/);
assert.match(sampleRename, /b\.PROCESSING_ERROR = 12\s+AND DATALENGTH\(CONVERT\(nvarchar\(max\), b\.ERROR_MESSAGE\)\)/);
assert.match(sampleRename, /WHEN CONVERT\(int, token\.\[key\]\) = structure\.position THEN N'Supplier''s code'/);
assert.match(sampleRename, /AND TRIM\(m\.NAME_IN_HEADER\) COLLATE Latin1_General_100_CI_AS = N'Supplier''s code'/);
const bufferRename = buildPlcHeaderEditSql('NexTrace_CD6', 1235, candidate, 'header', 'RH RUNDOWN', undefined, {
  requireMappedNameToRequeue: true,
});
assert.ok(bufferRename);
assert.match(bufferRename, /b\.StationID = N'SD803089X01' AND b\.ID <= 157830766/);
assert.doesNotMatch(bufferRename, /structure\.reading|structure\.headers|b\.ID BETWEEN/);
assert.match(bufferRename, /WHERE o\.StationOP = b\.StationOP AND o\.StationID = b\.StationID/);

const layout = (headers: string, overrides: Partial<PlcBufferLayout> = {}): PlcBufferLayout => ({
  headers, model: 'A', data_function: '10', latest_id: '157900000', records: 5, pending: 4, requeue: 1, ...overrides,
});
const damaged = layout(`EA STRAP LOT NUMBER,${marker},TORQUE RETRY 1`, {
  records: 40_000, pending: 34_000, requeue: 5_000,
});
const part = layout('EA STRAP LOT NUMBER,SUB STRAP PART NUMBER,TORQUE RETRY 1', { model: 'B', records: 500 });
const otherFunction = layout('EA STRAP LOT NUMBER,SUB STRAP LOT NUMBER,TORQUE RETRY 1', { data_function: '20' });
const mappedHeaders = ['SUB STRAP PART NUMBER', 'SUB STRAP LOT NUMBER'];
const exact = matchPlcHeaderLayouts('NexTrace_CD6', 1235, candidate, {
  layouts: [damaged, part, otherFunction], mapped_headers: mappedHeaders,
});
assert.equal(exact.scanned, 40_505);
assert.equal(exact.marked, 40_000);
assert.equal(exact.unresolved, 0);
assert.equal(exact.candidates.length, 1);
const bulk = exact.candidates[0];
assert.equal(bulk.name, 'SUB STRAP PART NUMBER');
assert.equal(bulk.records, 40_000);
assert.equal(bulk.pending, 34_000);
assert.equal(bulk.requeue, 5_000);
assert.ok(bulk.sql);
assert.match(bulk.sql, /b\.ID <= matched\.latest_id/);
assert.match(bulk.sql, /"model":"A","data_function":"10","latest_id":"157900000"/);
assert.match(bulk.sql, /structure\.headers COLLATE Latin1_General_100_BIN2 = matched\.headers/);
assert.match(bulk.sql, /SET DATA = repaired\.data/);
assert.doesNotMatch(bulk.sql, /AND b\.PROCESSING_ERROR = [012]/);

const conflict = matchPlcHeaderLayouts('Line', 1235, candidate, {
  layouts: [damaged, { ...part, model: 'A' }, { ...otherFunction, data_function: '10' }], mapped_headers: mappedHeaders,
});
assert.equal(conflict.unresolved, 40_000);
assert.equal(conflict.candidates.length, 2);
assert.ok(conflict.candidates.every(match => match.sql === null));

const expanded = matchPlcHeaderLayouts('Line', 1235, candidate, {
  layouts: [damaged, layout('EA STRAP LOT NUMBER,SUB STRAP PART NUMBER,SUB STRAP LOT NUMBER,TORQUE RETRY 1', { model: 'B' })],
  mapped_headers: mappedHeaders,
});
assert.deepEqual(expanded.candidates.map(match => [match.name, match.possible]), [
  ['SUB STRAP PART NUMBER', 40_000], ['SUB STRAP LOT NUMBER', 0],
]);
assert.ok(expanded.candidates[0].sql);
assert.equal(expanded.candidates[1].sql, null);

import { scopeHeaderVariant } from '../src/presentation/viewmodels/mappingVariant';
import assert from 'node:assert/strict';
import { getDuplicateBufferScope, planDuplicateRepair, simulateHeaderRepair, suggestDuplicateEdits } from '../src/presentation/viewmodels/duplicateHeaderRepair';
import { buildScopedHeaderUpdate } from '../src/presentation/viewmodels/emptyHeaderRepair';
import type { ErrorVariantDetail } from '../src/domain/entities';

const headers = [
  'TORQUE', 'ANGLE', 'RUNDOWN ANGLE', 'EA STRAP PART NUMBER', 'SUB STRAP PART NUMBER',
  'SUB STRAP LOT NUMBER', 'SUB STRAP PART NUMBER', 'TORQUE RETRY 1', 'ANGLE RETRY 1',
  'RUNDOWN RETRY 1', 'TORQUE RETRY 2', 'ANGLE RETRY 2', 'RUNDOWN RETRY 2',
  'TORQUE RETRY 3', 'ANGLE RETRY 3', 'RUNDOWN RETRY 3', 'PRIMERA PIEZA',
];
const variant: ErrorVariantDetail = {
  variant: 'duplicate_columns', station_id: 'SD803099X01', sample_id: 129712558, Records: 4145,
  pattern_sql: null, headers, dup_headers: [headers[6]], message: 'UNKNOWN COLUMN(s) PRIMERA PIEZA.',
};
const scoped = scopeHeaderVariant(variant, 133933441);
const filter = scoped.pattern_sql!;
assert.match(filter, /StationID COLLATE Latin1_General_100_BIN2 = N'SD803099X01'/);
assert.match(filter, /ID BETWEEN 129712558 AND 133933441/);
assert.match(filter, /OPENJSON.* = 34 AND NOT EXISTS/);
assert.match(filter, /WHEN 8 THEN N'SUB STRAP PART NUMBER'.*WHEN 12 THEN N'SUB STRAP PART NUMBER'/);
assert.ok(!filter.includes('ERROR_MESSAGE'));
assert.equal(scopeHeaderVariant({ ...variant, station_id: null }, 133933441).pattern_sql, null);
assert.equal(scopeHeaderVariant(variant, 0).pattern_sql, null);
assert.equal(scopeHeaderVariant({ ...variant, variant: 'missing_columns' }, 133933441).pattern_sql, null);
assert.match(scopeHeaderVariant({ ...variant, pattern_sql: '(ID = 42)' }, 133933441).pattern_sql!, /ID = 42/);
assert.match(scopeHeaderVariant({ ...variant, station_id: "S'1" }, 133933441).pattern_sql!, /S''1/);

const rows = headers.map((header, pos) => ({ header, pos }));
const mapping = [...new Set(headers)].map(NAME_IN_HEADER => ({ NAME_IN_HEADER, Numeric: 0 }));
mapping.push({ NAME_IN_HEADER: 'SUB STRAP PART NUMBER 2', Numeric: 1 });
const edits = suggestDuplicateEdits(rows, mapping);
const plan = planDuplicateRepair(rows, edits, mapping);
assert.equal(plan.error, '');
assert.deepEqual(plan.missing, ['SUB STRAP PART NUMBER 2 TEXT']);
assert.deepEqual(plan.textAlternatives, ['SUB STRAP PART NUMBER 2']);
assert.deepEqual(plan.actions, [{ pairIndex: 6, action: 'rename', newName: plan.missing[0] }]);
const sql = buildScopedHeaderUpdate('NexTrace_CD6', 1430, 12, filter, plan.actions, true);
assert.ok(sql.includes(filter));
assert.match(sql, /WHEN 12 THEN N'SUB STRAP PART NUMBER 2 TEXT'/);
assert.match(sql, /PROCESSING_ERROR = 0/);
assert.match(sql, /b.StationOP = 1430 AND b.PROCESSING_ERROR = 12/);
assert.ok(!sql.includes('CHARINDEX'));
const raw = headers.flatMap((h, i) => [h, i === 6 ? 'S4630331' : i === 3 ? headers[6] : '00']).join(',');
const expected = raw.split(',');
expected[12] = plan.missing[0];
assert.equal(simulateHeaderRepair(raw, plan.actions), expected.join(','));
assert.equal(simulateHeaderRepair('A,1,A,2', [{ pairIndex: 1, action: 'delete', newName: '' }]), 'A,1');
assert.equal(planDuplicateRepair(rows, edits, [...mapping, { NAME_IN_HEADER: plan.missing[0], Numeric: 0 }]).missing.length, 0);
for (const invalid of [headers[6].toLowerCase(), 'bad,name', '', 'SUB STRAP PART NUMBER 2']) {
  const bad = edits.map(e => e.pos === 6 ? { ...e, newHeader: invalid } : e);
  assert.ok(planDuplicateRepair(rows, bad, mapping).error);
}
const deleted = planDuplicateRepair(rows, edits.map(e => ({ ...e, delete: e.pos === 6 })), mapping);
assert.equal(deleted.error, '');
assert.deepEqual(deleted.missing, []);
assert.match(buildScopedHeaderUpdate('db', 1430, 12, filter, deleted.actions, true), /\[Counter\] = \[Counter\] - 1/);
const collisions = ['A', 'A', 'A 2', 'A'].map((header, pos) => ({ header, pos }));
assert.deepEqual(suggestDuplicateEdits(collisions, []).map(e => e.newHeader), ['A', 'A 3', 'A 2', 'A 4']);

const rivetHeader = 'RIGHT RIVET POSITION';
const rivetRows = [rivetHeader, 'EFFORT', rivetHeader].map((header, pos) => ({ header, pos }));
const rivetNames = [`${rivetHeader} MAX`, 'EFFORT', `${rivetHeader} MIN`];
const rivetEdits = rivetNames.map((newHeader, pos) => ({ pos, newHeader, delete: false }));
const rivetMapping = rivetNames.map(NAME_IN_HEADER => ({ NAME_IN_HEADER, Numeric: 1 }));
const rivetData = `${rivetHeader} ,11.0000000,EFFORT,52.58,${rivetHeader},9.00000000`;
const rivetPlan = planDuplicateRepair(rivetRows, rivetEdits, rivetMapping, [rivetData, rivetData.replace('9.00000000', ' 9 ')]);
assert.equal(rivetPlan.error, '');
assert.deepEqual(rivetPlan.numericPositions, [0, 2]);
assert.equal(simulateHeaderRepair(rivetData, rivetPlan.actions), `${rivetNames[0]},11.0000000,EFFORT,52.58,${rivetNames[2]},9.00000000`);
assert.match(buildScopedHeaderUpdate('NexTrace_CD6', 1490, 12, 'ID = 1', rivetPlan.actions, true, rivetPlan.numericPositions),
  /token\.\[key\]\) IN \(1, 5\)[\s\S]+TRY_CONVERT\(float/);

const station = { station_id: 'SD803099X01', station_op: 1490 };
const mixed = planDuplicateRepair(rivetRows, rivetEdits, rivetMapping, [rivetData, rivetData.replace('9.00000000', 'ABC')]);
assert.match(mixed.error, /requires numeric values at position 3/);
assert.deepEqual(getDuplicateBufferScope(1490, station, rivetData, rivetRows, mixed), {
  station_id: station.station_id, headers: [`${rivetHeader} `, 'EFFORT', rivetHeader], mode: 'duplicate',
  renames: [
    { pair_index: 0, new_name: rivetNames[0], numeric: true },
    { pair_index: 2, new_name: rivetNames[2], numeric: true },
  ],
});
assert.equal(getDuplicateBufferScope(1491, station, rivetData, rivetRows, rivetPlan), null);
const remove = planDuplicateRepair(rivetRows, rivetEdits.map(edit => ({ ...edit, delete: edit.pos === 2 })), rivetMapping, [rivetData]);
assert.equal(getDuplicateBufferScope(1490, station, rivetData, rivetRows, remove), null);

const confirmedNames = [`${rivetHeader} MIN`, 'EFFORT', `${rivetHeader} MAX`];
const confirmedEdits = confirmedNames.map((newHeader, pos) => ({ pos, newHeader, delete: false }));
const confirmed = planDuplicateRepair(rivetRows, confirmedEdits, rivetMapping, [rivetData]);
const expanded = getDuplicateBufferScope(1490, station, rivetData, rivetRows, confirmed);
assert.deepEqual(expanded?.renames.map(({ pair_index, new_name }) => [pair_index, new_name]), [
  [0, `${rivetHeader} MIN`], [2, `${rivetHeader} MAX`],
]);
assert.equal(simulateHeaderRepair(rivetData, confirmed.actions), `${rivetHeader} MIN,11.0000000,EFFORT,52.58,${rivetHeader} MAX,9.00000000`);

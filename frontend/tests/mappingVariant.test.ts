import assert from 'node:assert/strict';
import type { ErrorVariantDetail } from '../src/domain/entities';
import { buildMappedRetryFilter, scopeHeaderVariant } from '../src/presentation/viewmodels/mappingVariant';

const variant: ErrorVariantDetail = {
  variant: 'missing_columns', station_id: 'SD803099X01', sample_id: 129712558, Records: 4145,
  pattern_sql: null, dup_headers: [], message: 'UNKNOWN COLUMN(s) PRIMERA PIEZA.',
  headers: ['TORQUE','ANGLE','RUNDOWN ANGLE','EA STRAP PART NUMBER','SUB STRAP PART NUMBER',
    'SUB STRAP LOT NUMBER','SUB STRAP PART NUMBER 2','TORQUE RETRY 1','ANGLE RETRY 1','RUNDOWN RETRY 1',
    'TORQUE RETRY 2','ANGLE RETRY 2','RUNDOWN RETRY 2','TORQUE RETRY 3','ANGLE RETRY 3','RUNDOWN RETRY 3','PRIMERA PIEZA'],
};
const other = { ...variant, Records: 853, sample_id: 129820629, headers: variant.headers!.filter((_, i) => i !== 5 && i !== 6) };
const full = scopeHeaderVariant(variant, 133933441).pattern_sql!;
const short = scopeHeaderVariant(other, 133933441).pattern_sql!;
assert.match(full, /StationID COLLATE Latin1_General_100_BIN2 = N'SD803099X01'/);
assert.match(full, /ID BETWEEN 129712558 AND 133933441/);
assert.match(full, / = 34 AND NOT EXISTS.*WHEN 32 THEN N'PRIMERA PIEZA'/);
assert.match(short, / = 30 AND NOT EXISTS.*WHEN 28 THEN N'PRIMERA PIEZA'/);
assert.ok(!short.includes('SUB STRAP PART NUMBER 2'));
assert.ok(!full.includes('ERROR_MESSAGE'));
assert.equal(scopeHeaderVariant({ ...variant, station_id: null }, 133933441).pattern_sql, null);
assert.equal(scopeHeaderVariant({ ...variant, headers: [] }, 133933441).pattern_sql, null);
assert.equal(scopeHeaderVariant({ ...variant, headers: ['A','A'] }, 133933441).pattern_sql, null);
assert.equal(scopeHeaderVariant({ ...variant, variant: 'empty_headers' }, 133933441).pattern_sql, null);
assert.match(scopeHeaderVariant({ ...variant, pattern_sql: '(ID = 123)' }, 133933441).pattern_sql!, /ID = 123/);
const compatible = buildMappedRetryFilter('NexTrace_CD6', 48, full);
assert.ok(compatible.includes(full));
assert.match(compatible, /op\.StationID = TA_BUFFER_TABLE\.StationID/);
assert.match(compatible, /op\.id_GROUP = 48/);
assert.match(compatible, /TA_LINE_OPERATION_MAPPING/);
assert.match(compatible, /m\.DISPLAY_NAME IS NULL/);
assert.match(compatible, /ISNUMERIC\(pair.reading\) = 0/);
assert.match(compatible, /pair.pos % 2 = 0/);

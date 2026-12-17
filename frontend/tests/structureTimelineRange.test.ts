import assert from 'node:assert/strict';
import type { StructureTimelineSegment } from '../src/domain/entities';
import { applyMappedHeaders, buildSegmentOptions, getStructureSegmentRange } from '../src/presentation/viewmodels/structureTimelineRange';

function segment(first: string | null, last: string | null): StructureTimelineSegment {
  return { first_timestamp: first, last_timestamp: last, headers: [], record_count: 1,
    unmapped_headers: [], new_headers_vs_previous: [], sample_id: 1 };
}

const first = segment('2026-01-01T12:00:00.123000', '2026-01-01T12:00:01.999');
const next = segment('2026-01-01T12:00:02.000', '2026-01-01T23:59:59.999');
assert.deepEqual(getStructureSegmentRange(first, undefined, next), {
  from: '2026-01-01T12:00:00.123', to: '2026-01-01T12:00:02.000',
});
assert.deepEqual(getStructureSegmentRange(next, first), {
  from: '2026-01-01T12:00:02.000', to: '2026-01-02T00:00:00.000',
});
const collision = segment('2026-01-01T12:00:01.999', '2026-01-01T12:00:03');
assert.equal(getStructureSegmentRange(first, undefined, collision), null);
assert.equal(getStructureSegmentRange(collision, first), null);
assert.equal(getStructureSegmentRange(segment(null, null)), null);
assert.equal(getStructureSegmentRange(segment('2026-01-01T12:00:00.000001', '2026-01-01T12:00:01')), null);
assert.equal(getStructureSegmentRange(segment('9999-12-31T23:59:59.999', '9999-12-31T23:59:59.999')), null);

assert.deepEqual(buildSegmentOptions([first, next]).map(option => option.range), [
  { from: '2026-01-01T12:00:00.123', to: '2026-01-01T12:00:02.000' },
  { from: '2026-01-01T12:00:02.000', to: '2026-01-02T00:00:00.000' },
]);
assert.deepEqual(buildSegmentOptions([first, collision]).map(option => option.range), [null, null]);
assert.equal(buildSegmentOptions([first, next])[1].segment, next);

const unmappedSegment = { ...segment('2026-01-01T00:00:00', '2026-01-02T00:00:00'), headers: ['Z', 'A', '', 'A'], unmapped_headers: ['A', 'Z'] };
assert.deepEqual(applyMappedHeaders([unmappedSegment], ['A']).map(item => item.unmapped_headers), [['Z']]);
assert.deepEqual(applyMappedHeaders([unmappedSegment], ['A', 'Z']).map(item => item.unmapped_headers), [[]]);
assert.deepEqual(applyMappedHeaders([unmappedSegment], []).map(item => item.unmapped_headers), [['A', 'Z']]);
assert.deepEqual(unmappedSegment.unmapped_headers, ['A', 'Z']);
assert.equal(applyMappedHeaders([unmappedSegment], ['A'])[0].record_count, unmappedSegment.record_count);

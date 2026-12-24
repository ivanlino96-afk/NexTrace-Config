import assert from 'node:assert/strict';
import { drainRangeKey, drainStatusByRange, mergeDrainErrorBreakdown, observeDrainRate, pausedDrainForRepair, runningDrainsByOp } from '../src/presentation/viewmodels/drainActivity';

type Input = Parameters<typeof runningDrainsByOp>[0][number];
const drain = (overrides: Partial<Input>): Input => ({
  stationOp: 1870, dbName: 'NexTrace_CD6', phase: 'running', remaining: 100, ...overrides,
});

assert.equal(runningDrainsByOp([], 'NexTrace_CD6').size, 0);

const single = runningDrainsByOp([drain({})], 'NexTrace_CD6');
assert.deepEqual(single.get('1870'), { count: 1, remaining: 100 });

const parallel = runningDrainsByOp([drain({ remaining: 100 }), drain({ remaining: 250 })], 'NexTrace_CD6');
assert.deepEqual(parallel.get('1870'), { count: 2, remaining: 350 });

assert.equal(runningDrainsByOp([drain({ phase: 'queued' })], 'NexTrace_CD6').size, 0);
assert.equal(runningDrainsByOp([drain({ phase: 'done' })], 'NexTrace_CD6').size, 0);
assert.equal(runningDrainsByOp([drain({ phase: 'interrupted' })], 'NexTrace_CD6').size, 0);
assert.equal(runningDrainsByOp([drain({ dbName: 'NexTrace_GM' })], 'NexTrace_CD6').size, 0);
assert.equal(runningDrainsByOp([drain({ dbName: 'nextrace_cd6' })], 'NexTrace_CD6').size, 1);

const mixed = runningDrainsByOp([drain({}), drain({ stationOp: 1880, remaining: 7 })], 'NexTrace_CD6');
assert.deepEqual([...mixed.keys()].sort(), ['1870', '1880']);

type RangeInput = Parameters<typeof drainStatusByRange>[0][number];
const rangeDrain = (overrides: Partial<RangeInput>): RangeInput => ({
  stationOp: 1910, dbName: 'NexTrace_CD6', phase: 'running', dateRange: { from: 'a', to: 'b' }, ...overrides,
});

assert.equal(drainRangeKey({ from: 'a', to: 'b' }), 'a|b');
assert.equal(drainStatusByRange([], 1910, 'NexTrace_CD6').size, 0);
assert.equal(drainStatusByRange([rangeDrain({})], 1910, 'NexTrace_CD6').get('a|b'), 'running');
assert.equal(drainStatusByRange([rangeDrain({ phase: 'queued' })], 1910, 'NexTrace_CD6').get('a|b'), 'queued');
assert.equal(drainStatusByRange([rangeDrain({ phase: 'queued' }), rangeDrain({})], 1910, 'NexTrace_CD6').get('a|b'), 'running');
assert.equal(drainStatusByRange([rangeDrain({ phase: 'done' })], 1910, 'NexTrace_CD6').size, 0);
assert.equal(drainStatusByRange([rangeDrain({ phase: 'error' })], 1910, 'NexTrace_CD6').size, 0);
assert.equal(drainStatusByRange([rangeDrain({ stationOp: 1870 })], 1910, 'NexTrace_CD6').size, 0);
assert.equal(drainStatusByRange([rangeDrain({ dbName: 'NexTrace_GM' })], 1910, 'NexTrace_CD6').size, 0);
assert.equal(drainStatusByRange([rangeDrain({ dateRange: undefined })], 1910, 'NexTrace_CD6').size, 0);

const pausedRange = { ...rangeDrain({ phase: 'paused' }), runId: 'first' };
const otherRange = { ...pausedRange, runId: 'second', dateRange: { from: 'c', to: 'd' } };
assert.equal(pausedDrainForRepair([pausedRange], 'nextrace_cd6', 1910), pausedRange);
assert.equal(pausedDrainForRepair([pausedRange, otherRange], 'NexTrace_CD6', 1910), undefined);
assert.equal(pausedDrainForRepair([pausedRange, otherRange], 'NexTrace_CD6', 1910, 'second'), otherRange);
assert.equal(pausedDrainForRepair([pausedRange], 'NexTrace_CD6', 1910, 'second'), undefined);
assert.equal(pausedDrainForRepair([pausedRange], 'NexTrace_GM', 1910, 'first'), undefined);
assert.equal(pausedDrainForRepair([pausedRange], 'NexTrace_CD6', 1915, 'first'), undefined);
assert.equal(pausedDrainForRepair([{ ...pausedRange, cancelRequested: true }], 'NexTrace_CD6', 1910), undefined);
assert.equal(pausedDrainForRepair([{ ...pausedRange, phase: 'running' }], 'NexTrace_CD6', 1910), undefined);

const rateSnapshot = (processed: number, errors = 0) => ({ processed_total: processed, errors_total: errors });
const opening = observeDrainRate(undefined, rateSnapshot(4_000, 200), 0);
const firstAdvance = observeDrainRate(opening, rateSnapshot(4_500, 200), 3_000);
assert.equal(firstAdvance.recordsPerMinute, null);
const duplicate = observeDrainRate(firstAdvance, rateSnapshot(4_500, 200), 9_000);
const secondAdvance = observeDrainRate(duplicate, rateSnapshot(4_999, 201), 13_000);
assert.equal(secondAdvance.recordsPerMinute, 3_000);
assert.equal(observeDrainRate(secondAdvance, rateSnapshot(4_999, 201), 16_000).recordsPerMinute, 3_000);

let rolling = secondAdvance;
for (let batch = 1; batch <= 5; batch++) {
  rolling = observeDrainRate(rolling, rateSnapshot(4_999 + 500 * batch, 201), 13_000 + batch * 5_000);
}
assert.equal(rolling.recordsPerMinute, 6_000);

const resumed = observeDrainRate(rolling, rateSnapshot(8_000, 201), 100_000);
assert.equal(resumed.recordsPerMinute, null);
const resumedAdvance = observeDrainRate(resumed, rateSnapshot(8_500, 201), 103_000);
assert.equal(observeDrainRate(resumedAdvance, rateSnapshot(9_000, 201), 113_000).recordsPerMinute, 3_000);
assert.equal(observeDrainRate(rolling, rateSnapshot(7_000, 201), 40_000).recordsPerMinute, null);
assert.deepEqual(observeDrainRate(rolling, { ...rateSnapshot(7_500), recent_records_per_minute: 0 }, 40_000), { recordsPerMinute: 0 });
assert.deepEqual(observeDrainRate(rolling, { ...rateSnapshot(7_500), recent_records_per_minute: null }, 40_000), { recordsPerMinute: null });

const knownErrors = [{ code: 12, count: 500 }];
assert.deepEqual(mergeDrainErrorBreakdown(500, [], knownErrors), knownErrors);
assert.deepEqual(mergeDrainErrorBreakdown(500, undefined, knownErrors), knownErrors);
assert.deepEqual(mergeDrainErrorBreakdown(0, knownErrors, knownErrors), []);
const updatedErrors = [{ code: 85, count: 1 }];
assert.deepEqual(mergeDrainErrorBreakdown(1, updatedErrors, knownErrors), updatedErrors);
assert.equal(drainStatusByRange([rangeDrain({ dbName: 'nextrace_cd6' })], 1910, 'NexTrace_CD6').size, 1);

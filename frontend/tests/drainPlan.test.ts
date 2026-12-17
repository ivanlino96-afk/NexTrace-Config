import assert from 'node:assert/strict';
import type { DrainDateRange } from '../src/domain/entities';
import { MAX_PARALLEL_DRAINS, planDrainRuns, selectFirst, toDrainRange, toggleSelection } from '../src/presentation/viewmodels/drainPlan';

const range = (n: number): DrainDateRange => ({ from: `2026-01-0${n}T00:00:00`, to: `2026-01-0${n + 1}T00:00:00` });
const queues = (runs: { queue: boolean }[]) => runs.map(run => run.queue);

assert.equal(MAX_PARALLEL_DRAINS, 4);

assert.deepEqual(planDrainRuns({ ranges: [undefined], mode: 'sequential', queue: false }), [{ range: undefined, queue: false }]);
assert.deepEqual(queues(planDrainRuns({ ranges: [range(1), range(2), range(3)], mode: 'sequential', queue: false })), [false, true, true]);
assert.deepEqual(
  queues(planDrainRuns({ ranges: [1, 2, 3, 4, 5, 6].map(n => range(n)), mode: 'parallel', queue: false })),
  [false, false, false, false, true, true],
);
assert.deepEqual(queues(planDrainRuns({ ranges: [range(1), range(2), range(3)], mode: 'parallel', queue: true })), [true, true, true]);
assert.deepEqual(planDrainRuns({ ranges: [], mode: 'parallel', queue: false }), []);
assert.deepEqual(planDrainRuns({ ranges: [range(1), range(2)], mode: 'sequential', queue: false }).map(run => run.range), [range(1), range(2)]);

assert.deepEqual(toDrainRange('2026-01-01T10:00', '2026-01-01T11:00'), { from: '2026-01-01T10:00:00', to: '2026-01-01T11:00:00' });
assert.deepEqual(toDrainRange('2026-01-01T10:00:05', '2026-01-01T10:00:06.250'), { from: '2026-01-01T10:00:05', to: '2026-01-01T10:00:06.250' });
assert.equal(toDrainRange('2026-01-01T11:00', '2026-01-01T10:00'), null);
assert.equal(toDrainRange('2026-01-01T10:00', '2026-01-01T10:00'), null);
assert.equal(toDrainRange('', '2026-01-01T10:00'), null);
assert.equal(toDrainRange('garbage', '2026-01-01T10:00'), null);

assert.deepEqual(toggleSelection([], 3), [3]);
assert.deepEqual(toggleSelection([3], 3), []);
assert.deepEqual(toggleSelection([0, 1, 2, 3], 5), [0, 1, 2, 3]);
assert.deepEqual(toggleSelection([0, 1, 2, 3], 2), [0, 1, 3]);
assert.deepEqual(selectFirst([0, 2, 4, 6, 8]), [0, 2, 4, 6]);
assert.deepEqual(selectFirst([1, 2]), [1, 2]);

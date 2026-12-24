import assert from 'node:assert/strict';
import test from 'node:test';
import type { EmptyHeaderBufferPage, EmptyHeaderBufferScope } from '../src/domain/entities';
import type { ITraceAuditRepository } from '../src/domain/repositories';
import { WizardErrorAnalysisUseCase } from '../src/domain/usecases';

test('finds other processing statuses beyond the first page, including after a page with no matches', async () => {
  const pages: EmptyHeaderBufferPage[] = [
    { scanned: 10_000, counts: [{ error_code: 85, records: 1 }], incompatible_records: 1,
      sql: 'first', next_after_id: 20_000, through_id: 80_000 },
    { scanned: 10_000, counts: [], incompatible_records: 2, sql: null, next_after_id: 65_000, through_id: 80_000 },
    { scanned: 200, counts: [{ error_code: 0, records: 2 }, { error_code: 85, records: 1 }],
      incompatible_records: 0, sql: 'last', next_after_id: null, through_id: 80_000 },
  ];
  const scope: EmptyHeaderBufferScope = {
    station_id: 'SD803466X01', headers: ['TORQUE', ''], renames: [{ pair_index: 1, new_name: 'Eng', numeric: false }],
  };
  const signal = new AbortController().signal;
  const cursors: [number, number | null][] = [];
  const progress: number[] = [];
  const repo: Pick<ITraceAuditRepository, 'scanEmptyHeaderBufferPage'> = {
    async scanEmptyHeaderBufferPage(op, db, requestedScope, afterId, throughId, requestSignal) {
      assert.deepEqual([op, db, requestedScope, requestSignal], [1255, 'NexTrace_CD6', scope, signal]);
      return pages[cursors.push([afterId, throughId]) - 1];
    },
  };
  const result = await new WizardErrorAnalysisUseCase(repo as ITraceAuditRepository)
    .scanEmptyHeaderBuffer(1255, 'NexTrace_CD6', scope, signal, count => progress.push(count));

  assert.deepEqual(cursors, [[0, null], [20_000, 80_000], [65_000, 80_000]]);
  assert.deepEqual(progress, [10_000, 20_000, 20_200]);
  assert.deepEqual(result, { counts: [{ error_code: 0, records: 2 }, { error_code: 85, records: 2 }], incompatible_records: 3, sql: 'last' });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { QueuedEmptyTokenRepairPage } from '../src/domain/entities';
import type { ITraceAuditRepository } from '../src/domain/repositories';
import { WizardErrorAnalysisUseCase } from '../src/domain/usecases';

test('pending analysis includes later pages and keeps the latest matching cleanup', async () => {
  const pages: QueuedEmptyTokenRepairPage[] = [
    { scanned: 20_000, records: 8, sql: 'first', next_after_id: 30_000, through_id: 80_000 },
    { scanned: 20_000, records: 0, sql: null, next_after_id: 60_000, through_id: 80_000 },
    { scanned: 10_000, records: 2, sql: 'last', next_after_id: null, through_id: 80_000 },
  ];
  const signal = new AbortController().signal;
  const progress: number[] = [];
  const cursors: [number, number | null][] = [];
  const repository: Pick<ITraceAuditRepository, 'previewQueuedEmptyTokenRepairPage'> = {
    async previewQueuedEmptyTokenRepairPage(stationOp, dbName, afterId, throughId, requestSignal) {
      assert.equal(stationOp, 1247);
      assert.equal(dbName, 'NexTrace_CD6');
      assert.equal(requestSignal, signal);
      const index = cursors.push([afterId, throughId]) - 1;
      return pages[index];
    },
  };
  const useCase = new WizardErrorAnalysisUseCase(repository as ITraceAuditRepository);

  const result = await useCase.previewQueuedEmptyTokenRepair(1247, 'NexTrace_CD6', signal, value => progress.push(value));

  assert.deepEqual(cursors, [[0, null], [30_000, 80_000], [60_000, 80_000]]);
  assert.deepEqual(progress, [20_000, 40_000, 50_000]);
  assert.deepEqual(result, { records: 10, sql: 'last' });
});

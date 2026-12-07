import assert from 'node:assert/strict';
import { formatStructureScanProgress, shouldApplyScanProgressPoll } from '../src/presentation/viewmodels/structureTimelineProgress';

assert.equal(
  formatStructureScanProgress(null),
  'Scanning full history — this may take a moment on large backlogs…',
);
assert.equal(
  formatStructureScanProgress({ processed: 0, total: 0, pct: 0, last_timestamp: null }),
  'Scanning full history — this may take a moment on large backlogs…',
);
assert.equal(
  formatStructureScanProgress({ processed: 412000, total: 1000000, pct: 41.2, last_timestamp: '2023-04-12T10:15:00' }),
  'Scanning 2023-04-12 · 412,000/1,000,000 (41.2%)',
);
assert.equal(
  formatStructureScanProgress({ processed: 0, total: 50, pct: 0, last_timestamp: null }),
  'Scanning —  · 0/50 (0%)',
);

// A progress poll started before the main scan request settled (succeeded or
// failed) must still apply; one that resolves after must not reopen a
// finished/errored Task Tray entry back to "running".
assert.equal(shouldApplyScanProgressPoll({ cancelled: false, settled: false }), true);
assert.equal(shouldApplyScanProgressPoll({ cancelled: false, settled: true }), false);
assert.equal(shouldApplyScanProgressPoll({ cancelled: true, settled: false }), false);
assert.equal(shouldApplyScanProgressPoll({ cancelled: true, settled: true }), false);

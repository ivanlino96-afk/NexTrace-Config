import type { StructureTimelineProgress } from '../../domain/entities';

const FALLBACK = 'Scanning full history — this may take a moment on large backlogs…';

export function formatStructureScanProgress(progress: StructureTimelineProgress | null): string {
  if (!progress || progress.total <= 0) return FALLBACK;
  const date = progress.last_timestamp ? progress.last_timestamp.slice(0, 10) : '— ';
  return `Scanning ${date} · ${progress.processed.toLocaleString()}/${progress.total.toLocaleString()} (${progress.pct}%)`;
}

// A scan progress poll is in flight independently of the main scan request;
// the run registry it reads stays alive for 60s after the scan finishes, so a
// poll that resolves after the main request has settled (succeeded, failed,
// or was cancelled) must not reopen an already-finished Task Tray entry.
export function shouldApplyScanProgressPoll(state: { cancelled: boolean; settled: boolean }): boolean {
  return !state.cancelled && !state.settled;
}

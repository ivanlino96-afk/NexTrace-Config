import type { StructureTimelineProgress } from '../../domain/entities';

const FALLBACK = 'Scanning full history — this may take a moment on large backlogs…';

export function formatStructureScanProgress(progress: StructureTimelineProgress | null): string {
  if (!progress || progress.total <= 0) return FALLBACK;
  const date = progress.last_timestamp ? progress.last_timestamp.slice(0, 10) : '— ';
  return `Scanning ${date} · ${progress.processed.toLocaleString()}/${progress.total.toLocaleString()} (${progress.pct}%)`;
}

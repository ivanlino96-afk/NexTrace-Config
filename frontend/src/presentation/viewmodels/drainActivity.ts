import type { DrainDateRange, DrainProgressEvent, ErrorBreakdownEntry } from '../../domain/entities';
import type { DrainSession } from './useDrainManager';

const RECENT_PROGRESS_LIMIT = 5;
const MAX_POLL_GAP_MS = 15_000;

type DrainRateSnapshot = Pick<DrainProgressEvent, 'processed_total' | 'errors_total' | 'recent_records_per_minute'>;

interface DrainRateObservation {
  records: number;
  receivedAt: number;
  advancedAt: number | null;
  intervals: { records: number; durationMs: number }[];
}

export interface DrainRate {
  recordsPerMinute: number | null;
  observation?: DrainRateObservation;
}

export function observeDrainRate(previous: DrainRate | undefined, snapshot: DrainRateSnapshot, receivedAt: number): DrainRate {
  if (snapshot.recent_records_per_minute !== undefined) {
    return { recordsPerMinute: snapshot.recent_records_per_minute };
  }

  const records = snapshot.processed_total + snapshot.errors_total;
  if (!Number.isFinite(records)) return { recordsPerMinute: null };
  const observation = previous?.observation;
  if (previous && observation && receivedAt <= observation.receivedAt) return previous;
  // An updated counter after a gap in status polls gives no reliable batch duration.
  if (!observation || records < observation.records || receivedAt - observation.receivedAt > MAX_POLL_GAP_MS) {
    return { recordsPerMinute: null, observation: { records, receivedAt, advancedAt: null, intervals: [] } };
  }
  if (records === observation.records) {
    return { recordsPerMinute: previous?.recordsPerMinute ?? null, observation: { ...observation, receivedAt } };
  }

  const intervals = observation.intervals.slice(1 - RECENT_PROGRESS_LIMIT);
  // The first advance gives a baseline even when observation starts mid-batch.
  if (observation.advancedAt !== null) {
    intervals.push({ records: records - observation.records, durationMs: receivedAt - observation.advancedAt });
  }
  const durationMs = intervals.reduce((total, interval) => total + interval.durationMs, 0);
  const recentRecords = intervals.reduce((total, interval) => total + interval.records, 0);
  return {
    recordsPerMinute: durationMs > 0 ? recentRecords * 60_000 / durationMs : null,
    observation: { records, receivedAt, advancedAt: receivedAt, intervals },
  };
}

export function mergeDrainErrorBreakdown(
  errors: number, reported?: ErrorBreakdownEntry[], previous: ErrorBreakdownEntry[] = [],
): ErrorBreakdownEntry[] {
  if (errors === 0) return [];
  return reported?.length ? reported : previous;
}

export type RangeDrainInput = Pick<DrainSession, 'stationOp' | 'dbName' | 'phase' | 'dateRange'>;
export type PausedDrainInput = RangeDrainInput & Pick<DrainSession, 'runId' | 'cancelRequested'>;

export function pausedDrainForRepair(
  drains: readonly PausedDrainInput[], dbName: string, stationOp: number | null, linkedRunId?: string,
): PausedDrainInput | undefined {
  const database = dbName.toLowerCase();
  const matches = drains.filter(drain => drain.phase === 'paused' && !drain.cancelRequested
    && drain.dbName.toLowerCase() === database && drain.stationOp === stationOp
    && (linkedRunId === undefined || drain.runId === linkedRunId));
  return matches.length === 1 ? matches[0] : undefined;
}

export function drainRangeKey(range: DrainDateRange): string {
  return `${range.from}|${range.to}`;
}

export function drainStatusByRange(drains: RangeDrainInput[], stationOp: number, dbName: string): Map<string, 'running' | 'queued'> {
  const byRange = new Map<string, 'running' | 'queued'>();
  for (const drain of drains) {
    if (drain.stationOp !== stationOp || drain.dbName.toLowerCase() !== dbName.toLowerCase() || !drain.dateRange) continue;
    if (drain.phase !== 'running' && drain.phase !== 'queued') continue;
    const key = drainRangeKey(drain.dateRange);
    if (byRange.get(key) !== 'running') byRange.set(key, drain.phase);
  }
  return byRange;
}

export interface OpDrainActivity {
  count: number;
  remaining: number;
}

export type DrainActivityInput = Pick<DrainSession, 'stationOp' | 'dbName' | 'phase' | 'remaining'>;

export function runningDrainsByOp(drains: DrainActivityInput[], dbName: string): Map<string, OpDrainActivity> {
  const byOp = new Map<string, OpDrainActivity>();
  for (const drain of drains) {
    if (drain.phase !== 'running' || drain.dbName.toLowerCase() !== dbName.toLowerCase()) continue;
    const key = String(drain.stationOp);
    const current = byOp.get(key) ?? { count: 0, remaining: 0 };
    byOp.set(key, { count: current.count + 1, remaining: current.remaining + drain.remaining });
  }
  return byOp;
}

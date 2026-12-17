import { useEffect, useMemo, useRef, useState } from 'react';

import { getProcessMonitorUseCase } from '../../di';
import type { ProcessMonitorSnapshot } from '../../domain/entities';
import type { DrainRate } from './drainActivity';
import type { DrainSession } from './useDrainManager';

export interface ProcessRateSample {
  at: number;
  rate: number | null;
  drainTotals?: { processed: number; errors: number; remaining: number };
}

export interface ProcessRateSeries {
  id: string;
  name: string;
  source: 'Record Pull' | 'Drain';
  samples: ProcessRateSample[];
  database?: string | null;
  stationOp?: number;
  stations?: NonNullable<ProcessMonitorSnapshot['record_pull']>[number]['stations'];
}

interface AgentReading {
  siteKey: string;
  snapshot: ProcessMonitorSnapshot | null;
  history: ProcessMonitorSnapshot['record_pull'] | undefined;
}

const ACTIVITY_POLL_MS = 5_000;
const HISTORY_POLL_MS = 60_000;
const DRAIN_SAMPLE_MS = 5_000;
export const PROCESS_HISTORY_MS = 60 * 60_000;

export function useProcessMonitor(siteKey: string, open: boolean, drains: DrainSession[]) {
  const [reading, setReading] = useState<AgentReading | null>(null);
  const [drainSeries, setDrainSeries] = useState<ProcessRateSeries[]>([]);
  const observedRates = useRef(new Map<string, DrainRate>());

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    let timer: number | undefined;
    let pending = false;
    let nextHistoryAt = 0;
    const read = async () => {
      window.clearTimeout(timer);
      if (controller.signal.aborted || pending || document.hidden) return;
      pending = true;
      const includeHistory = Date.now() >= nextHistoryAt;
      if (includeHistory) nextHistoryAt = Date.now() + HISTORY_POLL_MS;

      try {
        const snapshot = await getProcessMonitorUseCase.execute(includeHistory, controller.signal);
        if (!controller.signal.aborted) {
          setReading(previous => ({
            siteKey,
            snapshot,
            history: includeHistory ? snapshot.record_pull : previous?.siteKey === siteKey ? previous.history : undefined,
          }));
        }
      } catch {
        if (!controller.signal.aborted) {
          setReading(previous => ({
            siteKey,
            snapshot: null,
            history: previous?.siteKey === siteKey ? previous.history : undefined,
          }));
        }
      } finally {
        pending = false;
        if (!controller.signal.aborted && !document.hidden) timer = window.setTimeout(read, ACTIVITY_POLL_MS);
      }
    };

    void read();
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', read);
      setReading(null);
    };
  }, [siteKey, open]);

  useEffect(() => {
    const at = Date.now();
    const cutoff = at - PROCESS_HISTORY_MS;
    const observations = new Map<string, { drain: DrainSession; rate: number }>();
    const nextObserved = new Map<string, DrainRate>();
    for (const drain of drains) {
      const recent = drain.recentRate;
      const rate = recent?.recordsPerMinute;
      if (drain.phase !== 'running' || drain.stopping || drain.retryAttempt || recent === undefined || rate == null || !Number.isFinite(rate) || rate < 0) continue;

      nextObserved.set(drain.runId, recent);
      if (observedRates.current.get(drain.runId) !== recent) observations.set(drain.runId, { drain, rate });
    }
    const previousObserved = observedRates.current;
    observedRates.current = nextObserved;

    setDrainSeries((previous: ProcessRateSeries[]) => {
      const updated = new Map<string, ProcessRateSeries>(previous.map(series => [series.id, series]));
      let changed = false;
      for (const series of previous) {
        const last = series.samples.at(-1);
        const visible = series.samples.filter(sample => sample.at >= cutoff);
        if (!visible.some(sample => sample.rate !== null)) {
          updated.delete(series.id);
          changed = true;
        } else if (previousObserved.has(series.id) && !nextObserved.has(series.id) && last?.rate != null) {
          updated.set(series.id, { ...series, samples: [...visible, { at, rate: null }] });
          changed = true;
        } else if (visible.length !== series.samples.length) {
          updated.set(series.id, { ...series, samples: visible });
          changed = true;
        }
      }
      for (const [id, { drain, rate }] of observations) {
        const series = updated.get(id);
        const samples = series?.samples ?? [];
        const last = samples.at(-1);
        const sameInterval = last?.rate != null && Math.floor(last.at / DRAIN_SAMPLE_MS) === Math.floor(at / DRAIN_SAMPLE_MS);
        updated.set(id, {
          id,
          name: drain.stationName,
          source: 'Drain',
          database: drain.dbName,
          stationOp: drain.stationOp,
          samples: [...(sameInterval ? samples.slice(0, -1) : samples), {
            at,
            rate,
            drainTotals: { processed: drain.processed, errors: drain.errors, remaining: drain.remaining },
          }],
        });
        changed = true;
      }
      return changed ? [...updated.values()] : previous;
    });
  }, [drains]);

  const current = open && reading?.siteKey === siteKey ? reading : null;
  const history = current?.history;
  const pullSeries = useMemo<ProcessRateSeries[]>(() => (history ?? []).map(group => ({
    id: `record-pull-${group.group_id}`,
    name: `${group.name} · #${group.group_id}`,
    source: 'Record Pull',
    database: group.database,
    stations: group.stations,
    samples: group.samples.map(sample => ({ at: Date.parse(sample.sampled_at), rate: sample.records_per_minute })),
  })), [history]);

  return {
    jobs: current?.snapshot?.active_jobs ?? [],
    recordPullJobsOnly: current?.snapshot?.record_pull_jobs_only === true,
    mode: current?.snapshot?.mode,
    agentStatus: current === null ? 'loading' : current.snapshot?.active_jobs ? 'ready' : 'unavailable',
    historyUnavailable: history === null || current?.snapshot === null && history === undefined,
    series: useMemo(() => [...pullSeries, ...drainSeries], [pullSeries, drainSeries]),
  } as const;
}

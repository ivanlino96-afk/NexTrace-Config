import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { getProcessMonitorUseCase } from '../../di';
import type { ParserCompletionSample, ProcessMonitorSnapshot } from '../../domain/entities';
import { measureParserRate, processDatabaseFamilies, processJobFamilies, type ParserRateReading, type ProcessDatabase } from '../../domain/processMonitor';
import type { DrainRate } from './drainActivity';
import type { DrainSession } from './useDrainManager';
import type { TaskSummary } from './useTaskTray';

export interface ProcessRateSample {
  at: number;
  rate: number | null;
  drainTotals?: { processed: number; errors: number; remaining: number };
}

export interface ProcessRateSeries {
  id: string;
  name: string;
  source: 'Record Pull' | 'Drain' | 'Parser';
  samples: ProcessRateSample[];
  database?: string | null;
  stationOp?: number;
  stations?: NonNullable<ProcessMonitorSnapshot['record_pull']>[number]['stations'];
}

interface AgentReading {
  siteKey: string;
  snapshot: ProcessMonitorSnapshot | null;
  history: ProcessMonitorSnapshot['record_pull'] | undefined;
  parser: ParserObservations;
}

interface ParserObservations {
  reading: ParserRateReading;
  samples: ProcessRateSample[];
}

type MonitorJob = NonNullable<ProcessMonitorSnapshot['active_jobs']>[number];
type ProcessEntry = { task: TaskSummary; job?: never } | { job: MonitorJob; task?: never };
type DatabaseReading = { siteKey: string; jobs: ReadonlyMap<string, readonly string[]> };

const ACTIVITY_POLL_MS = 5_000;
const HISTORY_POLL_MS = 60_000;
const DRAIN_SAMPLE_MS = 5_000;
const EMPTY_JOB_DATABASES: ReadonlyMap<string, readonly string[]> = new Map();
export const PROCESS_HISTORY_MS = 60 * 60_000;
export const PROCESS_CARD_GAP = 8;

function observeParserCompletion(
  previous: ParserObservations | undefined, counter: ParserCompletionSample | null | undefined, receivedAt: number,
): ParserObservations {
  const reading = measureParserRate(previous?.reading, counter);
  const samples = (previous?.samples ?? []).filter(sample => sample.at >= receivedAt - PROCESS_HISTORY_MS);
  if (reading !== previous?.reading && (reading.rate !== null || samples.at(-1)?.rate != null)) {
    samples.push({ at: receivedAt, rate: reading.rate });
  }
  return { reading, samples };
}

interface ProcessPage {
  start: number;
  end: number;
}

export const PROCESS_TASK_STATUS = {
  queued: 'Queued', running: 'Running', done: 'Completed', error: 'Error', cancelled: 'Stopped',
  pausing: 'Pausing…', paused: 'Paused', resuming: 'Resuming…',
};

export function getProcessStatus(task: TaskSummary, drain?: DrainSession): string {
  if (drain?.stopping) return 'Stopping';
  if (task.status === 'pausing' || task.status === 'paused' || task.status === 'resuming') return PROCESS_TASK_STATUS[task.status];
  if (drain?.retryAttempt) return 'Reconnecting';
  if (drain?.phase === 'error') return 'Failed';
  if (drain?.phase === 'stalled') return 'Stalled';
  if (drain?.phase === 'interrupted') return 'Interrupted';
  return PROCESS_TASK_STATUS[task.status];
}

export function formatProcessDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes) return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
  return `${seconds}s`;
}

export function getDrainMonitorTiming(drain: DrainSession | undefined, now: number) {
  const start = drain?.startedAt ?? (drain ? Number(drain.runId.slice(drain.runId.indexOf('_') + 1)) : NaN);
  const elapsed = Number.isFinite(start) && start > 0 ? Math.max(0, now - start) : null;
  const showingRate = drain?.phase === 'running' && !drain.retryAttempt && !drain.stopping;
  const rate = showingRate ? drain.recentRate?.recordsPerMinute ?? null : null;
  const eta = drain && rate !== null && rate > 0 ? drain.remaining / rate * 60000 : null;
  return { elapsed, showingRate, rate, eta };
}

export function useProcessCardPages(order: string) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState<ProcessPage[]>([{ start: 0, end: 1 }]);

  useLayoutEffect(() => {
    const viewport: HTMLDivElement | null = viewportRef.current;
    const list: HTMLUListElement | null = listRef.current;
    if (!viewport || !list) return;
    const items = Array.from(list.children, item => item.firstElementChild ?? item);
    const measure = () => {
      const height = viewport.clientHeight;
      const next: ProcessPage[] = [];
      let start = 0;
      let used = 0;
      items.forEach((item, index) => {
        const cardHeight = item.getBoundingClientRect().height;
        if (index > start && used + PROCESS_CARD_GAP + cardHeight > height) {
          next.push({ start, end: index });
          start = index;
          used = 0;
        }
        used += (index > start ? PROCESS_CARD_GAP : 0) + cardHeight;
      });
      next.push({ start, end: items.length });
      setPages(current => current.length === next.length
        && current.every((entry, index) => entry.start === next[index].start && entry.end === next[index].end) ? current : next);
    };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(viewport);
    items.forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [order]);

  return { viewportRef, listRef, pages };
}

export function isLiveProcessTask(task: TaskSummary) {
  return task.status !== 'done' && task.status !== 'error' && task.status !== 'cancelled';
}

export function isParseResultsJob(job: { name: string }) {
  return /(?:^|[\s_-])parse[\s_-]+results$/i.test(job.name.trim());
}

export function getProcessEntries(
  tasks: TaskSummary[], drains: ReadonlyMap<string, DrainSession>, jobs: MonitorJob[],
  databasesByJob: ReadonlyMap<string, readonly string[]>,
): Array<ProcessEntry & { databases: ProcessDatabase[] }> {
  const active = tasks.filter(isLiveProcessTask);
  const recent = tasks.filter(task => !isLiveProcessTask(task));
  const taskEntry = (task: TaskSummary) => ({
    task,
    databases: processDatabaseFamilies([drains.get(task.id)?.dbName ?? task.dbName ?? '']),
  });
  const jobEntry = (job: MonitorJob) => ({ job, databases: processJobFamilies(job.name, databasesByJob) });
  return [
    ...active.filter(task => task.kind === 'drain').map(taskEntry),
    ...jobs.filter(isParseResultsJob).map(jobEntry),
    ...active.filter(task => task.kind !== 'drain').map(taskEntry),
    ...jobs.filter(job => !isParseResultsJob(job)).map(jobEntry),
    ...recent.map(taskEntry),
  ];
}

export function useProcessMonitor(siteKey: string, open: boolean, drains: DrainSession[]) {
  const [reading, setReading] = useState<AgentReading | null>(null);
  const [databaseReading, setDatabaseReading] = useState<DatabaseReading | null>(null);
  const [drainSeries, setDrainSeries] = useState<ProcessRateSeries[]>([]);
  const observedRates = useRef(new Map<string, DrainRate>());

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    let timer: number | undefined;
    let pending = false;
    let nextHistoryAt = 0;
    let nextRoutingAt = 0;
    let routingPending = false;
    const readJobDatabases = async () => {
      if (routingPending || Date.now() < nextRoutingAt) return;
      routingPending = true;
      nextRoutingAt = Date.now() + HISTORY_POLL_MS;
      try {
        const jobs = await getProcessMonitorUseCase.getJobDatabases(controller.signal);
        if (!controller.signal.aborted) setDatabaseReading({ siteKey, jobs });
      } catch {
        // Agent activity remains usable while its Record Pull routing is unavailable.
      } finally {
        routingPending = false;
      }
    };
    const read = async () => {
      window.clearTimeout(timer);
      if (controller.signal.aborted || pending || document.hidden) return;
      pending = true;
      const includeHistory = Date.now() >= nextHistoryAt;
      if (includeHistory) nextHistoryAt = Date.now() + HISTORY_POLL_MS;

      try {
        const snapshot = await getProcessMonitorUseCase.execute(includeHistory, controller.signal);
        if (!controller.signal.aborted) {
          const receivedAt = Date.now();
          setReading(previous => {
            const sameSite = previous?.siteKey === siteKey ? previous : null;
            return {
              siteKey,
              snapshot,
              history: includeHistory ? snapshot.record_pull : sameSite?.history,
              parser: observeParserCompletion(sameSite?.parser, snapshot.gm_parser, receivedAt),
            };
          });
          if (snapshot.mode === 'sqlserver' && snapshot.active_jobs?.length) void readJobDatabases();
        }
      } catch {
        if (!controller.signal.aborted) {
          const receivedAt = Date.now();
          setReading(previous => {
            const sameSite = previous?.siteKey === siteKey ? previous : null;
            return {
              siteKey,
              snapshot: null,
              history: sameSite?.history,
              parser: observeParserCompletion(sameSite?.parser, null, receivedAt),
            };
          });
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
      setDatabaseReading(null);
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
  const parserSamples = current?.parser?.samples;
  const parserSeries = useMemo<ProcessRateSeries[]>(() => parserSamples?.length ? [{
    id: 'gm-parser-completions',
    name: 'Completed records',
    source: 'Parser',
    database: 'NexTrace_GM',
    samples: parserSamples,
  }] : [], [parserSamples]);

  return {
    jobs: current?.snapshot?.active_jobs ?? [],
    jobDatabases: open && databaseReading?.siteKey === siteKey ? databaseReading.jobs : EMPTY_JOB_DATABASES,
    recordPullJobsOnly: current?.snapshot?.record_pull_jobs_only === true,
    mode: current?.snapshot?.mode,
    agentStatus: current === null ? 'loading' : current.snapshot?.active_jobs ? 'ready' : 'unavailable',
    historyUnavailable: history === null || current?.snapshot === null && history === undefined,
    gmParserSample: parserSamples?.at(-1),
    gmParserAvailable: current === null || current.snapshot?.gm_parser != null,
    series: useMemo(() => [...parserSeries, ...pullSeries, ...drainSeries], [parserSeries, pullSeries, drainSeries]),
  } as const;
}

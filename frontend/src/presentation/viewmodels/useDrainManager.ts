import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiService } from '../../data/datasources/api';
import { processPauseUseCase } from '../../di';
import type { ActiveDrain, DrainDateRange, DrainProgressEvent, ErrorBreakdownEntry, SqlAgentJob } from '../../domain/entities';
import type { ToastType } from '../components/Toast';
import { mergeDrainErrorBreakdown, observeDrainRate, type DrainRate } from './drainActivity';
import { planDrainRuns, type DrainChoice, type PlannedRun } from './drainPlan';
import type { TaskSummary, TaskTray } from './useTaskTray';

const POLL_MS = 3000;
const LIVE_STATS_POLL_MS = 5000;
const RUN_START_GAP_MS = 150;

export interface DrainSession {
  runId: string;
  stationOp: number;
  stationName: string;
  dbName: string; // base contra la que corre ESTE drain — fija al arrancar, no la activa actual
  processed: number;
  errors: number;
  remaining: number;
  initialRemaining: number | null;
  phase: 'queued' | 'running' | 'paused' | 'done' | 'error' | 'cancelled' | 'stalled' | 'interrupted';
  errorMsg?: string;
  stopping?: boolean;
  pauseRequested?: boolean;
  retryAttempt?: number;
  recentRate?: DrainRate;
  startedAt?: number;
  stopRequestedAt?: number;
  errorBreakdown: ErrorBreakdownEntry[];
  liveStatsStatus?: 'loading' | 'ready' | 'unavailable';
  dateRange?: DrainDateRange;
  recoveryQueue?: boolean;
  recoveryChunkSize?: number;
  cancelRequested?: boolean;
  connectionLost?: boolean;
}

export function jobNameFor(dbName: string): string {
  return `${dbName.replace(/_/g, ' ')} - Parse Results`;
}

function pctForDrain(session: DrainSession): number {
  if (session.phase === 'done') return 100;
  if (session.phase === 'queued' || !session.initialRemaining) return 0;

  const progress = (session.initialRemaining - session.remaining) * 100 / session.initialRemaining;
  return Math.max(0, Math.min(100, Math.floor(progress)));
}

function statusForDrain(session: DrainSession): TaskSummary['status'] {
  if (session.phase === 'queued' || session.phase === 'running') return session.pauseRequested ? 'pausing' : session.phase;
  if (session.phase === 'paused' || session.phase === 'done' || session.phase === 'cancelled') return session.phase;
  return 'error';
}

// Gestiona los drenados por estación (uno o varios en paralelo) y los publica en la
// bandeja compartida `tray` (misma bandeja que usa el Fix Error Wizard) para que
// aparezcan como indicadores junto al FAB al minimizarlos.
export function useDrainManager(
  dbName: string,
  tray: TaskTray,
  onToast?: (msg: string, type: ToastType, title?: string) => void
) {
  const [drains, setDrains] = useState<Record<string, DrainSession>>({});
  const [job, setJob] = useState<SqlAgentJob | null>(null);
  const [choiceStation, setChoiceStation] = useState<{ op: number; name: string; dbName: string; dateRange?: DrainDateRange } | null>(null);
  const [gateStation, setGateStation] = useState<{ op: number; name: string; dbName: string; queue: boolean; runs: PlannedRun[] } | null>(null);
  const [checkingGate, setCheckingGate] = useState(false);
  const [togglingJob, setTogglingJob] = useState(false);
  const controllers = useRef<Record<string, AbortController>>({});
  const liveStatsRequests = useRef(new Map<string, { phase: DrainSession['phase']; controller?: AbortController }>());
  const pollInFlight = useRef(false);
  const lastRunTime = useRef(0);
  const launchInFlight = useRef(false);

  const jobName = jobNameFor(dbName);

  const rangePrefix = (session: DrainSession) =>
    session.dateRange ? `${session.dateRange.from} → ${session.dateRange.to} · ` : '';

  const publish = (session: DrainSession) => {
    const active = session.phase === 'running' || session.phase === 'queued';
    tray.upsert({
      id: session.runId,
      kind: 'drain',
      title: session.stationName || `OP ${session.stationOp}`,
      dbName: session.dbName,
      status: statusForDrain(session),
      pct: pctForDrain(session),
      detail: session.pauseRequested ? 'Pausing after the current batch…'
        : session.retryAttempt
        ? `Connection lost · retry ${session.retryAttempt}/2`
        : session.phase === 'queued' ? 'Waiting for a drain to finish'
        : session.phase === 'paused' && session.errorMsg ? session.errorMsg
        : session.phase === 'running' || session.phase === 'paused'
        ? `${rangePrefix(session)}${session.processed.toLocaleString()} to traceability · ${session.remaining.toLocaleString()} left`
        : session.phase === 'interrupted' ? (session.errorMsg || 'Interrupted by a backend restart. Resume after reviewing the saved state.') : session.errorMsg,
      onStop: active ? () => stop(session.runId) : undefined,
      onPause: active && !session.stopping && !session.pauseRequested ? () => { void pause(session.runId); } : undefined,
      onResume: session.phase === 'paused' ? () => retry(session.runId, true) : undefined,
      onRetry: statusForDrain(session) === 'error' && !session.cancelRequested ? () => retry(session.runId) : undefined,
      onDismiss: active ? undefined : () => dismiss(session.runId),
    });
  };

  const refreshJob = async (targetDb = dbName): Promise<SqlAgentJob | null> => {
    const jobs = await ApiService.retryConnection(() => ApiService.getAgentJobs());
    const found = jobs.find(j => j.name === jobNameFor(targetDb)) ?? null;
    setJob(found);
    return found;
  };

  const beginDrain = (
    op: number, name: string, targetDb: string, queue: boolean, dateRange?: DrainDateRange,
    previous?: DrainSession, onProgress?: (event: DrainProgressEvent) => void,
  ) => {
    lastRunTime.current = Math.max(Date.now(), lastRunTime.current + 1);
    const runId = previous?.runId ?? `${op}_${lastRunTime.current}`;
    const controller = new AbortController();
    controllers.current[runId] = controller;
    const initial: DrainSession = {
      runId, stationOp: op, stationName: name, dbName: targetDb,
      processed: previous?.processed ?? 0, errors: previous?.errors ?? 0, remaining: previous?.remaining ?? 0, initialRemaining: previous?.initialRemaining ?? null,
      phase: queue ? 'queued' : 'running', startedAt: previous?.startedAt ?? (queue ? undefined : lastRunTime.current),
      errorBreakdown: previous?.errorBreakdown ?? [], dateRange, recoveryQueue: queue,
      recoveryChunkSize: previous?.recoveryChunkSize ?? 500,
    };
    setDrains(d => ({ ...d, [runId]: initial }));
    tray.upsert({
      id: runId, kind: 'drain', title: name || `OP ${op}`, dbName: targetDb,
      status: queue ? 'queued' : 'running', pct: pctForDrain(initial),
      detail: queue ? 'Waiting for a drain to finish' : undefined,
      onStop: () => stop(runId),
    });

    ApiService.drainStation(
      op, targetDb, runId,
      (ev: DrainProgressEvent) => {
        const receivedAt = performance.now();
        onProgress?.(ev);
        setDrains(d => {
          const session = d[runId];
          if (!session) return d;
          const cur = ev.cancel_requested ? {
            ...session, stopping: true, cancelRequested: true,
            stopRequestedAt: session.stopRequestedAt ?? ev.cancel_requested_at ?? Date.now(),
          } : session;
          if (ev.queued || ev.starting) {
            const next: DrainSession = { ...cur, phase: ev.queued ? 'queued' : 'running', startedAt: ev.started_at ?? cur.startedAt, retryAttempt: undefined, recentRate: undefined };
            publish(next);
            return { ...d, [runId]: next };
          }
          if (ev.retry_attempt) {
            const next = { ...cur, retryAttempt: ev.retry_attempt, recentRate: undefined };
            publish(next);
            return { ...d, [runId]: next };
          }
          const errors = ev.errors_total ?? cur.errors;
          const next: DrainSession = {
            ...cur,
            phase: ev.initial_remaining != null ? 'running' : cur.phase,
            retryAttempt: undefined,
            recentRate: cur.stopping || ev.done ? undefined : observeDrainRate(cur.recentRate, ev, receivedAt),
            processed: ev.processed_total ?? cur.processed,
            errors,
            remaining: ev.remaining ?? cur.remaining,
            initialRemaining: cur.initialRemaining ?? ev.initial_remaining ?? ev.remaining ?? null,
            errorBreakdown: mergeDrainErrorBreakdown(errors, ev.error_breakdown, cur.errorBreakdown),
          };
          publish(next);
          return { ...d, [runId]: next };
        });
      },
      previous?.recoveryChunkSize ?? 500,
      controller.signal,
      dateRange,
      attempt => {
        setDrains(d => {
          const cur = d[runId];
          if (!cur) return d;
          const next = { ...cur, retryAttempt: attempt, recentRate: undefined };
          publish(next);
          return { ...d, [runId]: next };
        });
      },
      queue,
      !!previous,
      !!previous && (previous.connectionLost === true || previous.phase === 'error'),
      previous ? ApiService.createProcessRunId() : undefined,
    ).then(final => {
      delete controllers.current[runId];
      if (final.error) onToast?.(final.msg || 'The drain stopped with an error.', 'error', final.recoverable ? 'Connection interrupted' : 'Drain failed');
      setDrains(d => {
        const cur = d[runId];
        if (!cur) return d;
        const phase = final.paused ? 'paused' : final.recoverable ? 'interrupted' : final.error ? 'error' : final.cancelled ? 'cancelled' : final.stalled ? 'stalled' : 'done';
        const next: DrainSession = { ...cur, phase, stopping: false, pauseRequested: false, retryAttempt: undefined, errorMsg: final.msg };
        publish(next);
        return { ...d, [runId]: next };
      });
    }).catch(e => {
      delete controllers.current[runId];
      if (e instanceof DOMException && e.name === 'AbortError') return;
      const errorMsg = e instanceof Error ? e.message : 'Connection error';
      const connectionLost = ApiService.isConnectionFailure(e);
      onToast?.(errorMsg, 'error', connectionLost ? 'Connection interrupted' : previous ? 'Could not resume drain' : 'Drain failed');
      setDrains(d => {
        const cur = d[runId];
        if (!cur) return d;
        const next: DrainSession = {
          ...cur, phase: previous?.phase === 'paused' ? 'paused' : previous?.phase === 'interrupted' || connectionLost ? 'interrupted' : 'error',
          stopping: false, pauseRequested: false,
          retryAttempt: undefined, recentRate: undefined, connectionLost: connectionLost || previous?.connectionLost, errorMsg,
        };
        publish(next);
        return { ...d, [runId]: next };
      });
    });
  };

  const requestStart = (op: number, name: string, dateRange?: DrainDateRange) => {
    if (launchInFlight.current || gateStation) return;
    setChoiceStation({ op, name, dbName, dateRange });
  };

  const startRuns = async (station: { op: number; name: string; dbName: string }, runs: PlannedRun[]) => {
    const stationLabel = station.name || `OP ${station.op}`;
    let notifiedQueued = false;
    let notifiedStarted = false;
    const notifyProgress = (event: DrainProgressEvent) => {
      if (event.error || event.cancelled || event.paused || event.stalled || event.retry_attempt || event.starting) return;
      if (event.queued) {
        if (runs[0].queue && !notifiedQueued && !notifiedStarted) {
          notifiedQueued = true;
          onToast?.(`${stationLabel} is waiting to drain in ${station.dbName}.`, 'info', 'Added to queue');
        }
        return;
      }
      if (notifiedStarted) return;
      notifiedStarted = true;
      if (runs.length === 1 && event.initial_remaining === 0 && event.processed_total === 0) {
        onToast?.(`${stationLabel} has no pending records in the selected scope.`, 'info', 'Nothing to drain');
      } else {
        onToast?.(`${stationLabel} is draining in ${station.dbName}.`, 'success', 'Drain started');
      }
    };

    for (const [index, run] of runs.entries()) {
      // El backend decide por orden de llegada: la corrida que arranca debe registrarse antes que las encoladas.
      if (index > 0) await new Promise(resolve => setTimeout(resolve, RUN_START_GAP_MS));
      beginDrain(station.op, station.name, station.dbName, run.queue, run.range, undefined, notifyProgress);
    }
  };

  const confirmChoice = async (choice: DrainChoice) => {
    if (!choiceStation || gateStation || launchInFlight.current) return;
    const runs = planDrainRuns(choice);
    if (runs.length === 0) return;
    const station = choiceStation;
    launchInFlight.current = true;
    setCheckingGate(true);
    try {
      const found = await refreshJob(station.dbName);
      if (found?.enabled) {
        setGateStation({ op: station.op, name: station.name, dbName: station.dbName, queue: runs[0].queue, runs });
      } else {
        setChoiceStation(null);
        await startRuns(station, runs);
      }
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error checking job status', 'error', 'Could not start the drain');
    } finally {
      launchInFlight.current = false;
      setCheckingGate(false);
    }
  };

  const confirmDisableAndStart = async () => {
    if (!gateStation || launchInFlight.current) return;
    launchInFlight.current = true;
    setTogglingJob(true);
    try {
      const st = gateStation;
      const targetJob = jobNameFor(st.dbName);
      await ApiService.toggleAgentJob(targetJob, false);
      setJob(current => current?.name === targetJob ? { ...current, enabled: false } : current);
      setChoiceStation(null);
      setGateStation(null);
      await startRuns(st, st.runs);
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error disabling job', 'error');
    } finally {
      launchInFlight.current = false;
      setTogglingJob(false);
    }
  };

  const cancelChoice = () => {
    if (!launchInFlight.current) setChoiceStation(null);
  };

  const cancelGate = () => {
    if (!launchInFlight.current) setGateStation(null);
  };

  const stop = async (runId: string) => {
    setDrains(d => {
      const cur = d[runId];
      if (!cur) return d;
      const next = { ...cur, stopping: true, stopRequestedAt: cur.stopRequestedAt ?? Date.now() };
      return { ...d, [runId]: next };
    });
    try {
      await ApiService.cancelDrainStation(runId);
      setDrains(d => {
        const cur = d[runId];
        return cur?.stopping ? { ...d, [runId]: { ...cur, cancelRequested: true } } : d;
      });
    } catch (error) {
      setDrains(d => {
        const cur = d[runId];
        if (!cur?.stopping || cur.cancelRequested) return d;
        const next = { ...cur, stopping: false, stopRequestedAt: undefined };
        publish(next);
        return { ...d, [runId]: next };
      });
      onToast?.(error instanceof Error ? error.message : 'Could not stop drain', 'error');
    }
  };

  const pause = async (runId: string) => {
    const update = (pauseRequested: boolean) => setDrains(d => {
      const cur = d[runId];
      if (!cur || (cur.phase !== 'running' && cur.phase !== 'queued')) return d;
      const next = { ...cur, pauseRequested };
      publish(next);
      return { ...d, [runId]: next };
    });
    update(true);
    try {
      await processPauseUseCase.pauseDrain(runId);
    } catch (error) {
      update(false);
      onToast?.(error instanceof Error ? error.message : 'Could not pause drain', 'error');
    }
  };

  const forceKill = async (runId: string) => {
    try {
      const res = await ApiService.forceKillDrainStation(runId);
      if (res.ok) {
        setDrains(d => {
          const cur = d[runId];
          return cur?.stopping ? { ...d, [runId]: { ...cur, cancelRequested: true } } : d;
        });
        onToast?.(res.kill_sent === false ? 'Solicitud de detención registrada.' : 'Solicitud enviada a SQL Server. Esperando que termine el drenado.', 'info');
      }
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error forzando detención', 'error');
    }
  };

  const dismiss = async (runId: string) => {
    const session = drainsRef.current[runId];
    if (session?.phase === 'paused' || (session?.phase === 'interrupted' && !session.connectionLost)) {
      try { await ApiService.discardDrainRecovery(runId); }
      catch (e) { onToast?.(e instanceof Error ? e.message : 'Could not dismiss recovery', 'error'); return; }
    }
    controllers.current[runId]?.abort();
    delete controllers.current[runId];
    setDrains(d => {
      const next = { ...d };
      delete next[runId];
      return next;
    });
    tray.remove(runId);
  };

  // Redescubre drenados huérfanos (ej. tras un reload accidental del navegador) y
  // mantiene actualizados los que ya conocíamos pero no iniciamos nosotros — el backend
  // sigue corriéndolos en memoria aunque el frontend haya perdido su estado.
  const pollActiveDrains = async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    let active: ActiveDrain[];
    const updateUnattached = (retryAttempt?: number, errorMsg?: string) => {
      setDrains(d => {
        const next = { ...d };
        let changed = false;
        for (const session of Object.values<DrainSession>(d)) {
          if (controllers.current[session.runId] || (session.phase !== 'running' && session.phase !== 'queued')) continue;
          const updated: DrainSession = errorMsg
            ? { ...session, phase: 'interrupted', pauseRequested: false, retryAttempt: undefined, recentRate: undefined, connectionLost: true, errorMsg }
            : { ...session, retryAttempt, recentRate: undefined };
          next[session.runId] = updated;
          publish(updated);
          changed = true;
        }
        return changed ? next : d;
      });
    };
    try {
      const hasUnattached = Object.values<DrainSession>(drainsRef.current).some(
        session => !controllers.current[session.runId] && (session.phase === 'running' || session.phase === 'queued'),
      );
      active = hasUnattached
        ? await ApiService.retryConnection(() => ApiService.getActiveDrains(), undefined, updateUnattached)
        : await ApiService.getActiveDrains();
    } catch (error) {
      if (ApiService.isConnectionFailure(error)) {
        updateUnattached(undefined, error instanceof Error ? error.message : 'Connection interrupted');
      }
      return;
    } finally {
      pollInFlight.current = false;
    }
    const activeIds = new Set(active.map(a => a.run_id));
    const receivedAt = performance.now();

    setDrains(d => {
      const next = { ...d };
      let changed = false;

      for (const a of active) {
        if (controllers.current[a.run_id]) continue; // su propio stream ya lo actualiza
        const cur = next[a.run_id];
        const phase = a.paused ? 'paused' : a.interrupted ? 'interrupted' : a.queued ? 'queued' : 'running';
        const stopping = (phase === 'running' || phase === 'queued') && Boolean(a.cancel_requested || cur?.stopping);
        // Recovery polling still returns the saved checkpoint while a paused station's buffer can change.
        const keepPausedStats = phase === 'paused' && cur?.phase === 'paused' && cur.processed === a.processed_total;
        const session: DrainSession = {
          runId: a.run_id,
          stationOp: a.station_op,
          stationName: cur?.stationName || `OP ${a.station_op}`,
          dbName: cur?.dbName || a.db_name,
          processed: a.processed_total,
          errors: keepPausedStats ? cur.errors : a.errors_total,
          remaining: keepPausedStats ? cur.remaining : a.remaining,
          initialRemaining: cur?.initialRemaining ?? a.initial_remaining ?? (a.queued || a.starting || a.paused ? null : a.remaining),
          phase,
          stopping,
          stopRequestedAt: stopping ? cur?.stopRequestedAt ?? a.cancel_requested_at ?? Date.now() : undefined,
          pauseRequested: a.pause_requested,
          errorMsg: a.msg ?? cur?.errorMsg,
          retryAttempt: a.interrupted ? undefined : a.retry_attempt ?? undefined,
          recentRate: phase === 'running' && !stopping && !a.retry_attempt && !a.starting
            ? observeDrainRate(cur?.recentRate, a, receivedAt)
            : undefined,
          startedAt: a.started_at ?? cur?.startedAt,
          errorBreakdown: keepPausedStats ? cur.errorBreakdown : mergeDrainErrorBreakdown(a.errors_total, a.error_breakdown, cur?.errorBreakdown),
          liveStatsStatus: cur?.phase === phase ? cur.liveStatsStatus : undefined,
          dateRange: cur?.dateRange ?? (a.date_from && a.date_to ? { from: a.date_from, to: a.date_to } : undefined),
          recoveryQueue: a.queue ?? cur?.recoveryQueue ?? a.queued,
          recoveryChunkSize: a.chunk_size ?? cur?.recoveryChunkSize,
          cancelRequested: a.cancel_requested ?? cur?.cancelRequested,
        };
        next[a.run_id] = session;
        publish(session);
        changed = true;
      }

      for (const id of Object.keys(next)) {
        if (controllers.current[id]) continue;
        if ((next[id].phase !== 'running' && next[id].phase !== 'queued') || activeIds.has(id)) continue;
        const session = next[id];
        if (session.stopping && !session.cancelRequested) continue;
        const finished: DrainSession = session.cancelRequested ? {
          ...session, phase: 'cancelled', stopping: false, pauseRequested: false,
        } : {
          ...session, phase: 'interrupted', connectionLost: true, pauseRequested: false, recentRate: undefined,
          errorMsg: 'The connection closed before the final result. Reconnect to retrieve it.',
        };
        next[id] = finished;
        publish(finished);
        changed = true;
      }

      return changed ? next : d;
    });
  };

  useEffect(() => {
    pollActiveDrains();
    const id = setInterval(pollActiveDrains, POLL_MS);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresco liviano de "With Error" / "Remaining" independiente del ciclo del SP (que
  // puede tardar un lote entero en volver a consultar): si mientras tanto se resetearon
  // errores desde el Fix Wizard (Fix now), se reflejan acá sin esperar al próximo batch.
  const drainsRef = useRef<Record<string, DrainSession>>({});
  useLayoutEffect(() => { drainsRef.current = drains; }, [drains]);

  const refreshLiveStats = async (runId?: string) => {
    const sessions = Object.values<DrainSession>(drainsRef.current).filter(s =>
      runId ? s.runId === runId && s.phase !== 'queued' : s.phase === 'running',
    );
    for (const s of sessions) {
      const controller = controllers.current[s.runId];
      const pending = liveStatsRequests.current.get(s.runId);
      if (pending?.phase === s.phase && pending.controller === controller) continue;
      const request = { phase: s.phase, controller };
      liveStatsRequests.current.set(s.runId, request);
      const matchesRun = (current?: DrainSession) => current?.phase === s.phase && controllers.current[s.runId] === controller;
      const updateStats = (stats?: Awaited<ReturnType<typeof ApiService.getStationLiveStats>>) => {
        if (liveStatsRequests.current.get(s.runId) !== request) return;
        setDrains(d => {
          const cur = d[s.runId];
          if (!cur || !matchesRun(cur)) return d;
          const next: DrainSession = stats ? {
            ...cur, errors: stats.errors_total, remaining: stats.remaining,
            errorBreakdown: mergeDrainErrorBreakdown(stats.errors_total, stats.error_breakdown), liveStatsStatus: 'ready',
          } : { ...cur, liveStatsStatus: 'unavailable' };
          publish(next);
          return { ...d, [s.runId]: next };
        });
      };
      setDrains(d => {
        const cur = d[s.runId];
        if (!cur || !matchesRun(cur) || cur.liveStatsStatus === 'loading') return d;
        return { ...d, [s.runId]: { ...cur, liveStatsStatus: 'loading' } };
      });
      try {
        updateStats(await ApiService.getStationLiveStats(s.stationOp, s.dbName, s.dateRange));
      } catch {
        updateStats();
      } finally {
        if (liveStatsRequests.current.get(s.runId) === request) liveStatsRequests.current.delete(s.runId);
      }
    }
  };

  useEffect(() => {
    const id = setInterval(refreshLiveStats, LIVE_STATS_POLL_MS);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reenableJob = async (targetDb = dbName) => {
    const targetJob = jobNameFor(targetDb);
    setTogglingJob(true);
    try {
      await ApiService.toggleAgentJob(targetJob, true);
      onToast?.(`Job "${targetJob}" re-enabled`, 'success');
      setJob(current => current?.name === targetJob ? { ...current, enabled: true } : current);
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error re-enabling job', 'error');
    } finally {
      setTogglingJob(false);
    }
  };

  const retry = (runId: string, pausedOnly = false) => {
    const session = drainsRef.current[runId];
    if (!session || session.cancelRequested || controllers.current[runId]) return false;
    if (session.phase !== 'paused' && (pausedOnly || statusForDrain(session) !== 'error')) return false;
    beginDrain(session.stationOp, session.stationName, session.dbName, !!session.recoveryQueue, session.dateRange, session);
    return true;
  };

  return {
    drains: Object.values<DrainSession>(drains),
    job,
    jobName,
    checkingGate,
    togglingJob,
    gateStation,
    choiceStation,
    requestStart,
    confirmChoice,
    cancelChoice,
    confirmDisableAndStart,
    cancelGate,
    stop,
    forceKill,
    dismiss,
    reenableJob,
    refreshJob,
    refreshLiveStats,
    resumePaused: (runId: string) => retry(runId, true),
  };
}

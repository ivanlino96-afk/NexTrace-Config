import { useEffect, useRef, useState } from 'react';
import { ApiService } from '../../data/datasources/api';
import type { ActiveDrain, DrainDateRange, DrainProgressEvent, ErrorBreakdownEntry, SqlAgentJob } from '../../domain/entities';
import type { TaskTray } from './useTaskTray';

const POLL_MS = 3000;
const LIVE_STATS_POLL_MS = 5000;

export interface DrainSession {
  runId: string;
  stationOp: number;
  stationName: string;
  dbName: string; // base contra la que corre ESTE drain — fija al arrancar, no la activa actual
  processed: number;
  errors: number;
  remaining: number;
  initialRemaining: number | null;
  phase: 'running' | 'done' | 'error' | 'cancelled' | 'stalled';
  errorMsg?: string;
  stopping?: boolean;
  stopRequestedAt?: number;
  errorBreakdown: ErrorBreakdownEntry[];
  dateRange?: DrainDateRange;
}

export function jobNameFor(dbName: string): string {
  return `${dbName.replace(/_/g, ' ')} - Parse Results`;
}

function pctForDrain(session: DrainSession): number {
  if (session.phase !== 'running') return 100;
  if (!session.initialRemaining) return 0;
  return Math.min(100, Math.round(((session.initialRemaining - session.remaining) / session.initialRemaining) * 100));
}

function statusForDrain(session: DrainSession): 'running' | 'done' | 'error' | 'cancelled' {
  if (session.phase === 'running') return 'running';
  if (session.phase === 'error') return 'error';
  if (session.phase === 'cancelled' || session.phase === 'stalled') return 'cancelled';
  return 'done';
}

// Gestiona los drenados por estación (uno o varios en paralelo) y los publica en la
// bandeja compartida `tray` (misma bandeja que usa el Fix Error Wizard) para que
// aparezcan como indicadores junto al FAB al minimizarlos.
export function useDrainManager(
  dbName: string,
  tray: TaskTray,
  onToast?: (msg: string, type: 'success' | 'error' | 'info') => void
) {
  const [drains, setDrains] = useState<Record<string, DrainSession>>({});
  const [job, setJob] = useState<SqlAgentJob | null>(null);
  const [gateStation, setGateStation] = useState<{ op: number; name: string; dateRange?: DrainDateRange } | null>(null);
  const [checkingGate, setCheckingGate] = useState(false);
  const [togglingJob, setTogglingJob] = useState(false);
  const controllers = useRef<Record<string, AbortController>>({});

  const jobName = jobNameFor(dbName);

  const rangePrefix = (session: DrainSession) =>
    session.dateRange ? `${session.dateRange.from} → ${session.dateRange.to} · ` : '';

  const publish = (session: DrainSession) => {
    tray.upsert({
      id: session.runId,
      kind: 'drain',
      title: session.stationName || `OP ${session.stationOp}`,
      status: statusForDrain(session),
      pct: pctForDrain(session),
      detail: session.phase === 'running'
        ? `${rangePrefix(session)}${session.processed.toLocaleString()} to traceability · ${session.remaining.toLocaleString()} left`
        : session.errorMsg,
      onStop: session.phase === 'running' ? () => stop(session.runId) : undefined,
      onDismiss: session.phase !== 'running' ? () => dismiss(session.runId) : undefined,
    });
  };

  const refreshJob = async (): Promise<SqlAgentJob | null> => {
    try {
      const jobs = await ApiService.getAgentJobs();
      const found = jobs.find(j => j.name === jobName) ?? null;
      setJob(found);
      return found;
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error checking job status', 'error');
      return null;
    }
  };

  const beginDrain = (op: number, name: string, dateRange?: DrainDateRange) => {
    const runId = `${op}_${Date.now()}`;
    const controller = new AbortController();
    controllers.current[runId] = controller;
    const initial: DrainSession = {
      runId, stationOp: op, stationName: name, dbName,
      processed: 0, errors: 0, remaining: 0, initialRemaining: null,
      phase: 'running', errorBreakdown: [], dateRange,
    };
    setDrains(d => ({ ...d, [runId]: initial }));
    tray.start({
      id: runId, kind: 'drain', title: name || `OP ${op}`,
      status: 'running', pct: 0, onStop: () => stop(runId),
    });

    ApiService.drainStation(
      op, dbName, runId,
      (ev: DrainProgressEvent) => {
        setDrains(d => {
          const cur = d[runId];
          if (!cur) return d;
          const next: DrainSession = {
            ...cur,
            processed: ev.processed_total,
            errors: ev.errors_total,
            remaining: ev.remaining,
            initialRemaining: cur.initialRemaining ?? ev.remaining,
            errorBreakdown: ev.error_breakdown ?? cur.errorBreakdown,
          };
          publish(next);
          return { ...d, [runId]: next };
        });
      },
      500,
      controller.signal,
      dateRange
    ).then(final => {
      setDrains(d => {
        const cur = d[runId];
        if (!cur) return d;
        const phase = final.error ? 'error' : final.cancelled ? 'cancelled' : final.stalled ? 'stalled' : 'done';
        const next: DrainSession = { ...cur, phase, errorMsg: final.msg };
        publish(next);
        return { ...d, [runId]: next };
      });
    }).catch(e => {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setDrains(d => {
        const cur = d[runId];
        if (!cur) return d;
        const next: DrainSession = { ...cur, phase: 'error', errorMsg: e instanceof Error ? e.message : 'Connection error' };
        publish(next);
        return { ...d, [runId]: next };
      });
    });
  };

  const requestStart = async (op: number, name: string, dateRange?: DrainDateRange) => {
    setCheckingGate(true);
    const found = await refreshJob();
    setCheckingGate(false);
    if (found?.enabled) {
      setGateStation({ op, name, dateRange });
    } else {
      beginDrain(op, name, dateRange);
    }
  };

  const confirmDisableAndStart = async () => {
    if (!gateStation) return;
    setTogglingJob(true);
    try {
      await ApiService.toggleAgentJob(jobName, false);
      onToast?.(`Job "${jobName}" disabled`, 'success');
      await refreshJob();
      const st = gateStation;
      setGateStation(null);
      beginDrain(st.op, st.name, st.dateRange);
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error disabling job', 'error');
    } finally {
      setTogglingJob(false);
    }
  };

  const cancelGate = () => setGateStation(null);

  const stop = async (runId: string) => {
    setDrains(d => {
      const cur = d[runId];
      if (!cur) return d;
      const next = { ...cur, stopping: true, stopRequestedAt: cur.stopRequestedAt ?? Date.now() };
      return { ...d, [runId]: next };
    });
    try {
      await ApiService.cancelDrainStation(runId);
    } catch {
      // el backend igual revisa la bandera en la próxima iteración
    }
  };

  // Cancel normal solo revisa la bandera ENTRE lotes — si el EXEC del lote actual está
  // colgado (ej. dynamic EXEC lento), nunca la ve. Force kill hace KILL <spid> en SQL Server
  // (ver DrainProgressModal: aparece recién a los 30s de "Stopping…"), garantizando la
  // terminación — por eso cerramos la ventana y avisamos éxito aquí mismo en vez de esperar
  // a que el stream SSE lo detecte solo (podría tardar o nunca cerrarse si quedó colgado).
  const forceKill = async (runId: string) => {
    try {
      const res = await ApiService.forceKillDrainStation(runId);
      if (res.ok) {
        onToast?.('Proceso detenido con éxito.', 'success');
        dismiss(runId);
      }
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error forzando detención', 'error');
    }
  };

  const dismiss = (runId: string) => {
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
    let active: ActiveDrain[];
    try {
      active = await ApiService.getActiveDrains();
    } catch {
      return;
    }
    const activeIds = new Set(active.map(a => a.run_id));

    setDrains(d => {
      const next = { ...d };
      let changed = false;

      for (const a of active) {
        if (controllers.current[a.run_id]) continue; // su propio stream ya lo actualiza
        const cur = next[a.run_id];
        const session: DrainSession = {
          runId: a.run_id,
          stationOp: a.station_op,
          stationName: cur?.stationName || `OP ${a.station_op}`,
          dbName: cur?.dbName || a.db_name,
          processed: a.processed_total,
          errors: a.errors_total,
          remaining: a.remaining,
          initialRemaining: cur?.initialRemaining ?? a.remaining,
          phase: 'running',
          errorBreakdown: a.error_breakdown ?? cur?.errorBreakdown ?? [],
          dateRange: cur?.dateRange ?? (a.date_from && a.date_to ? { from: a.date_from, to: a.date_to } : undefined),
        };
        next[a.run_id] = session;
        publish(session);
        changed = true;
      }

      for (const id of Object.keys(next)) {
        if (controllers.current[id]) continue;
        if (next[id].phase !== 'running' || activeIds.has(id)) continue;
        const finished: DrainSession = { ...next[id], phase: 'done' };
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
  useEffect(() => { drainsRef.current = drains; }, [drains]);

  const refreshLiveStats = async () => {
    const running = Object.values<DrainSession>(drainsRef.current).filter(s => s.phase === 'running');
    for (const s of running) {
      try {
        const stats = await ApiService.getStationLiveStats(s.stationOp, s.dbName, s.dateRange);
        setDrains(d => {
          const cur = d[s.runId];
          if (!cur || cur.phase !== 'running') return d;
          const next: DrainSession = {
            ...cur, errors: stats.errors_total, remaining: stats.remaining, errorBreakdown: stats.error_breakdown,
          };
          publish(next);
          return { ...d, [s.runId]: next };
        });
      } catch {
        // mejor esfuerzo — el próximo lote del drain lo termina reflejando igual
      }
    }
  };

  useEffect(() => {
    const id = setInterval(refreshLiveStats, LIVE_STATS_POLL_MS);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reenableJob = async () => {
    setTogglingJob(true);
    try {
      await ApiService.toggleAgentJob(jobName, true);
      onToast?.(`Job "${jobName}" re-enabled`, 'success');
      await refreshJob();
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : 'Error re-enabling job', 'error');
    } finally {
      setTogglingJob(false);
    }
  };

  return {
    drains: Object.values<DrainSession>(drains),
    job,
    jobName,
    checkingGate,
    togglingJob,
    gateStation,
    requestStart,
    confirmDisableAndStart,
    cancelGate,
    stop,
    forceKill,
    dismiss,
    reenableJob,
    refreshJob,
    refreshLiveStats,
  };
}

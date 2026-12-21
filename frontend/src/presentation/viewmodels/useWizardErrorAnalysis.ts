import { useCallback, useEffect, useRef, useState } from 'react';
import { wizardErrorAnalysisUseCase } from '../../di';
import type { ErrorVariantDetail, WizardAnalysisStatus } from '../../domain/entities';
import { bindRemotePause } from './processPause';
import type { TaskTray } from './useTaskTray';

function runKey(dbName: string, stationOp: number, errorCode: number) {
  return `nextrace:wizard-analysis:${dbName.toLowerCase()}:${stationOp}:${errorCode}`;
}

function describeStatus(status: WizardAnalysisStatus): string {
  if (status.state === 'queued') return 'Analysis queued…';
  if (status.state === 'done') return 'Analysis complete';
  if (status.state === 'error') return status.error ?? 'Analysis failed';
  if (status.error_code === null) return 'Finding active error codes…';
  const { phase, processed = 0, total = 0 } = status.progress;
  const prefix = `Error ${status.error_code} · `;
  if (phase === 'merge') return prefix + 'Merging worker results…';
  if (phase === 'mapping') return prefix + 'Checking station mappings…';
  if (phase === 'finalize') return prefix + `Finalizing ${processed.toLocaleString()} / ${total.toLocaleString()} groups…`;
  if (phase === 'fetch') return prefix + `Classifying ${processed.toLocaleString()} / ${total.toLocaleString()} records…`;
  return prefix + 'Counting records…';
}

function progressPercent(status: WizardAnalysisStatus): number {
  if (status.state === 'done') return 100;
  if (!status.total_codes) return 0;
  const { phase, progress = 0 } = status.progress;
  const perCode = phase === 'finalize' ? 0.94 + progress / 2000
    : phase === 'mapping' ? 0.92
    : phase === 'merge' ? 0.9
    : progress * 0.009;
  return Math.min(99, Math.round((status.completed_codes + perCode) / status.total_codes * 100));
}

export function useWizardErrorAnalysis(dbName: string, taskId: string, taskTray: TaskTray) {
  const [status, setStatus] = useState<WizardAnalysisStatus | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<number, ErrorVariantDetail[]>>({});
  const observer = useRef<AbortController | null>(null);
  const lastRun = useRef<{ key: string; id: string; stationOp: number; errorCode: number } | null>(null);
  const tray = useRef(taskTray);
  tray.current = taskTray;

  const detach = useCallback(() => {
    observer.current?.abort();
    observer.current = null;
    tray.current.remove(taskId);
  }, [taskId]);

  const start = (stationOp: number, errorCode: number, showProgress = true) => {
    const key = runKey(dbName, stationOp, errorCode);
    if (observer.current && lastRun.current?.key === key && !connectionError
      && (status?.state === 'running' || status?.state === 'queued')) {
      if (showProgress) tray.current.expand(taskId);
      return;
    }
    detach();
    const controller = new AbortController();
    observer.current = controller;
    let runId = lastRun.current?.key === key ? lastRun.current.id : null;
    try { runId ??= sessionStorage.getItem(key); } catch { /* storage can be disabled */ }
    runId ??= crypto.getRandomValues(new Uint32Array(4)).join('-');
    lastRun.current = { key, id: runId, stationOp, errorCode };
    try { sessionStorage.setItem(key, runId); } catch { /* the in-memory ID still permits retry */ }
    const pause = bindRemotePause(controller.signal, runId);
    setConnectionError(null);
    const queued: WizardAnalysisStatus = {
      state: 'queued', error_code: errorCode, completed_codes: 0, total_codes: 1, progress: {}, error: null,
    };
    const publish = (next: WizardAnalysisStatus) => {
      setStatus(next);
      const isActive = next.state === 'queued' || next.state === 'running';
      tray.current.upsert({
        id: taskId,
        title: `OP ${stationOp} · Error ${errorCode}`,
        kind: 'classify',
        dbName,
        status: next.state,
        pct: progressPercent(next),
        detail: describeStatus(next),
        onRetry: next.state === 'error' ? () => start(stationOp, errorCode) : undefined,
        onDismiss: next.state === 'done' ? () => tray.current.remove(taskId) : undefined,
        setPaused: isActive ? pause.setPaused : undefined,
      });
    };
    publish(queued);
    if (showProgress) tray.current.expand(taskId);
    void wizardErrorAnalysisUseCase.watch(stationOp, errorCode, dbName, runId, next => {
      if (controller.signal.aborted) return;
      publish(next);
      if (next.state === 'done' && next.results) setResults(previous => ({ ...previous, ...next.results }));
      if (next.state !== 'done' && next.state !== 'error') return;
      lastRun.current = null;
      try {
        if (sessionStorage.getItem(key) === runId) sessionStorage.removeItem(key);
      } catch { /* results remain available in the wizard */ }
    }, controller.signal).catch(error => {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : 'Analysis connection lost';
      setConnectionError(message);
      tray.current.upsert({
        id: taskId, title: `OP ${stationOp} · Error ${errorCode}`, kind: 'classify', dbName, status: 'error',
        pct: 0, detail: message, onRetry: () => start(stationOp, errorCode),
      });
    }).finally(pause.release);
  };

  const observationRef = useRef({ start, status, connectionError, dbName });
  observationRef.current = { start, status, connectionError, dbName };
  const previousDb = useRef(dbName);
  useEffect(() => {
    const scopeChanged = previousDb.current !== dbName;
    previousDb.current = dbName;
    if (scopeChanged) {
      setStatus(null);
      setConnectionError(null);
      setResults({});
    } else {
      const run = lastRun.current;
      const current = observationRef.current;
      if (run && !current.connectionError && current.status?.state !== 'error') {
        if (run.key === runKey(current.dbName, run.stationOp, run.errorCode)) {
          current.start(run.stationOp, run.errorCode, false);
        }
      }
    }
    return detach;
  }, [dbName, detach]);

  const reset = () => {
    detach();
    setStatus(null);
    setConnectionError(null);
    setResults({});
  };

  const invalidate = (stationOp: number) => {
    const prefix = runKey(dbName, stationOp, 0).slice(0, -1);
    if (lastRun.current?.key.startsWith(prefix)) lastRun.current = null;
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith(prefix)) sessionStorage.removeItem(key);
      }
    } catch { /* the in-memory ID was cleared */ }
    reset();
  };

  return {
    getSummary: (stationOp: number, signal: AbortSignal) => wizardErrorAnalysisUseCase.getSummary(stationOp, dbName, signal),
    start,
    reset,
    invalidate,
    status,
    connectionError,
    results,
    progress: status ? progressPercent(status) : 0,
  };
}

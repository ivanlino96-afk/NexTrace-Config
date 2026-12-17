import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, ChartNoAxesCombined, CheckCircle2, CircleAlert, Clock3, ExternalLink, Loader2, Pause, Play, RefreshCw, Skull, StopCircle, Wrench, X } from 'lucide-react';

import { ERROR_CATALOG_MAP } from '../../domain/traceErrorCatalog';
import type { DrainSession } from '../viewmodels/useDrainManager';
import { useProcessMonitor } from '../viewmodels/useProcessMonitor';
import type { TaskSummary } from '../viewmodels/useTaskTray';
import ProcessMonitorOverview from './ProcessMonitorOverview';

interface ProcessMonitorProps {
  tasks: TaskSummary[];
  drains: DrainSession[];
  onExpand: (id: string) => void;
  activeDb: string;
  siteKey: string;
  siteName?: string;
  togglingJob: boolean;
  onForceKill: (runId: string) => void;
  onReenableJob: (dbName: string) => void;
  onFixError: (stationOp: number, errorCode: number) => void;
  onRefreshLiveStats: (runId: string) => void;
}

const TASK_STATUS_LABELS = {
  queued: 'Queued', running: 'Running', done: 'Completed', error: 'Error', cancelled: 'Stopped',
  pausing: 'Pausing…', paused: 'Paused', resuming: 'Resuming…',
};

function getProcessStatus(task: TaskSummary, drain?: DrainSession): string {
  if (drain?.stopping) return 'Stopping';
  if (task.status === 'pausing' || task.status === 'paused' || task.status === 'resuming') return TASK_STATUS_LABELS[task.status];
  if (drain?.retryAttempt) return 'Reconnecting';
  if (drain?.phase === 'error') return 'Failed';
  if (drain?.phase === 'stalled') return 'Stalled';
  if (drain?.phase === 'interrupted') return 'Interrupted';
  return TASK_STATUS_LABELS[task.status];
}

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes) return `${minutes}m ${String(remainder).padStart(2, '0')}s`;
  return `${remainder}s`;
}

export default function ProcessMonitor({
  tasks, drains, onExpand, activeDb, siteKey, siteName, togglingJob, onForceKill, onReenableJob, onFixError, onRefreshLiveStats,
}: ProcessMonitorProps) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const dialogRef = useRef<HTMLElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(true);
  const runningCount = tasks.filter(task => task.status === 'running').length;
  const monitor = useProcessMonitor(siteKey, open, drains);
  const selectedTask = tasks.find(task => task.id === selectedId);
  const selectedDrain = drains.find(drain => drain.runId === selectedTask?.id);
  const selectedRunId = selectedDrain?.runId;
  const selectedPhase = selectedDrain?.phase;
  const refreshStats = useRef(onRefreshLiveStats);
  refreshStats.current = onRefreshLiveStats;

  useEffect(() => {
    if (open && selectedRunId && selectedPhase !== 'queued') refreshStats.current(selectedRunId);
  }, [open, selectedRunId, selectedPhase]);

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLButtonElement>('button')?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key !== 'Tab' || !dialog) return;
      const controls = dialog.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), [tabindex="0"]');
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKeyDown);
      if (restoreFocusRef.current) openButtonRef.current?.focus();
    };
  }, [open]);

  return createPortal(
    <>
      <button
        ref={openButtonRef}
        type="button"
        onClick={() => { restoreFocusRef.current = true; setSelectedId(null); setOpen(true); }}
        aria-label={`Open process monitor, ${runningCount} NexTrace tasks running`}
        className="fixed bottom-7 right-24 z-[8501] inline-flex items-center gap-2 rounded-full bg-[#0B192C] px-4 py-3 text-xs font-bold text-white shadow-xl transition-colors hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
      >
        <Activity className="h-4 w-4" />
        Processes
        {runningCount > 0 && <span className="rounded-full bg-white/15 px-2 py-0.5 tabular-nums">{runningCount}</span>}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9500] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-6"
            onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}
          >
            <motion.section
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="process-monitor-title"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              className="flex h-[90vh] max-h-[calc(100dvh-1.5rem)] w-[95vw] max-w-none flex-col"
            >
              <header className="flex items-center justify-between gap-4 px-1 pb-4 sm:px-2">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-sky-300">
                    <Activity className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 id="process-monitor-title" className="text-lg font-bold tracking-tight text-white">Process monitor</h2>
                    <p className="mt-0.5 text-xs text-slate-300">
                      {runningCount} NexTrace tasks running
                      {monitor.mode === 'sqlserver' && monitor.agentStatus === 'ready' && ` · ${monitor.jobs.length} ${monitor.recordPullJobsOnly ? 'Record Pull' : 'SQL Agent'} jobs running`}
                    </p>
                  </div>
                </div>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close process monitor" className="rounded-full border border-white/10 bg-white/10 p-2.5 text-white hover:bg-white/20">
                  <X className="h-5 w-5" />
                </button>
              </header>

              <div className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900 ${selectedTask ? 'md:flex-row' : ''}`}>
                {tasks.length > 0 && <aside aria-label="Select a process" className={`shrink-0 border-b border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950/60 ${selectedTask ? 'md:w-64 md:overflow-y-auto md:border-b-0 md:border-r md:p-4' : 'flex min-w-0 items-center gap-2'}`}>
                  <button
                    type="button"
                    aria-pressed={!selectedTask}
                    onClick={() => setSelectedId(null)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${!selectedTask ? 'bg-white text-sky-700 shadow-sm dark:bg-slate-800 dark:text-sky-300' : 'mb-1 w-full text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'}`}
                  >
                    <ChartNoAxesCombined className="h-4 w-4" /> Overview
                  </button>
                  {selectedTask && <p className="mb-2 mt-2 px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">NexTrace tasks <span className="ml-1 text-slate-400">{tasks.length}</span></p>}
                  <div className={`flex min-w-0 gap-2 overflow-x-auto ${selectedTask ? 'md:flex-col md:overflow-visible' : ''}`}>
                    {tasks.map(task => {
                      const drain = drains.find(item => item.runId === task.id);
                      const selected = task.id === selectedTask?.id;
                      const label = getProcessStatus(task, drain);
                      return (
                        <button key={task.id} type="button" aria-pressed={selected} onClick={() => setSelectedId(task.id)}
                          className={`min-w-44 rounded-xl px-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${selectedTask ? 'py-3 md:min-w-0' : 'max-w-56 shrink-0 py-1.5'} ${selected ? 'bg-white text-sky-700 shadow-sm ring-1 ring-sky-100 dark:bg-slate-800 dark:text-sky-300 dark:ring-slate-700' : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800/70'}`}>
                          <span className="flex items-center justify-between gap-3"><span className="truncate text-xs font-bold">{task.title}</span><span className="shrink-0 text-xs font-bold tabular-nums">{task.status === 'queued' ? '—' : `${Math.round(Math.max(0, Math.min(100, task.pct)))}%`}</span></span>
                          <span className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400"><span className={`h-1.5 w-1.5 rounded-full ${task.status === 'running' ? 'bg-emerald-500' : task.status === 'error' ? 'bg-rose-500' : 'bg-slate-400'}`} />{label}{drain ? ` · OP ${drain.stationOp}` : ''}</span>
                          {drain && <span className="mt-1 block truncate text-[11px] text-slate-400 dark:text-slate-500">{drain.dbName}</span>}
                        </button>
                      );
                    })}
                  </div>
                </aside>}
                <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                {!selectedTask && <ProcessMonitorOverview monitor={monitor} now={now} siteName={siteName} />}
                {selectedTask && [selectedTask].map(task => {
                  const drain = selectedDrain;
                  const start = drain ? drain.startedAt ?? Number(drain.runId.slice(drain.runId.indexOf('_') + 1)) : NaN;
                  const elapsed = Number.isFinite(start) && start > 0 ? Math.max(0, now - start) : null;
                  const showingRate = !drain?.retryAttempt && !drain?.stopping;
                  const rate = showingRate ? drain?.recentRate?.recordsPerMinute ?? null : null;
                  const eta = drain && rate !== null && rate > 0 ? drain.remaining / rate * 60000 : null;
                  const status = getProcessStatus(task, drain);
                  const failed = task.status === 'error';
                  const kind = task.kind === 'drain' ? 'Drain Station — _TA_PARSE_RESULTS_NHC' : task.kind === 'classify' ? 'Fix Error Wizard' : task.kind === 'structure-timeline' ? 'Data Structure Timeline' : task.kind;
                  const progress = Math.max(0, Math.min(100, task.pct));
                  const indeterminate = task.kind === 'structure-timeline' && task.status === 'running';
                  const forceKillReady = drain?.stopping && drain.stopRequestedAt !== undefined && now - drain.stopRequestedAt >= 30000;
                  return (
                    <article key={task.id} className="flex min-h-full flex-col gap-5 bg-white p-5 dark:bg-slate-900 sm:p-8 lg:p-10">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{kind}</p>
                          <h3 className="mt-1 break-words text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{task.title}</h3>
                          {drain && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{drain.dbName} · OP {drain.stationOp}</p>}
                        </div>
                        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${failed ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                          {task.status === 'queued' ? <Clock3 className="h-3.5 w-3.5 text-slate-500" /> : task.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" /> : task.status === 'done' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : task.status === 'error' ? <CircleAlert className="h-3.5 w-3.5 text-rose-600" /> : <StopCircle className="h-3.5 w-3.5 text-amber-600" />}
                          {status}
                        </span>
                      </div>
                      <div>
                        <div className="mb-1.5 flex justify-between gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <span>{failed ? 'Progress at failure' : task.status === 'queued' ? 'Waiting' : indeterminate ? 'Scanning' : 'Progress'}</span>
                          {!indeterminate && task.status !== 'queued' && <span className="tabular-nums">{Math.round(progress)}%</span>}
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className={`h-full rounded-full transition-[width] ${failed ? 'bg-slate-400 dark:bg-slate-500' : 'bg-sky-600'} ${indeterminate ? 'animate-pulse' : ''}`} style={{ width: `${indeterminate ? 100 : progress}%` }} />
                        </div>
                        {task.detail && <p className="mt-2 break-words text-xs leading-relaxed text-slate-600 dark:text-slate-300">{task.detail}</p>}
                        {task.pauseStatus === 'paused' && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">The current batch or query may finish before the pause takes effect.</p>}
                        {task.pauseError && <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400">{task.pauseError}</p>}
                        {drain?.phase === 'stalled' && !task.detail && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Drain stopped after several attempts without progress.</p>}
                        {drain?.phase === 'cancelled' && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Drain stopped by user.</p>}
                        {failed && task.onRetry && (
                          <button type="button" onClick={task.onRetry} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500">
                            <RefreshCw className="h-3.5 w-3.5" /> Retry
                          </button>
                        )}
                      </div>
                      {drain && drain.phase !== 'queued' && (
                        <>
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Station status</p>
                            <button type="button" onClick={() => onRefreshLiveStats(drain.runId)} aria-label={`Refresh ${task.title}`} title="Refresh station status" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-sky-600 dark:hover:bg-slate-800">
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div className="min-w-0 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/40">
                              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">To Traceability</p>
                              <p className="mt-1 text-xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300 sm:text-2xl">{drain.processed.toLocaleString()}</p>
                            </div>
                            <div className="min-w-0 rounded-xl border border-rose-100 bg-rose-50 px-3 py-3 dark:border-rose-900/60 dark:bg-rose-950/40">
                              <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">With Error</p>
                              <p className="mt-1 text-xl font-bold tabular-nums text-rose-800 dark:text-rose-300 sm:text-2xl">{drain.errors.toLocaleString()}</p>
                            </div>
                            <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 dark:border-slate-700 dark:bg-slate-800/60">
                              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Remaining</p>
                              <p className="mt-1 text-xl font-bold tabular-nums text-slate-800 dark:text-slate-100 sm:text-2xl">{drain.remaining.toLocaleString()}</p>
                            </div>
                          </div>
                          {drain.phase === 'running' && elapsed !== null && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {formatDuration(elapsed)} elapsed
                              {rate !== null && ` · ${drain.recentRate?.observation ? '≈' : ''}${Math.round(rate).toLocaleString()} records/min (recent batches)`}
                              {rate === null && showingRate && ' · Measuring recent rate…'}
                              {eta !== null && ` · ETA ${formatDuration(eta)}`}
                            </p>
                          )}
                          {drain.dateRange && <p className="text-xs text-slate-500 dark:text-slate-400">{drain.dateRange.from} → {drain.dateRange.to}</p>}
                          <div aria-label="Error breakdown">
                            <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">Error breakdown</p>
                            {drain.errors > 0 && drain.errorBreakdown.length > 0 ? (
                              <>
                                <div className="overflow-hidden rounded-xl border border-slate-100 dark:border-slate-800">
                                  {drain.errorBreakdown.map(error => (
                                    <div key={error.code} className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2 last:border-b-0 dark:border-slate-800">
                                      <span className="rounded-full bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{error.code}</span>
                                      <span className="min-w-0 flex-1 text-xs text-slate-600 dark:text-slate-300">{ERROR_CATALOG_MAP.get(error.code)?.condition ?? 'Unknown error'}</span>
                                      <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">{error.count.toLocaleString()}</span>
                                      <button
                                        type="button"
                                        disabled={drain.dbName !== activeDb}
                                        title={drain.dbName !== activeDb ? `Select ${drain.dbName} before opening the wizard` : 'Open Fix Error Wizard'}
                                        onClick={() => {
                                          restoreFocusRef.current = false;
                                          setOpen(false);
                                          onFixError(drain.stationOp, error.code);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-900/20 dark:text-sky-300"
                                      >
                                        <Wrench className="h-3.5 w-3.5" /> Fix now
                                      </button>
                                    </div>
                                  ))}
                                </div>
                                {drain.dbName !== activeDb && (
                                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Select {drain.dbName} to open Fix Error Wizard.</p>
                                )}
                              </>
                            ) : (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {drain.errors === 0 && (drain.initialRemaining !== null || drain.liveStatsStatus === 'ready')
                                  ? 'No errors in the buffer.'
                                  : drain.liveStatsStatus === 'unavailable' || drain.liveStatsStatus === 'ready'
                                    ? 'Error codes unavailable. Refresh station status to try again.'
                                    : 'Checking error codes…'}
                              </p>
                            )}
                          </div>
                          {drain.phase !== 'running' && drain.phase !== 'interrupted' && drain.phase !== 'paused' && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-3 dark:bg-slate-800/60">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Re-enable production job?</p>
                                <p className="mt-0.5 break-all text-[11px] text-slate-500 dark:text-slate-400">{drain.dbName.replace(/_/g, ' ')} - Parse Results</p>
                              </div>
                              <button type="button" disabled={togglingJob} onClick={() => onReenableJob(drain.dbName)} className="inline-flex items-center gap-1.5 rounded-full bg-[#0B192C] px-3 py-2 text-xs font-bold text-white hover:bg-[#15253F] disabled:opacity-50">
                                {togglingJob ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Re-enable
                              </button>
                            </div>
                          )}
                        </>
                      )}
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                        {task.kind !== 'drain' && <button
                          type="button"
                          onClick={() => { restoreFocusRef.current = false; setOpen(false); onExpand(task.id); }}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
                        >
                          {task.kind === 'structure-timeline' ? 'View timeline' : 'Open wizard'} <ExternalLink className="h-3.5 w-3.5" />
                        </button>}
                        {forceKillReady && drain && (
                          <button type="button" onClick={() => onForceKill(drain.runId)} className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700">
                            <Skull className="h-3.5 w-3.5" /> Force kill
                          </button>
                        )}
                        {(task.onPause || task.onResume || task.status === 'pausing' || task.status === 'resuming') && (
                          <button
                            type="button"
                            disabled={!task.onPause && !task.onResume}
                            onClick={task.onResume ?? task.onPause}
                            className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:cursor-wait disabled:opacity-60 dark:bg-sky-900/20 dark:text-sky-300"
                          >
                            {task.status === 'pausing' || task.status === 'resuming' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : task.onResume ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                            {task.status === 'pausing' || task.status === 'resuming' ? TASK_STATUS_LABELS[task.status] : task.onResume ? 'Resume' : 'Pause'}
                          </button>
                        )}
                        {task.onStop && (
                          <button
                            type="button"
                            disabled={drain?.stopping}
                            onClick={task.onStop}
                            aria-label={`${task.status === 'queued' ? 'Remove from queue' : 'Stop'} ${task.title}`}
                            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <StopCircle className="h-3.5 w-3.5" />
                            {drain?.stopping ? 'Stopping…' : task.status === 'queued' ? 'Remove from queue' : 'Stop'}
                          </button>
                        )}
                        {task.status !== 'running' && task.status !== 'queued' && task.onDismiss && (
                          <button
                            type="button"
                            onClick={task.onDismiss}
                            aria-label={`Dismiss ${task.title}`}
                            className="rounded-full px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
                </div>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}

import { CheckCircle2, CircleAlert, Clock3, ExternalLink, Loader2, Pause, Play, RefreshCw, Skull, StopCircle, Wrench } from 'lucide-react';

import { ERROR_CATALOG_MAP } from '../../domain/traceErrorCatalog';
import type { ProcessDatabase } from '../../domain/processMonitor';
import type { DrainSession } from '../viewmodels/useDrainManager';
import { formatProcessDuration, getDrainMonitorTiming, getProcessStatus, PROCESS_TASK_STATUS } from '../viewmodels/useProcessMonitor';
import type { TaskSummary } from '../viewmodels/useTaskTray';
import ProcessDatabaseBadges from './ProcessDatabaseBadges';

interface ProcessTaskCardProps {
  task: TaskSummary;
  databases: readonly ProcessDatabase[];
  drain?: DrainSession;
  now: number;
  activeDb: string;
  togglingJob: boolean;
  onOpenTask: (id: string) => void;
  onFixError: (stationOp: number, errorCode: number, runId: string) => void;
  onForceKill: (runId: string) => void;
  onReenableJob: (dbName: string) => void;
  onRefreshLiveStats: (runId: string) => void;
}

export default function ProcessTaskCard({
  task, databases, drain, now, activeDb, togglingJob, onOpenTask, onFixError, onForceKill, onReenableJob, onRefreshLiveStats,
}: ProcessTaskCardProps) {
  const { elapsed, showingRate, rate, eta } = getDrainMonitorTiming(drain, now);
  const status = getProcessStatus(task, drain);
  const failed = task.status === 'error';
  const kind = task.kind === 'drain' ? 'Drain Station · _TA_PARSE_RESULTS_NHC' : task.kind === 'classify' ? 'Fix Error Wizard' : task.kind === 'structure-timeline' ? 'Data Structure Timeline' : task.kind;
  const progress = Math.round(Math.max(0, Math.min(100, task.pct)));
  const indeterminate = task.kind === 'structure-timeline' && task.status === 'running';
  const forceKillReady = drain?.stopping && drain.stopRequestedAt !== undefined && now - drain.stopRequestedAt >= 30000;
  const hasStationStats = drain && drain.phase !== 'queued';
  const paused = task.status === 'paused' || task.status === 'pausing';
  return (
    <article className="grid min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1.3fr)]">
      <div className="min-w-0 space-y-2">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <ProcessDatabaseBadges databases={databases} />
            <p className="break-words text-[11px] font-semibold text-slate-500 dark:text-slate-400">{kind}</p>
          </div>
          <h4 className="mt-0.5 break-words text-sm font-bold tracking-tight text-slate-900 dark:text-white">{task.title}</h4>
          {drain && <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{drain.dbName} · OP {drain.stationOp}</p>}
          <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${failed
            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
            : paused ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
            {task.status === 'queued' ? <Clock3 className="h-3.5 w-3.5" /> : task.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" /> : task.status === 'done' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : task.status === 'error' ? <CircleAlert className="h-3.5 w-3.5" /> : <StopCircle className="h-3.5 w-3.5" />}
            {status}
          </span>
        </div>
        {task.status !== 'queued' && (
          <div>
            <div className="mb-1 flex justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>{failed ? 'Progress at failure' : indeterminate ? 'Scanning' : 'Progress'}</span>
              {!indeterminate && <span className="tabular-nums">{progress}%</span>}
            </div>
            <div role="progressbar" aria-label={`Progress for ${task.title}`} aria-valuenow={indeterminate ? undefined : progress}
              className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className={`h-full rounded-full transition-[width] ${failed ? 'bg-slate-400 dark:bg-slate-500' : 'bg-sky-600'} ${indeterminate ? 'animate-pulse' : ''}`}
                style={{ width: `${indeterminate ? 100 : progress}%` }} />
            </div>
          </div>
        )}
      </div>

      <div className="min-w-0 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
        {hasStationStats && (
          <>
            <dl className="grid grid-cols-3 gap-1.5 tabular-nums" aria-label="Station status">
              <div className="min-w-0 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800">
                <dt className="text-[11px] text-slate-600 dark:text-slate-300">Transferred</dt>
                <dd className="break-words text-sm font-bold text-slate-900 dark:text-white">{drain.processed.toLocaleString()}</dd>
              </div>
              <div className="min-w-0 rounded-lg bg-rose-50 px-2 py-1.5 dark:bg-rose-950/30">
                <dt className="text-[11px] text-rose-700 dark:text-rose-300">Errors</dt>
                <dd className="break-words text-sm font-bold text-rose-800 dark:text-rose-200">{drain.errors.toLocaleString()}</dd>
              </div>
              <div className="min-w-0 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800">
                <dt className="text-[11px] text-slate-600 dark:text-slate-300">Remaining</dt>
                <dd className="break-words text-sm font-bold text-slate-900 dark:text-white">{drain.remaining.toLocaleString()}</dd>
              </div>
            </dl>
            {drain.phase === 'running' && (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                {elapsed !== null && <span>{formatProcessDuration(elapsed)} elapsed</span>}
                {rate !== null && <span>{drain.recentRate?.observation ? '≈' : ''}{Math.round(rate).toLocaleString()} records/min</span>}
                {rate === null && showingRate && <span>Measuring recent rate…</span>}
                {eta !== null && <span>ETA {formatProcessDuration(eta)}</span>}
              </div>
            )}
          </>
        )}
        {drain?.dateRange && <p>Range {drain.dateRange.from} – {drain.dateRange.to}</p>}
        {task.detail && <p className="break-words text-slate-700 dark:text-slate-200">{task.detail}</p>}
        {task.pauseStatus === 'paused' && <p>The current batch or query may finish before the pause takes effect.</p>}
        {task.pauseError && <p role="alert" className="text-rose-600 dark:text-rose-400">{task.pauseError}</p>}
        {drain?.phase === 'stalled' && !task.detail && <p className="text-amber-700 dark:text-amber-400">Drain stopped after several attempts without progress.</p>}
        {drain?.phase === 'cancelled' && <p>Drain stopped by user.</p>}
      </div>

      <div className="min-w-0 space-y-2 md:col-span-2 lg:col-span-1">
        {hasStationStats && (
          <>
            {drain.errors > 0 && drain.errorBreakdown.length > 0 ? (
              <div>
                <p className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Errors by code</p>
                <ul aria-label="Errors by code" className="divide-y divide-slate-100 dark:divide-slate-800">
                  {drain.errorBreakdown.map(error => (
                    <li key={error.code} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-1.5 py-1 text-xs">
                      <span className="rounded-md bg-rose-50 px-1.5 py-0.5 font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error.code}</span>
                      <span className="break-words text-slate-600 dark:text-slate-300">{ERROR_CATALOG_MAP.get(error.code)?.condition ?? 'Unknown error'}</span>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-white">{error.count.toLocaleString()}</span>
                      <button type="button" disabled={drain.dbName !== activeDb}
                        title={drain.dbName !== activeDb ? `Select ${drain.dbName} before opening the wizard` : 'Open Fix Error Wizard'}
                        onClick={() => onFixError(drain.stationOp, error.code, drain.runId)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2 py-1 font-semibold text-sky-700 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-900/20 dark:text-sky-300">
                        <Wrench className="h-3.5 w-3.5" /> Fix
                      </button>
                    </li>
                  ))}
                </ul>
                {drain.dbName !== activeDb && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Select {drain.dbName} to open Fix Error Wizard.</p>}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {drain.errors === 0 && (drain.initialRemaining !== null || drain.liveStatsStatus === 'ready')
                  ? 'No errors in the buffer.'
                  : drain.liveStatsStatus === 'unavailable' || drain.liveStatsStatus === 'ready'
                    ? 'Error codes unavailable. Refresh station status to try again.'
                    : 'Checking error codes…'}
              </p>
            )}
            {drain.phase !== 'running' && drain.phase !== 'interrupted' && drain.phase !== 'paused' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Production job</p>
                  <p className="break-words text-[11px] text-slate-500 dark:text-slate-400">{drain.dbName.replace(/_/g, ' ')} - Parse Results</p>
                </div>
                <button type="button" disabled={togglingJob} onClick={() => onReenableJob(drain.dbName)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0B192C] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#15253F] disabled:opacity-50">
                  {togglingJob ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Re-enable
                </button>
              </div>
            )}
          </>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {hasStationStats && (
            <button type="button" onClick={() => onRefreshLiveStats(drain.runId)} aria-label={`Refresh ${task.title}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          )}
          {failed && task.onRetry && (
            <button type="button" onClick={task.onRetry} className="inline-flex items-center gap-1.5 rounded-full bg-[#0B192C] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500">
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          )}
          {task.kind !== 'drain' && <button
            type="button"
            onClick={() => onOpenTask(task.id)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0B192C] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
          >
            {task.kind === 'structure-timeline' ? 'View timeline' : 'Open wizard'} <ExternalLink className="h-3.5 w-3.5" />
          </button>}
          {forceKillReady && drain && (
            <button type="button" onClick={() => onForceKill(drain.runId)} className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700">
              <Skull className="h-3.5 w-3.5" /> Force kill
            </button>
          )}
          {(task.onPause || task.onResume || task.status === 'pausing' || task.status === 'resuming') && (
            <button
              type="button"
              disabled={!task.onPause && !task.onResume}
              onClick={task.onResume ?? task.onPause}
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:cursor-wait disabled:opacity-60 dark:bg-sky-900/20 dark:text-sky-300"
            >
              {task.status === 'pausing' || task.status === 'resuming' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : task.onResume ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {task.status === 'pausing' || task.status === 'resuming' ? PROCESS_TASK_STATUS[task.status] : task.onResume ? 'Resume' : 'Pause'}
            </button>
          )}
          {task.onStop && (
            <button
              type="button"
              disabled={drain?.stopping}
              onClick={task.onStop}
              aria-label={`${task.status === 'queued' ? 'Remove from queue' : 'Stop'} ${task.title}`}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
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
              className="rounded-full px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

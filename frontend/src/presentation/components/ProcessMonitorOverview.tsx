import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

import { PROCESS_DATABASES, type ProcessDatabase, type ProcessDatabaseFilter } from '../../domain/processMonitor';
import type { DrainSession } from '../viewmodels/useDrainManager';
import { formatProcessDuration, getProcessEntries, isLiveProcessTask, PROCESS_CARD_GAP, useProcessCardPages, type useProcessMonitor } from '../viewmodels/useProcessMonitor';
import type { TaskSummary } from '../viewmodels/useTaskTray';
import ProcessDatabaseBadges from './ProcessDatabaseBadges';

interface ProcessMonitorOverviewProps {
  monitor: ReturnType<typeof useProcessMonitor>;
  tasks: TaskSummary[];
  drains: ReadonlyMap<string, DrainSession>;
  now: number;
  siteName?: string;
  databaseFilter: ProcessDatabaseFilter;
  onDatabaseFilterChange: (filter: ProcessDatabaseFilter) => void;
  renderTask: (task: TaskSummary, databases: readonly ProcessDatabase[]) => ReactNode;
}

type JobSummary = ReturnType<typeof useProcessMonitor>['jobs'][number];

const databaseFilters: readonly ProcessDatabaseFilter[] = ['all', ...PROCESS_DATABASES];
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const pageButtonClass = 'rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-white disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800';

export default function ProcessMonitorOverview({
  monitor, tasks, drains, now, siteName, databaseFilter, onDatabaseFilterChange, renderTask,
}: ProcessMonitorOverviewProps) {
  const [page, setPage] = useState(0);
  const jobSource = monitor.recordPullJobsOnly ? 'Record Pull' : 'SQL Agent';
  const entries = getProcessEntries(tasks, drains, monitor.jobs, monitor.jobDatabases);
  const matchesDatabase = (databases: readonly ProcessDatabase[], filter: ProcessDatabaseFilter) =>
    filter === 'all' || databases.includes(filter);
  const filteredEntries = entries.filter(({ databases }) => matchesDatabase(databases, databaseFilter));
  const keys = filteredEntries.map(({ job, task }) => job ? `job-${job.id}` : `task-${task.id}`);
  const { viewportRef, listRef, pages } = useProcessCardPages(JSON.stringify(keys));
  const currentPage = Math.min(page, pages.length - 1);
  const { start, end } = pages[currentPage];
  const activeCount = filteredEntries.filter(({ job, task }) => job || isLiveProcessTask(task)).length;

  function goToPage(next: number) {
    setPage(next);
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
  }

  function renderJob(job: JobSummary, databases: readonly ProcessDatabase[]) {
    const started = job.started_at ? Date.parse(job.started_at) : NaN;
    return (
      <article className="grid min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1.3fr)]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{jobSource}</span>
            <ProcessDatabaseBadges databases={databases} />
          </div>
          <h4 className="mt-0.5 break-words text-sm font-bold text-slate-900 dark:text-white">{job.name}</h4>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> Running
          </span>
        </div>
        {Number.isFinite(started) && (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Started</dt>
              <dd className="font-semibold text-slate-900 dark:text-white"><time dateTime={job.started_at ?? undefined}>{timeFormat.format(started)}</time></dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Elapsed</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{formatProcessDuration(now - started)}</dd>
            </div>
          </dl>
        )}
      </article>
    );
  }

  return (
    <section aria-labelledby="active-processes-title" className="flex min-h-0 flex-1 flex-col px-3 pb-3 sm:px-4">
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-2 py-2">
        <div className="min-w-0">
          <h3 id="active-processes-title" className="text-sm font-bold text-slate-900 dark:text-white">Processes</h3>
          {siteName && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{siteName}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span aria-live="polite" className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-sky-800 dark:bg-sky-950 dark:text-sky-300">{activeCount} active</span>
          {pages.length > 1 && (
            <nav aria-label="Process pages" className="flex items-center gap-1">
              <button type="button" className={pageButtonClass} aria-label="Previous page" disabled={currentPage === 0}
                onClick={() => goToPage(currentPage - 1)}><ChevronLeft className="h-4 w-4" /></button>
              <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">{currentPage + 1} / {pages.length}</span>
              <button type="button" className={pageButtonClass} aria-label="Next page" disabled={currentPage === pages.length - 1}
                onClick={() => goToPage(currentPage + 1)}><ChevronRight className="h-4 w-4" /></button>
            </nav>
          )}
        </div>
      </header>

      <div role="group" aria-label="Base de datos" className="mb-2 flex shrink-0 flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold text-slate-500 dark:text-slate-400">Base de datos</span>
        {databaseFilters.map(filter => (
          <button key={filter} type="button" aria-pressed={databaseFilter === filter}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 aria-pressed:border-sky-600 aria-pressed:bg-sky-700 aria-pressed:text-white dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:aria-pressed:border-sky-500 dark:aria-pressed:bg-sky-700 dark:aria-pressed:text-white"
            onClick={() => { goToPage(0); onDatabaseFilterChange(filter); }}>
            {filter === 'all' ? 'Todas' : filter}
            <span className="tabular-nums opacity-85">{entries.filter(({ databases }) => matchesDatabase(databases, filter)).length}</span>
          </button>
        ))}
      </div>

      {monitor.agentStatus === 'loading' && (
        <p role="status" className="mb-2 flex shrink-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking SQL Agent…</p>
      )}
      {monitor.agentStatus === 'unavailable' && <p className="mb-2 shrink-0 text-xs text-slate-500 dark:text-slate-400">Could not read SQL Agent activity. Retrying automatically.</p>}
      {monitor.mode === 'simulation' && <p className="mb-2 shrink-0 text-xs text-slate-500 dark:text-slate-400">SQL Agent activity requires a SQL Server connection.</p>}
      {monitor.recordPullJobsOnly && <p className="mb-2 shrink-0 text-xs text-slate-500 dark:text-slate-400">Record Pull status from the running backend.</p>}

      <div ref={viewportRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        {filteredEntries.length === 0 && monitor.agentStatus === 'ready' && (
          <p role="status" className="text-xs text-slate-500 dark:text-slate-400">
            {databaseFilter === 'all' ? 'No active processes.' : `No processes for ${databaseFilter}.`}
          </p>
        )}
        <ul ref={listRef} className="relative flex flex-col" style={{ gap: PROCESS_CARD_GAP }}>
          {filteredEntries.map(({ job, task, databases }, index) => {
            const offPage = index < start || index >= end;
            return (
              <li key={keys[index]} inert={offPage} aria-hidden={offPage || undefined}
                className={offPage ? 'invisible absolute inset-x-0 top-0 h-0 overflow-hidden' : 'min-w-0'}>
                {job ? renderJob(job, databases) : renderTask(task, databases)}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

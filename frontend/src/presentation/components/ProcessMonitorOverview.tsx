import { Loader2 } from 'lucide-react';

import type { useProcessMonitor } from '../viewmodels/useProcessMonitor';
import ProcessThroughputChart from './ProcessThroughputChart';

interface ProcessMonitorOverviewProps {
  monitor: ReturnType<typeof useProcessMonitor>;
  now: number;
  siteName?: string;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

export default function ProcessMonitorOverview({ monitor, now, siteName }: ProcessMonitorOverviewProps) {
  return (
    <div className="grid gap-4 p-3 sm:p-5">
      <div className="min-w-0">
        <ProcessThroughputChart series={monitor.series} now={now} />
        {monitor.historyUnavailable && monitor.mode !== 'simulation' && (
          <p className="mt-2 px-1 text-xs text-slate-500 dark:text-slate-400">Record Pull history is unavailable.</p>
        )}
      </div>
      <section aria-labelledby="active-sql-jobs-title" className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-700">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <div>
            <h3 id="active-sql-jobs-title" className="text-sm font-bold text-slate-900 dark:text-white">Active SQL Agent jobs</h3>
            {(siteName || monitor.recordPullJobsOnly) && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {[siteName, monitor.recordPullJobsOnly ? 'Record Pull status from the running backend' : undefined].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {monitor.agentStatus === 'ready' && monitor.mode !== 'simulation' && (
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-sky-700 dark:bg-sky-950 dark:text-sky-300">{monitor.jobs.length}</span>
          )}
        </header>
        {monitor.agentStatus === 'loading' && (
          <p className="flex items-center gap-2 px-4 py-4 text-xs text-slate-500 dark:text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking SQL Agent…</p>
        )}
        {monitor.agentStatus === 'unavailable' && <p className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">Could not read SQL Agent activity. Retrying automatically.</p>}
        {monitor.mode === 'simulation' && <p className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">SQL Agent activity requires a SQL Server connection.</p>}
        {monitor.agentStatus === 'ready' && monitor.mode === 'sqlserver' && monitor.jobs.length === 0 && (
          <p className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">{monitor.recordPullJobsOnly ? 'No Record Pull jobs are running.' : 'No SQL Agent jobs are running.'}</p>
        )}
        {monitor.jobs.length > 0 && (
          <ul className="grid gap-px overflow-hidden bg-slate-100 dark:bg-slate-800 md:grid-cols-2 xl:grid-cols-3">
            {monitor.jobs.map(job => (
              <li key={job.id} className="flex items-start gap-2.5 bg-white px-4 py-3 dark:bg-slate-900">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-words text-xs font-semibold text-slate-800 dark:text-slate-100">{job.name}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {job.started_at ? <>Running since <time dateTime={job.started_at}>{timeFormat.format(Date.parse(job.started_at))}</time></> : 'Running'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, ChartNoAxesCombined, List, X } from 'lucide-react';

import { PARSER_SAMPLE_MAX_GAP_MS, type ProcessDatabase, type ProcessDatabaseFilter } from '../../domain/processMonitor';
import type { DrainSession } from '../viewmodels/useDrainManager';
import { isLiveProcessTask, useProcessMonitor } from '../viewmodels/useProcessMonitor';
import type { TaskSummary } from '../viewmodels/useTaskTray';
import ProcessMonitorOverview from './ProcessMonitorOverview';
import ProcessTaskCard from './ProcessTaskCard';
import ProcessThroughputChart from './ProcessThroughputChart';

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
  onFixError: (stationOp: number, errorCode: number, runId: string) => void;
  onRefreshLiveStats: (runId: string) => void | Promise<void>;
}

const viewButtonClass = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors aria-pressed:bg-white aria-pressed:text-sky-700 aria-pressed:shadow-sm dark:aria-pressed:bg-slate-800 dark:aria-pressed:text-sky-300';
const parserRateFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

export default function ProcessMonitor({
  tasks, drains, onExpand, activeDb, siteKey, siteName, togglingJob, onForceKill, onReenableJob, onFixError, onRefreshLiveStats,
}: ProcessMonitorProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'processes' | 'chart'>('processes');
  const [databaseFilter, setDatabaseFilter] = useState<ProcessDatabaseFilter>('all');
  const [now, setNow] = useState(Date.now());
  const dialogRef = useRef<HTMLElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(true);
  const runningCount = tasks.filter(task => task.status === 'running').length;
  const monitor = useProcessMonitor(siteKey, open, drains);
  const parserSample = monitor.gmParserSample;
  const parserRate = parserSample && now - parserSample.at <= PARSER_SAMPLE_MAX_GAP_MS ? parserSample.rate : null;
  const activeTasks = tasks.filter(isLiveProcessTask);
  const drainsById = new Map(drains.map(drain => [drain.runId, drain]));
  const activeDrainIds = useRef<string[]>([]);
  activeDrainIds.current = activeTasks.flatMap(task => {
    const drain = drainsById.get(task.id);
    return drain && drain.phase !== 'queued' ? [drain.runId] : [];
  });
  const refreshStats = useRef(onRefreshLiveStats);
  refreshStats.current = onRefreshLiveStats;

  useEffect(() => {
    if (!open) return;
    let closed = false;
    async function refresh() {
      for (const runId of activeDrainIds.current) {
        if (closed) return;
        await refreshStats.current(runId);
      }
    }
    void refresh();
    return () => { closed = true; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLButtonElement>('button')?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key !== 'Tab' || !dialog) return;
      const controls = dialog.querySelectorAll<HTMLElement>(':is(button:not(:disabled), [tabindex="0"]):not([inert] *)');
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

  function openTask(id: string) {
    restoreFocusRef.current = false;
    setOpen(false);
    onExpand(id);
  }

  function fixError(stationOp: number, errorCode: number, runId: string) {
    restoreFocusRef.current = false;
    setOpen(false);
    onFixError(stationOp, errorCode, runId);
  }

  function renderTask(task: TaskSummary, databases: readonly ProcessDatabase[]) {
    return (
      <ProcessTaskCard
        task={task}
        databases={databases}
        drain={drainsById.get(task.id)}
        now={now}
        activeDb={activeDb}
        togglingJob={togglingJob}
        onOpenTask={openTask}
        onFixError={fixError}
        onForceKill={onForceKill}
        onReenableJob={onReenableJob}
        onRefreshLiveStats={onRefreshLiveStats}
      />
    );
  }

  return createPortal(
    <>
      <button
        ref={openButtonRef}
        type="button"
        onClick={() => { restoreFocusRef.current = true; setView('processes'); setDatabaseFilter('all'); setOpen(true); }}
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
              className="flex h-[calc(100dvh-1.5rem)] w-full max-w-none flex-col sm:h-[calc(100dvh-3rem)]"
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

              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-slate-50 shadow-2xl dark:bg-slate-950">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800 sm:px-4">
                  <div role="group" aria-label="Monitor view" className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                    <button type="button" className={viewButtonClass} aria-pressed={view === 'processes'} onClick={() => setView('processes')}>
                      <List className="h-4 w-4" /> Processes
                    </button>
                    <button type="button" className={viewButtonClass} aria-pressed={view === 'chart'} onClick={() => setView('chart')}>
                      <ChartNoAxesCombined className="h-4 w-4" /> Chart
                    </button>
                  </div>
                  {monitor.mode !== 'simulation' && (
                    <div className="flex items-baseline gap-2 text-xs tabular-nums">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">GM parser</span>
                      <span className="font-bold text-sky-700 dark:text-sky-300">
                        {parserRate !== null ? `${parserRateFormat.format(parserRate)} completed/min`
                          : monitor.gmParserAvailable ? 'Measuring last minute…' : 'Throughput unavailable'}
                      </span>
                    </div>
                  )}
                </div>
                <AnimatePresence mode="wait">
                  {view === 'chart' ? (
                    <motion.div key="chart" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
                      className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
                      <ProcessThroughputChart series={monitor.series} now={now} />
                      {monitor.historyUnavailable && monitor.mode !== 'simulation' && (
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Record Pull history is unavailable.</p>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div key="processes" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
                      className="flex min-h-0 flex-1 flex-col">
                      <ProcessMonitorOverview monitor={monitor} tasks={tasks} drains={drainsById} now={now}
                        siteName={siteName} databaseFilter={databaseFilter} onDatabaseFilterChange={setDatabaseFilter}
                        renderTask={renderTask} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}

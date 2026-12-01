import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, Loader2, Minimize2, StopCircle, X, XCircle } from 'lucide-react';
import type { TaskSummary } from '../viewmodels/useTaskTray';

interface TaskTrayProps {
  tasks: TaskSummary[];
  onExpand: (id: string) => void;
}

function statusRingColor(task: TaskSummary) {
  if (task.status === 'error') return '#F43F5E';
  if (task.status === 'done') return '#10B981';
  if (task.status === 'cancelled') return '#F59E0B';
  return '#0284C7';
}

function TaskCircle({ task, minimized, onToggleMinimize }: { task: TaskSummary; minimized: boolean; onToggleMinimize: () => void }) {
  const running = task.status === 'running';
  const done = task.status === 'done';
  const pct = Math.max(2, Math.min(100, task.pct));
  const ring = statusRingColor(task);

  return (
    <motion.button
      layout
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.15 } }}
      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
      onClick={onToggleMinimize}
      title={`${task.title}${minimized ? ' — click to expand' : ''}`}
      className="relative w-12 h-12 rounded-full shadow-xl cursor-pointer shrink-0"
      style={{ background: `conic-gradient(${ring} ${pct}%, rgba(148,163,184,0.3) ${pct}% 100%)` }}
    >
      <div className="absolute inset-[3px] rounded-full bg-white dark:bg-slate-900 flex items-center justify-center">
        {running ? (
          <span className="text-[10px] font-bold text-slate-700 dark:text-slate-100">{Math.round(task.pct)}%</span>
        ) : done ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
        ) : task.status === 'cancelled' ? (
          <StopCircle className="w-4 h-4 text-amber-500" />
        ) : (
          <XCircle className="w-4 h-4 text-rose-500" />
        )}
      </div>
    </motion.button>
  );
}

function TaskIndicator({ task, onExpand, onToggleMinimize }: { task: TaskSummary; onExpand: () => void; onToggleMinimize: () => void }) {
  const running = task.status === 'running';
  const done = task.status === 'done';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 16, scale: 0.9 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
      onClick={onExpand}
      className="w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-black/6 dark:border-white/6 overflow-hidden cursor-pointer hover:shadow-2xl transition-shadow"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          {running ? (
            <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin shrink-0" />
          ) : done ? (
            <motion.div
              initial={{ scale: 0, rotate: -45 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18 }}
              className="shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            </motion.div>
          ) : task.status === 'cancelled' ? (
            <StopCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : (
            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
          )}
          <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">{task.title}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); onToggleMinimize(); }}
            title="Minimize"
            className="text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          {running ? (
            task.onStop && (
              <button
                onClick={(e) => { e.stopPropagation(); task.onStop?.(); }}
                title="Stop"
                className="text-slate-300 hover:text-rose-500 transition-colors cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
              </button>
            )
          ) : (
            task.onDismiss && (
              <button
                onClick={(e) => { e.stopPropagation(); task.onDismiss?.(); }}
                title="Dismiss"
                className="text-slate-300 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      </div>

      <div className="px-3 py-2.5 flex flex-col gap-1.5">
        <motion.div
          className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
          animate={done ? { boxShadow: ['0 0 0 0 rgba(16,185,129,0.4)', '0 0 0 6px rgba(16,185,129,0)'] } : {}}
          transition={{ duration: 0.6 }}
        >
          <motion.div
            className={`h-full ${task.status === 'error' ? 'bg-rose-500' : done ? 'bg-emerald-500' : 'bg-sky-600'}`}
            animate={{ width: `${Math.max(2, task.pct)}%` }}
            transition={{ duration: 0.3 }}
          />
        </motion.div>
        {task.detail && (
          <p className="text-[9px] text-slate-400 truncate">{task.detail}</p>
        )}
      </div>
    </motion.div>
  );
}

// Bandeja de procesos en segundo plano, posicionada junto al FloatingActionButton
// (fixed bottom-6 right-6). Un solo lugar visual para todo lo que corre minimizado:
// drenados de estación, clasificación del Fix Wizard, etc.
export default function TaskTray({ tasks, onExpand }: TaskTrayProps) {
  const [minimizedIds, setMinimizedIds] = useState<Set<string>>(new Set());

  if (tasks.length === 0) return null;

  const toggleMinimize = (id: string) => {
    setMinimizedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div className="fixed bottom-24 right-6 z-[8500] flex flex-col-reverse gap-2.5 items-end">
      <AnimatePresence initial={false}>
        {tasks.map(task => (
          minimizedIds.has(task.id) ? (
            <TaskCircle key={task.id} task={task} minimized onToggleMinimize={() => toggleMinimize(task.id)} />
          ) : (
            <TaskIndicator key={task.id} task={task} onExpand={() => onExpand(task.id)} onToggleMinimize={() => toggleMinimize(task.id)} />
          )
        ))}
      </AnimatePresence>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';

type PauseStatus = 'pausing' | 'paused' | 'resuming';

export interface TaskSummary {
  id: string;
  kind: string;
  title: string;
  dbName?: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled' | PauseStatus;
  pct: number;
  detail?: string;
  onStop?: () => void;
  onRetry?: () => void;
  onDismiss?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  setPaused?: (paused: boolean) => Promise<void>;
  pauseStatus?: PauseStatus;
  pauseError?: string;
}

// Bandeja compartida de procesos en segundo plano (drenados de estación, clasificación
// de errores del Fix Wizard, y cualquier otro proceso futuro). Cada dueño (useDrainManager,
// FixErrorWizardModal, etc.) empuja su propio resumen vía upsert() — incluidas sus propias
// callbacks onStop/onDismiss — así la bandeja no necesita conocer la lógica de cada tipo.
export function useTaskTray() {
  const [tasks, setTasks] = useState<Record<string, TaskSummary>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const pauseInFlight = useRef(new Map<string, TaskSummary['setPaused']>());

  const upsert = (task: TaskSummary) => {
    setTasks(t => {
      const previous = t[task.id];
      const keepPause = task.setPaused && previous?.setPaused === task.setPaused;
      const next = keepPause ? { ...task, pauseStatus: previous.pauseStatus, pauseError: previous.pauseError } : task;
      return { ...t, [task.id]: next };
    });
  };

  const changePause = async (task: TaskSummary, paused: boolean) => {
    const control = task.setPaused;
    if (!control || pauseInFlight.current.get(task.id) === control) return;
    pauseInFlight.current.set(task.id, control);
    const update = (pauseStatus?: PauseStatus, pauseError?: string) => setTasks(current => {
      const latest = current[task.id];
      if (latest?.setPaused !== control) return current;
      return { ...current, [task.id]: { ...latest, pauseStatus, pauseError } };
    });
    update(paused ? 'pausing' : 'resuming');
    try {
      await control(paused);
      update(paused ? 'paused' : undefined);
    } catch (error) {
      update(paused ? undefined : 'paused', error instanceof Error ? error.message : 'Could not change pause state.');
    } finally {
      if (pauseInFlight.current.get(task.id) === control) pauseInFlight.current.delete(task.id);
    }
  };

  const remove = (id: string) => {
    setTasks(t => {
      if (!(id in t)) return t;
      const next = { ...t };
      delete next[id];
      return next;
    });
    setExpandedId(cur => (cur === id ? null : cur));
  };

  const minimize = (id: string) => setExpandedId(cur => (cur === id ? null : cur));
  const expand = (id: string) => setExpandedId(id);
  const start = (task: TaskSummary) => {
    upsert(task);
    setExpandedId(task.id);
  };

  // Avisa (confirm nativo del navegador) antes de recargar/cerrar si hay algo corriendo,
  // para no perder en silencio drenados o clasificaciones en curso por un refresh accidental.
  const hasRunning = Object.values<TaskSummary>(tasks).some(t => t.status === 'running' || t.status === 'queued' || t.status === 'pausing');
  useEffect(() => {
    if (!hasRunning) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasRunning]);

  return {
    tasks: Object.values<TaskSummary>(tasks).map(task => !task.setPaused ? task : {
      ...task,
      status: task.pauseStatus ?? task.status,
      onPause: task.pauseStatus === undefined ? () => { void changePause(task, true); } : undefined,
      onResume: task.pauseStatus === 'paused' ? () => { void changePause(task, false); } : undefined,
    }),
    expandedId,
    upsert,
    remove,
    minimize,
    expand,
    start,
  };
}

export type TaskTray = ReturnType<typeof useTaskTray>;

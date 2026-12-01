import { useEffect, useState } from 'react';

export interface TaskSummary {
  id: string;
  kind: string;
  title: string;
  status: 'running' | 'done' | 'error' | 'cancelled';
  pct: number;
  detail?: string;
  onStop?: () => void;
  onDismiss?: () => void;
}

// Bandeja compartida de procesos en segundo plano (drenados de estación, clasificación
// de errores del Fix Wizard, y cualquier otro proceso futuro). Cada dueño (useDrainManager,
// FixErrorWizardModal, etc.) empuja su propio resumen vía upsert() — incluidas sus propias
// callbacks onStop/onDismiss — así la bandeja no necesita conocer la lógica de cada tipo.
export function useTaskTray() {
  const [tasks, setTasks] = useState<Record<string, TaskSummary>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const upsert = (task: TaskSummary) => {
    setTasks(t => ({ ...t, [task.id]: task }));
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
  const hasRunning = Object.values<TaskSummary>(tasks).some(t => t.status === 'running');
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
    tasks: Object.values<TaskSummary>(tasks),
    expandedId,
    upsert,
    remove,
    minimize,
    expand,
    start,
  };
}

export type TaskTray = ReturnType<typeof useTaskTray>;

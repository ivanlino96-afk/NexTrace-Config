import { useState } from 'react';
import type { TaskTray } from './useTaskTray';

export interface WizardSeed {
  recordId: number;
  headers: string[];
  recordCount: number;
}

export interface WizardSession {
  id: string;
  initialOp: string;
  initialErrorCode?: number;
  seed?: WizardSeed;
  drainRunId?: string;
  minimized: boolean;
  operation: number | null;
  dbName: string;
}

// Instanciado una sola vez en App.tsx (mismo patron que useDrainManager) para que
// las sesiones del Fix Error Wizard sobrevivan al cambio de vista — antes vivian
// dentro de TraceAuditView y se desmontaban (abortando el pipeline en curso) al
// navegar a otra pantalla.
export function useWizardSessions(taskTray: TaskTray, dbName: string) {
  const [wizardSessions, setWizardSessions] = useState<WizardSession[]>([]);

  const openWizard = (initialOp: string = '', initialErrorCode?: number, seed?: WizardSeed, drainRunId?: string): string => {
    const operation = initialOp ? Number(initialOp) : null;
    if (operation !== null && !seed) {
      const existing = wizardSessions.find(s => !s.seed && s.operation === operation && s.dbName === dbName
        && s.drainRunId === drainRunId);
      if (existing) {
        setWizardSessions(prev => prev.map(s => s.id === existing.id ? { ...s, minimized: false } : s));
        taskTray.expand(`wizard-${existing.id}`);
        return existing.id;
      }
    }
    const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    setWizardSessions(prev => [...prev, { id, initialOp, initialErrorCode, seed, drainRunId, minimized: false, operation, dbName }]);
    return id;
  };

  const closeWizardSession = (id: string) => {
    setWizardSessions(prev => prev.filter(s => s.id !== id));
  };

  const setWizardMinimizedById = (id: string, minimized: boolean) => {
    setWizardSessions(prev => prev.map(s => s.id === id ? { ...s, minimized } : s));
  };

  const setWizardOperation = (id: string, operation: number) => {
    setWizardSessions(prev => prev.map(s => s.id === id ? { ...s, operation, dbName } : s));
  };

  return { wizardSessions, openWizard, closeWizardSession, setWizardMinimizedById, setWizardOperation };
}

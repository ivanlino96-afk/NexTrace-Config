import { useState } from 'react';
import type { TaskTray } from './useTaskTray';

export interface WizardSession {
  id: string;
  initialOp: string;
  initialErrorCode?: number;
  minimized: boolean;
}

// Instanciado una sola vez en App.tsx (mismo patron que useDrainManager) para que
// las sesiones del Fix Error Wizard sobrevivan al cambio de vista — antes vivian
// dentro de TraceAuditView y se desmontaban (abortando el pipeline en curso) al
// navegar a otra pantalla.
export function useWizardSessions(taskTray: TaskTray) {
  const [wizardSessions, setWizardSessions] = useState<WizardSession[]>([]);

  const openWizard = (initialOp: string = '', initialErrorCode?: number) => {
    if (initialOp) {
      const existing = wizardSessions.find(s => s.initialOp === initialOp);
      if (existing) {
        setWizardSessions(prev => prev.map(s => s.id === existing.id ? { ...s, minimized: false } : s));
        taskTray.expand(`wizard-${existing.id}`);
        return;
      }
    }
    const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    setWizardSessions(prev => [...prev, { id, initialOp, initialErrorCode, minimized: false }]);
  };

  const closeWizardSession = (id: string) => {
    setWizardSessions(prev => prev.filter(s => s.id !== id));
  };

  const setWizardMinimizedById = (id: string, minimized: boolean) => {
    setWizardSessions(prev => prev.map(s => s.id === id ? { ...s, minimized } : s));
  };

  return { wizardSessions, openWizard, closeWizardSession, setWizardMinimizedById };
}

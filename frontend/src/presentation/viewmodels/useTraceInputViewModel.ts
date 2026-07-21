import { useState, useCallback } from 'react';
import {
  TraceInputWizardState,
  ComponentInfoRow,
  LotInfoRow,
  ToolLifeRow,
  FileStorageRow,
} from '../../domain/entities';

const TOTAL_STEPS = 5;

// ─── Default empty row factories ─────────────────────────────────────────────

function newComponentRow(): ComponentInfoRow {
  return {
    id: crypto.randomUUID(),
    componentDescription: '',
    genealogyRelationship: '',
    serialNumberSource: '',
    permissionRequired: '',
    remarkAllowed: '',
    stationId: '',
    plcStationIdNumber: '',
    plcStationIdTagName: '',
    stationName: '',
    funcion: '',
    stationBRO: '',
    stationClassifier: '',
    stationLSIG: '',
    stationDescription: '',
    status: '',
    reworkRequired: '',
    inProcessResultFunction: '',
    sendResultsFunction: '',
    comments: '',
  };
}

function newLotRow(): LotInfoRow {
  return {
    id: crypto.randomUUID(),
    componentDescription: '',
    lotType: '',
    lotBoxQuantity: '',
    lotUnit: '',
    lotIncrementPerCycle: '',
    stationId: '',
    stationName: '',
    plcStationIdTagName: '',
    comments: '',
  };
}

function newToolLifeRow(): ToolLifeRow {
  return {
    id: crypto.randomUUID(),
    stationAndToolingDescription: '',
    expectedToolLifeUnit: '',
    quantityToIncrementPerCycle: '',
    stationId: '',
    stationName: '',
    plcStationIdTagName: '',
    comments: '',
  };
}

function newFileStorageRow(): FileStorageRow {
  return {
    id: crypto.randomUUID(),
    processType: '',
    locationOfDataStorage: '',
    dataRetentionPeriod: '',
    numberOfUnitsAtStation: '',
    otherRequirements: '',
    comments: '',
  };
}

const INITIAL_STATE: TraceInputWizardState = {
  currentStep: 1,
  // Step 1
  productTeam: '',
  program: '',
  plant: '',
  cellLineMachine: '',
  assetTag: '',
  opNumber: '',
  opDescription: '',
  // Step 2–5: start with one empty row each
  componentRows: [newComponentRow()],
  lotRows: [newLotRow()],
  toolLifeRows: [newToolLifeRow()],
  fileStorageRows: [newFileStorageRow()],
};

// ─── Validation per step ─────────────────────────────────────────────────────

function validateStep(state: TraceInputWizardState, step: number): string | null {
  if (step === 1) {
    if (!state.productTeam.trim()) return 'Product Team is required';
    if (!state.program.trim()) return 'Program is required';
    if (!state.plant.trim()) return 'Plant is required';
    if (!state.cellLineMachine.trim()) return 'Cell / Line / Machine is required';
  }
  return null;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useTraceInputViewModel(onToast: (msg: string, type: 'success' | 'error' | 'info') => void) {
  const [state, setState] = useState<TraceInputWizardState>(INITIAL_STATE);

  const updateState = useCallback((updates: Partial<TraceInputWizardState>) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  // ── Navigation ──────────────────────────────────────────────────────────────

  const handleNext = useCallback(() => {
    const error = validateStep(state, state.currentStep);
    if (error) {
      onToast(error, 'error');
      return;
    }
    if (state.currentStep < TOTAL_STEPS) {
      setState(prev => ({ ...prev, currentStep: prev.currentStep + 1 }));
      onToast(`Step ${state.currentStep} complete. Moving to step ${state.currentStep + 1}.`, 'info');
    }
  }, [state, onToast]);

  const handlePrev = useCallback(() => {
    if (state.currentStep > 1) {
      setState(prev => ({ ...prev, currentStep: prev.currentStep - 1 }));
    }
  }, [state.currentStep]);

  const handleReset = useCallback(() => {
    setState(INITIAL_STATE);
    onToast('Wizard reset to initial state.', 'info');
  }, [onToast]);

  const handleGoToStep = useCallback((step: number) => {
    if (step >= 1 && step <= TOTAL_STEPS && step <= state.currentStep) {
      setState(prev => ({ ...prev, currentStep: step }));
    }
  }, [state.currentStep]);

  // ── Step 2 — Component rows ─────────────────────────────────────────────────

  const addComponentRow = useCallback(() => {
    setState(prev => ({
      ...prev,
      componentRows: [...prev.componentRows, newComponentRow()],
    }));
  }, []);

  const updateComponentRow = useCallback((id: string, updates: Partial<ComponentInfoRow>) => {
    setState(prev => ({
      ...prev,
      componentRows: prev.componentRows.map(r => r.id === id ? { ...r, ...updates } : r),
    }));
  }, []);

  const removeComponentRow = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      componentRows: prev.componentRows.filter(r => r.id !== id),
    }));
  }, []);

  // ── Step 3 — Lot rows ───────────────────────────────────────────────────────

  const addLotRow = useCallback(() => {
    setState(prev => ({
      ...prev,
      lotRows: [...prev.lotRows, newLotRow()],
    }));
  }, []);

  const updateLotRow = useCallback((id: string, updates: Partial<LotInfoRow>) => {
    setState(prev => ({
      ...prev,
      lotRows: prev.lotRows.map(r => r.id === id ? { ...r, ...updates } : r),
    }));
  }, []);

  const removeLotRow = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      lotRows: prev.lotRows.filter(r => r.id !== id),
    }));
  }, []);

  // ── Step 4 — Tool Life rows ─────────────────────────────────────────────────

  const addToolLifeRow = useCallback(() => {
    setState(prev => ({
      ...prev,
      toolLifeRows: [...prev.toolLifeRows, newToolLifeRow()],
    }));
  }, []);

  const updateToolLifeRow = useCallback((id: string, updates: Partial<ToolLifeRow>) => {
    setState(prev => ({
      ...prev,
      toolLifeRows: prev.toolLifeRows.map(r => r.id === id ? { ...r, ...updates } : r),
    }));
  }, []);

  const removeToolLifeRow = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      toolLifeRows: prev.toolLifeRows.filter(r => r.id !== id),
    }));
  }, []);

  // ── Step 5 — File Storage rows ──────────────────────────────────────────────

  const addFileStorageRow = useCallback(() => {
    setState(prev => ({
      ...prev,
      fileStorageRows: [...prev.fileStorageRows, newFileStorageRow()],
    }));
  }, []);

  const updateFileStorageRow = useCallback((id: string, updates: Partial<FileStorageRow>) => {
    setState(prev => ({
      ...prev,
      fileStorageRows: prev.fileStorageRows.map(r => r.id === id ? { ...r, ...updates } : r),
    }));
  }, []);

  const removeFileStorageRow = useCallback((id: string) => {
    setState(prev => ({
      ...prev,
      fileStorageRows: prev.fileStorageRows.filter(r => r.id !== id),
    }));
  }, []);

  return {
    state,
    totalSteps: TOTAL_STEPS,
    updateState,
    handleNext,
    handlePrev,
    handleReset,
    handleGoToStep,
    // Step 2
    addComponentRow,
    updateComponentRow,
    removeComponentRow,
    // Step 3
    addLotRow,
    updateLotRow,
    removeLotRow,
    // Step 4
    addToolLifeRow,
    updateToolLifeRow,
    removeToolLifeRow,
    // Step 5
    addFileStorageRow,
    updateFileStorageRow,
    removeFileStorageRow,
  };
}

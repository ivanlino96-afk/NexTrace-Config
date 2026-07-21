import { useState, useEffect, useCallback } from 'react';
import { LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig } from '../../domain/entities';
import { 
  getCellsUseCase, 
  getAssembliesUseCase, 
  getGroupsUseCase, 
  getOperationsUseCase, 
  getDbConfigUseCase,
  saveDbConfigUseCase,
  deleteOperationUseCase 
} from '../../di';
import { ToastType } from '../components/Toast';

export function useAppViewModel() {
  const [cells, setCells] = useState<LineCell[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyDef[]>([]);
  const [groups, setGroups] = useState<LineGroup[]>([]);
  const [operations, setOperations] = useState<LineOperation[]>([]);
  const [dbConfig, setDbConfig] = useState<DbConfig | null>(null);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [userRole, setUserRole] = useState<'admin' | 'engineer'>('engineer');
  const [activeView, setActiveView] = useState<'dashboard' | 'settings' | 'trace_analyzer' | 'audit' | 'trace_input'>('dashboard');
  const [currentStep, setCurrentStep] = useState<number | null>(null); // null means dashboard/settings

  const [toast, setToast] = useState<{
    message: string;
    type: ToastType;
    isVisible: boolean;
  }>({
    message: '',
    type: 'success',
    isVisible: false
  });

  const showToast = useCallback((message: string, type: ToastType) => {
    setToast({ message, type, isVisible: true });
  }, []);

  const hideToast = useCallback(() => {
    setToast(prev => ({ ...prev, isVisible: false }));
  }, []);

  // Fetch all configuration lists from API
  const refreshData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cellsData, assembliesData, groupsData, operationsData, configData] = await Promise.all([
        getCellsUseCase.execute(),
        getAssembliesUseCase.execute(),
        getGroupsUseCase.execute(),
        getOperationsUseCase.execute(),
        getDbConfigUseCase.execute()
      ]);
      setCells(cellsData);
      setAssemblies(assembliesData);
      setGroups(groupsData);
      setOperations(operationsData);
      setDbConfig(configData);
    } catch (err: any) {
      console.error("Error refreshing data from API:", err);
      setError(err.message || 'Error connecting to the Backend API');
      showToast(err.message || 'Error connecting to the Backend', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Initial load
  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleDeleteOperation = useCallback(async (id: number) => {
    showToast('Delete operations disabled. This application only permits queries (SELECT) and insertions (INSERT).', 'error');
  }, [showToast]);

  const handleSwitchDatabase = useCallback(async (newDbName: string) => {
    if (!dbConfig) return;
    setLoading(true);
    const updatedConfig = { ...dbConfig, database: newDbName };
    try {
      await saveDbConfigUseCase.execute(updatedConfig);
      setDbConfig(updatedConfig);
      await refreshData();
      showToast(`Database successfully switched to "${newDbName}".`, 'success');
    } catch (err: any) {
      console.error(err);
      showToast(`Failed to switch to database "${newDbName}": ${err.message}`, 'error');
      setLoading(false);
    }
  }, [dbConfig, refreshData, showToast]);

  return {
    cells,
    assemblies,
    groups,
    operations,
    dbConfig,
    setDbConfig,
    loading,
    error,
    userRole,
    setUserRole,
    activeView,
    setActiveView,
    currentStep,
    setCurrentStep,
    toast,
    showToast,
    hideToast,
    refreshData,
    handleDeleteOperation,
    handleSwitchDatabase,
    setLoading
  };
}

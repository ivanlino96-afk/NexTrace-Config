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
import { ApiService } from '../../data/datasources/api';
import { ToastType } from '../components/Toast';

type AppView = 'dashboard' | 'settings' | 'trace_analyzer' | 'audit' | 'trace_input' | 'workflow' | 'trace_audit';

const ALWAYS_VISIBLE: AppView[] = ['dashboard', 'settings'];
const ALL_VIEWS: AppView[] = ['dashboard', 'settings', 'trace_analyzer', 'audit', 'trace_input', 'workflow', 'trace_audit'];
const VISIBLE_VIEWS_KEY = 'nhc_visible_views';

function loadVisibleViews(): AppView[] {
  try {
    const stored = localStorage.getItem(VISIBLE_VIEWS_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as string[];
      const valid = parsed.filter(v => ALL_VIEWS.includes(v as AppView)) as AppView[];
      return [...new Set([...ALWAYS_VISIBLE, ...valid])];
    }
  } catch {}
  return ALL_VIEWS;
}

export function useAppViewModel() {
  const [cells, setCells] = useState<LineCell[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyDef[]>([]);
  const [groups, setGroups] = useState<LineGroup[]>([]);
  const [operations, setOperations] = useState<LineOperation[]>([]);
  const [dbConfig, setDbConfig] = useState<DbConfig | null>(null);
  const [mappedGroupIds, setMappedGroupIds] = useState<Set<number>>(new Set());
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [userRole, setUserRole] = useState<'admin' | 'engineer'>('engineer');
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [visibleViews, setVisibleViews] = useState<AppView[]>(loadVisibleViews);
  const [currentStep, setCurrentStep] = useState<number | null>(null); // null means dashboard/settings
  const [mappingStep, setMappingStep] = useState<number | null>(null);
  const [mappingOp, setMappingOp] = useState<LineOperation | null>(null);
  const [isEditingMapping, setIsEditingMapping] = useState(false);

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
      const [cellsData, assembliesData, groupsData, operationsData, configData, mappedIds] = await Promise.all([
        getCellsUseCase.execute(),
        getAssembliesUseCase.execute(),
        getGroupsUseCase.execute(),
        getOperationsUseCase.execute(),
        getDbConfigUseCase.execute(),
        ApiService.getMappedGroupIds()
      ]);
      setCells(cellsData);
      setAssemblies(assembliesData);
      setGroups(groupsData);
      setOperations(operationsData);
      setDbConfig(configData);
      setMappedGroupIds(new Set(mappedIds));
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

  const refreshMappedGroupIds = useCallback(async () => {
    try {
      const ids = await ApiService.getMappedGroupIds();
      setMappedGroupIds(new Set(ids));
    } catch {
      // keep current set on error
    }
  }, []);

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

  const toggleViewVisibility = useCallback((view: AppView) => {
    if (ALWAYS_VISIBLE.includes(view)) return;
    setVisibleViews(prev => {
      const isOn = prev.includes(view);
      const next = isOn ? prev.filter(v => v !== view) : [...prev, view];
      localStorage.setItem(VISIBLE_VIEWS_KEY, JSON.stringify(next));
      if (isOn) {
        setActiveView(curr => (curr === view ? 'dashboard' : curr));
      }
      return next;
    });
  }, []);

  return {
    cells,
    assemblies,
    groups,
    operations,
    dbConfig,
    setDbConfig,
    mappedGroupIds,
    loading,
    error,
    userRole,
    setUserRole,
    activeView,
    setActiveView,
    visibleViews,
    toggleViewVisibility,
    currentStep,
    setCurrentStep,
    mappingStep,
    setMappingStep,
    mappingOp,
    setMappingOp,
    isEditingMapping,
    setIsEditingMapping,
    toast,
    showToast,
    hideToast,
    refreshData,
    refreshMappedGroupIds,
    handleDeleteOperation,
    handleSwitchDatabase,
    setLoading
  };
}

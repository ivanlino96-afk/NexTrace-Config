import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig } from '../../domain/entities';
import { 
  getCellsUseCase, 
  getAssembliesUseCase, 
  getGroupsUseCase, 
  getOperationsUseCase, 
  getDbConfigUseCase,
  saveDbConfigUseCase
} from '../../di';

interface DatabaseContextType {
  targetDb: string;
  dbConfig: DbConfig | null;
  cells: LineCell[];
  assemblies: AssemblyDef[];
  groups: LineGroup[];
  operations: LineOperation[];
  loading: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
  handleSwitchDatabase: (newDbName: string) => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  nexteerMode: boolean;
  toggleNexteerMode: () => void;
}

const DatabaseContext = createContext<DatabaseContextType | undefined>(undefined);

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [targetDb, setTargetDb] = useState<string>('NexTrace_CD6');
  const [dbConfig, setDbConfig] = useState<DbConfig | null>(null);
  const [cells, setCells] = useState<LineCell[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyDef[]>([]);
  const [groups, setGroups] = useState<LineGroup[]>([]);
  const [operations, setOperations] = useState<LineOperation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('theme') as 'light' | 'dark') || 'light';
  });

  // Dark mode is intentionally NOT applied to the page here.
  // IntroLoginView manages the dark class directly during the login phase.
  const toggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('theme', next);
      return next;
    });
  }, []);

  const [nexteerMode, setNexteerMode] = useState<boolean>(() => {
    return localStorage.getItem('nexteer_mode') === 'true';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (nexteerMode) {
      root.setAttribute('data-nexteer', 'true');
    } else {
      root.removeAttribute('data-nexteer');
    }
    localStorage.setItem('nexteer_mode', String(nexteerMode));
  }, [nexteerMode]);

  const toggleNexteerMode = useCallback(() => {
    setNexteerMode(prev => !prev);
  }, []);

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
      if (configData?.database) {
        setTargetDb(configData.database);
      }
    } catch (err: any) {
      console.error("Error refreshing database catalogs:", err);
      setError(err.message || 'Error al conectar con la API de bases de datos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleSwitchDatabase = useCallback(async (newDbName: string) => {
    setLoading(true);
    try {
      const configData = dbConfig || await getDbConfigUseCase.execute();
      const updatedConfig = { ...configData, database: newDbName };
      await saveDbConfigUseCase.execute(updatedConfig);
      setDbConfig(updatedConfig);
      setTargetDb(newDbName);
      await refreshData();
    } catch (err: any) {
      console.error(err);
      setError(`Error al cambiar a la base de datos "${newDbName}": ${err.message}`);
      setLoading(false);
    }
  }, [dbConfig, refreshData]);

  return (
    <DatabaseContext.Provider
      value={{
        targetDb,
        dbConfig,
        cells,
        assemblies,
        groups,
        operations,
        loading,
        error,
        refreshData,
        handleSwitchDatabase,
        theme,
        toggleTheme,
        nexteerMode,
        toggleNexteerMode,
      }}
    >
      {children}
    </DatabaseContext.Provider>
  );
};

export const useDatabase = () => {
  const context = useContext(DatabaseContext);
  if (!context) {
    throw new Error('useDatabase must be used within a DatabaseProvider');
  }
  return context;
};

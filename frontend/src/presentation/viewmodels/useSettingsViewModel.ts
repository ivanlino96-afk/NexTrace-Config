import { useState, useCallback } from 'react';
import { DbConfig } from '../../domain/entities';
import { saveDbConfigUseCase, testConnectionUseCase, discoverDatabasesUseCase } from '../../di';
import { ToastType } from '../components/Toast';

interface UseSettingsViewModelProps {
  dbConfig: DbConfig | null;
  setDbConfig: (config: DbConfig) => void;
  showToast: (msg: string, type: ToastType) => void;
}

export function useSettingsViewModel({
  dbConfig,
  setDbConfig,
  showToast
}: UseSettingsViewModelProps) {
  const [testing, setTesting] = useState(false);
  const [tempConfig, setTempConfig] = useState<DbConfig>(() => dbConfig || {
    host: 'localhost',
    port: '',
    database: 'NexTrace_CD6',
    user: 'sa',
    pass: '',
    driver: 'ODBC Driver 17 for SQL Server',
    status: 'disconnected',
    isSimulation: true,
    availableDatabases: 'NexTrace_CD6'
  });

  const handleConfigChange = useCallback((updates: Partial<DbConfig>) => {
    setTempConfig(prev => ({ ...prev, ...updates }));
  }, []);

  const handleSaveConfig = useCallback(async () => {
    try {
      await saveDbConfigUseCase.execute(tempConfig);
      setDbConfig(tempConfig);
      showToast('Database configuration saved locally.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to save configuration', 'error');
    }
  }, [tempConfig, setDbConfig, showToast]);

  const handleTestConnection = useCallback(async () => {
    setTesting(true);
    handleConfigChange({ status: 'testing' });
    try {
      const isConnected = await testConnectionUseCase.execute(tempConfig);
      
      if (isConnected) {
        // Automatically discover databases on successful connection!
        let discoveredDbs: string[] = [];
        try {
          discoveredDbs = await discoverDatabasesUseCase.execute(tempConfig);
        } catch (discErr) {
          console.error("Database discovery error during test:", discErr);
        }

        const dbsString = discoveredDbs.length > 0 ? discoveredDbs.join(', ') : tempConfig.availableDatabases;
        const activeDb = discoveredDbs.length > 0 
          ? (discoveredDbs.includes(tempConfig.database) ? tempConfig.database : discoveredDbs[0])
          : tempConfig.database;

        const updated = { 
          ...tempConfig, 
          status: 'connected' as const,
          availableDatabases: dbsString,
          database: activeDb
        };
        
        setTempConfig(updated);
        setDbConfig(updated);
        await saveDbConfigUseCase.execute(updated);

        if (tempConfig.isSimulation) {
          showToast('Simulation Mode Active! Simulated database and connection.', 'success');
        } else {
          showToast(`Connection successful! Discovered databases: ${dbsString}`, 'success');
        }
      } else {
        const updated = { ...tempConfig, status: 'disconnected' as const };
        setTempConfig(updated);
        setDbConfig(updated);
        showToast('Failed to connect to the SQL server. Please check credentials.', 'error');
      }
    } catch (err: any) {
      console.error(err);
      const updated = { ...tempConfig, status: 'disconnected' as const };
      setTempConfig(updated);
      setDbConfig(updated);
      showToast(err.message || 'Connection error. Network failure.', 'error');
    } finally {
      setTesting(false);
    }
  }, [tempConfig, setDbConfig, handleConfigChange, showToast]);

  return {
    tempConfig,
    testing,
    handleConfigChange,
    handleSaveConfig,
    handleTestConnection
  };
}

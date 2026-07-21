import React from 'react';
import { ShieldAlert, Wifi, Key, Save, Loader2, Server, Database, Sun, Moon, Plus, Trash2, ClipboardCheck } from 'lucide-react';
import { DbConfig } from '../../domain/entities';
import { useSettingsViewModel } from '../viewmodels/useSettingsViewModel';
import { ToastType } from '../components/Toast';
import { CustomDropdown } from '../components/CustomDropdown';
import { useDatabase } from '../context/DatabaseContext';
import { ApiService } from '../../data/datasources/api';

interface DbConnectionSettingsProps {
  dbConfig: DbConfig | null;
  setDbConfig: (config: DbConfig) => void;
  userRole: 'admin' | 'engineer';
  setUserRole: (role: 'admin' | 'engineer') => void;
  onToast: (msg: string, type: ToastType) => void;
}

export default function DbConnectionSettings({
  dbConfig,
  setDbConfig,
  userRole,
  setUserRole,
  onToast
}: DbConnectionSettingsProps) {
  const { theme, toggleTheme } = useDatabase();
  
  // Relations State
  const [relations, setRelations] = React.useState<Record<string, string>>({});
  const [newNextraceDb, setNewNextraceDb] = React.useState('NexTrace_CD6');
  const [newGlobalDb, setNewGlobalDb] = React.useState('');
  const [loadingRelations, setLoadingRelations] = React.useState(false);

  React.useEffect(() => {
    const fetchRelations = async () => {
      try {
        setLoadingRelations(true);
        const res = await ApiService.getDbRelations();
        setRelations(res);
      } catch (err: any) {
        console.error("Error loading relations:", err);
      } finally {
        setLoadingRelations(false);
      }
    };
    fetchRelations();
  }, []);

  const handleAddRelation = async () => {
    if (!newNextraceDb || !newGlobalDb) {
      onToast('Please select both databases to create a relationship mapping.', 'error');
      return;
    }


    const updated = { ...relations, [newGlobalDb]: newNextraceDb };
    try {
      setLoadingRelations(true);
      await ApiService.saveDbRelations(updated);
      setRelations(updated);
      onToast(`Relation added: ${newGlobalDb} ↔ ${newNextraceDb}`, 'success');
      setNewGlobalDb('');
    } catch (err: any) {
      onToast(err.message || 'Failed to save mapping', 'error');
    } finally {
      setLoadingRelations(false);
    }
  };

  const handleDeleteRelation = async (keyToDelete: string) => {


    const updated = { ...relations };
    delete updated[keyToDelete];
    
    try {
      setLoadingRelations(true);
      await ApiService.saveDbRelations(updated);
      setRelations(updated);
      onToast(`Relation mapping deleted.`, 'success');
    } catch (err: any) {
      onToast(err.message || 'Failed to delete mapping', 'error');
    } finally {
      setLoadingRelations(false);
    }
  };

  const {
    tempConfig,
    testing,
    handleConfigChange,
    handleSaveConfig,
    handleTestConnection
  } = useSettingsViewModel({
    dbConfig,
    setDbConfig,
    showToast: onToast
  });

  const parsedDatabases = (tempConfig.availableDatabases || '')
    .split(',')
    .map(dbName => dbName.trim())
    .filter(dbName => dbName !== '');


  const isLocked = userRole === 'engineer';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) {
      onToast('Access Denied: You must switch your role to Admin (DBA) to save credentials.', 'error');
      return;
    }
    handleSaveConfig();
  };

  return (
    <div className="flex-1 bg-slate-50 dark:bg-slate-950 p-6 md:p-12 overflow-y-auto custom-scrollbar min-h-[calc(100vh-5.5rem)] transition-colors">
      <div className="max-w-2xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 mb-1">
            Data Warehouse Connection Settings
          </h1>
          <p className="text-slate-400 dark:text-slate-500 text-xs font-bold uppercase tracking-wider">
            Industrial PyODBC Configuration Panel • [{dbConfig?.database || 'NexTrace_CD6'}]
          </p>
        </div>

        {/* Theme Settings (Light/Dark Mode Integration) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 flex items-center justify-between shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100/50 dark:border-sky-900/30 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </div>
            <div>
              <span className="font-extrabold text-[13px] block mb-0.5 text-slate-800 dark:text-slate-100">
                Interface Theme (Visual Mode)
              </span>
              <span className="text-slate-400 dark:text-slate-500 text-xs font-semibold leading-relaxed">
                Toggle between Light and Dark mode to adjust the contrast and brightness of the application.
              </span>
            </div>
          </div>
          
          {/* Segmented Theme Switcher Control (Premium design) */}
          <div className="bg-slate-100 dark:bg-slate-950 p-1 rounded-xl flex items-center border border-slate-200/60 dark:border-slate-800 text-[11px] font-bold shrink-0">
            <button
              type="button"
              onClick={() => theme !== 'light' && toggleTheme()}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer select-none ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => theme !== 'dark' && toggleTheme()}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer select-none ${
                theme === 'dark'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-sm border border-slate-800/40 dark:border-slate-700/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5 text-sky-400" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        {/* Role Warnings (URS Section 1.3 Role enforcement) */}
        {isLocked ? (
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-3xl p-5 flex items-start gap-4 text-xs text-amber-800 dark:text-amber-300 leading-relaxed shadow-xs animate-fade-in">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold text-[13px] block mb-1 text-amber-900 dark:text-amber-200">
                🔒 Process Engineer Read-Only Restriction
              </span>
              You are currently logged in with <span className="font-bold underline">Process Engineer</span> privileges. 
              Under industrial compliance guidelines, you can view connection paths and trigger connection integrity checks, but editing database hostnames or usernames requires switching to the <span className="font-bold">Admin (DBA)</span> role via the top header or dashboard.
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/30 rounded-3xl p-5 flex items-start gap-4 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed shadow-xs animate-fade-in">
            <Key className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold text-[13px] block mb-1 text-emerald-900 dark:text-emerald-200">
                🔑 Administrator Configuration Mode Active
              </span>
              Full read/write permissions authorized. Altering connection strings will update the active PyODBC drivers on all linked plant machinery in real-time. Please execute a "Test Connection" check before saving.
            </div>
          </div>
        )}

        {/* Settings Form */}
        <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            <Server className="w-5 h-5 text-sky-600" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
              SQL Server pyodbc Connection parameters
            </h2>
          </div>

          {/* Simulation Toggle */}
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 flex items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold text-[13px] block mb-0.5 text-slate-800 dark:text-slate-100">
                  Simulate Database (Simulation Mode)
                </span>
                <span className="text-slate-400 dark:text-slate-500 text-xs font-semibold leading-relaxed">
                  Enable this checkbox to simulate successful connections and work with the local SQLite database for quick interface testing.
                </span>
              </div>
            </div>
            
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={tempConfig.isSimulation}
                onChange={(e) => handleConfigChange({ isSimulation: e.target.checked })}
                disabled={isLocked}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Host Input */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-550 uppercase">
                Server Host / Server SQL
              </label>
              <input
                type="text"
                value={tempConfig.host}
                onChange={(e) => handleConfigChange({ host: e.target.value })}
                disabled={isLocked}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all font-mono"
                placeholder="e.g. nxtrace-sql-prod.intranet.local"
              />
            </div>

            {/* Database Name Selector */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-555 uppercase">
                Database Name (Active)
              </label>
              <CustomDropdown
                options={(tempConfig.availableDatabases || 'NexTrace_CD6')
                  .split(',')
                  .map(dbName => dbName.trim())
                  .filter(dbName => dbName !== '')
                  .map(dbName => ({
                    value: dbName,
                    label: dbName,
                    sublabel: `Project DB: ${dbName}`
                  }))
                }
                selectedValue={tempConfig.database}
                onSelect={(val) => handleConfigChange({ database: val })}
                placeholder="-- Choose Active DB --"
                searchPlaceholder="Search databases..."
                icon={<Database className="w-4 h-4 text-indigo-500" />}
                className="w-full"
                triggerClassName="!py-3 !px-4 !bg-slate-50 dark:!bg-slate-950 border-slate-205 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-100"
              />
            </div>

            {/* Available Databases List */}
            <div className="md:col-span-3 flex flex-col gap-2">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-550 uppercase">
                Detected Databases Catalog ({tempConfig.availableDatabases ? tempConfig.availableDatabases.split(',').filter(Boolean).length : 0})
              </label>
              
              {tempConfig.availableDatabases ? (
                <div className="flex flex-wrap gap-2 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
                  {tempConfig.availableDatabases
                    .split(',')
                    .map(dbName => dbName.trim())
                    .filter(dbName => dbName !== '')
                    .map(dbName => (
                      <button 
                        key={dbName} 
                        type="button"
                        onClick={() => !isLocked && handleConfigChange({ database: dbName })}
                        className={`text-[10px] font-extrabold px-3 py-1 rounded-full border transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                          tempConfig.database === dbName 
                            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-900/50 text-indigo-700 dark:text-indigo-300 shadow-xs' 
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <Database className="w-2.5 h-2.5" />
                        {dbName} {tempConfig.database === dbName && '• Active'}
                      </button>
                    ))
                  }
                </div>
              ) : (
                <div className="text-[10px] font-bold text-slate-400 italic p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl border-dashed text-center">
                  No databases discovered yet. Test the connection to auto-discover databases on this server.
                </div>
              )}
            </div>

            {/* Driver */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-550 uppercase">
                Connection Driver
              </label>
              <select
                value={tempConfig.driver}
                onChange={(e) => handleConfigChange({ driver: e.target.value })}
                disabled={isLocked}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all cursor-pointer"
              >
                <option value="ODBC Driver 17 for SQL Server">ODBC Driver 17 for SQL Server</option>
                <option value="ODBC Driver 18 for SQL Server">ODBC Driver 18 for SQL Server</option>
                <option value="SQL Server Native Client 11.0">SQL Server Native Client 11.0</option>
              </select>
            </div>

            {/* Username */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-550 uppercase">
                User Credentials (UID)
              </label>
              <input
                type="text"
                value={tempConfig.user}
                onChange={(e) => handleConfigChange({ user: e.target.value })}
                disabled={isLocked}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all font-mono"
                placeholder="nxtrace_app_user"
              />
            </div>

            {/* Password */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-550 uppercase">
                Password / Secure Token (PWD)
              </label>
              <input
                type="password"
                value={tempConfig.pass}
                onChange={(e) => handleConfigChange({ pass: e.target.value })}
                disabled={isLocked}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 disabled:opacity-60 transition-all font-mono"
                placeholder="••••••••••••••••"
              />
            </div>
          </div>

          <div className="h-px bg-slate-100 dark:bg-slate-800 my-4"></div>

          {/* Action row with test status */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testing}
                className="bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-3 rounded-xl transition-all shadow-md flex items-center gap-2 shrink-0 active:scale-95"
              >
                {testing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    Testing & Discovering...
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-sky-400 animate-pulse" />
                    Test Connection & Auto-Discover
                  </>
                )}
              </button>

              {/* Status reporting with smooth transitions */}
              {tempConfig.status === 'connected' && (
                <div className="flex items-center gap-1.5 text-emerald-600 font-bold text-xs animate-fade-in">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Active Handshake Verified
                </div>
              )}
              {tempConfig.status === 'disconnected' && (
                <div className="flex items-center gap-1.5 text-rose-500 font-bold text-xs animate-fade-in">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                  Network Offline / Error
                </div>
              )}
              {tempConfig.status === 'testing' && (
                <div className="text-slate-400 font-medium text-xs">
                  Ready to test ODBC socket
                </div>
              )}
            </div>

            {!isLocked && (
              <button
                type="submit"
                className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-6 py-3 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 active:scale-95"
              >
                <Save className="w-3.5 h-3.5" />
                Save Connection Config
              </button>
            )}
          </div>
        </form>

        {/* Relations Mappings Bento Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xs mt-6">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            <ClipboardCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
              Database Relation Mappings (Global Audit)
            </h2>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Establish relations between NexTrace hierarchy databases and their sister global traceability databases. Once mapped, the <strong>Audit</strong> tab will compare unique StationIDs from both databases to monitor configuration discrepancies.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-100 dark:border-slate-800/40">
            {/* NexTrace DB Input (Locked) */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                NexTrace Database (Locked)
              </label>
              <input
                type="text"
                value="NexTrace_CD6"
                disabled
                className="w-full py-2.5 px-3.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800/80 rounded-xl text-slate-500 dark:text-slate-400 font-extrabold text-xs cursor-not-allowed"
              />
            </div>

            {/* Arrow visual spacer */}
            <div className="hidden md:flex justify-center items-center pb-3 text-slate-400 dark:text-slate-650 font-black">
              ↔
            </div>

            {/* Global Trace Sister DB Dropdown */}
            <div className="md:col-span-2 flex flex-col gap-1.5">
              <label className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                Global Sister Database
              </label>
              <CustomDropdown
                options={parsedDatabases
                  .filter(db => !db.toLowerCase().includes('nextrace'))
                  .map(db => ({
                    value: db,
                    label: db,
                    sublabel: `Sister traceability database`
                  }))
                }
                selectedValue={newGlobalDb}
                onSelect={(val) => setNewGlobalDb(val)}
                placeholder="-- Select Sister DB --"
                searchPlaceholder="Search database..."
                icon={<Database className="w-3.5 h-3.5 text-indigo-500" />}
                className="w-full"
                triggerClassName="!py-2.5 !px-3.5 !bg-white dark:!bg-slate-900 border-slate-202 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-100 animate-none"
              />
            </div>

            {/* Add Button */}
            <button
              type="button"
              onClick={handleAddRelation}
              disabled={loadingRelations}
              className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Link</span>
            </button>
          </div>

          {/* Active mappings list */}
          <div className="space-y-3">
            <h3 className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
              Configured mappings registry
            </h3>
            
            {Object.keys(relations).length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/60 border border-slate-150 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900/60">
                {Object.entries(relations).map(([sister, nextrace]) => (
                  <div key={sister} className="flex items-center justify-between p-4 hover:bg-slate-50/50 dark:hover:bg-slate-850/20 transition-colors">
                    <div className="flex items-center gap-3.5">
                      <span className="text-xs font-bold text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 px-3 py-1 rounded-full border border-sky-100 dark:border-sky-900/40">
                        {nextrace}
                      </span>
                      <span className="text-xs text-slate-400 font-bold font-mono">↔</span>
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1 rounded-full border border-indigo-100 dark:border-indigo-900/40">
                        {sister}
                      </span>
                    </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteRelation(sister)}
                        disabled={loadingRelations}
                        className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 p-2 rounded-xl transition-all cursor-pointer active:scale-90"
                        title="Delete relation mapping"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[10px] font-bold text-slate-400 italic p-6 bg-slate-50/40 dark:bg-slate-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl border-dashed text-center">
                No relationship mappings registered. Setup a NexTrace database link to enable the comparison engine.
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}

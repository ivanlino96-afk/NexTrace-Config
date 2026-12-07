import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Sparkles, Database, Loader2, PartyPopper, Layers, Cpu, Terminal, FileSpreadsheet, ClipboardCheck, FilePen, GitBranch, Network, SlidersHorizontal, HelpCircle, Eye, EyeOff, DatabaseZap, FileSearch, ShieldAlert, UserCheck, IdCard } from 'lucide-react';

import Header from './presentation/components/Header';
import CodePreview from './presentation/components/CodePreview';
import WizardView from './presentation/views/WizardView';
import DashboardView from './presentation/views/DashboardView';
import SettingsView from './presentation/views/SettingsView';
import TraceInputAnalizer from './presentation/views/TraceInputAnalizer';
import AuditView from './presentation/views/AuditView';
import TraceInputView from './presentation/views/TraceInputView';
import Toast from './presentation/components/Toast';
import FloatingActionButton, { FABAction } from './presentation/components/FloatingActionButton';
import ConfettiOverlay from './presentation/components/ConfettiOverlay';
import QuickCreateModal from './presentation/components/QuickCreateModal';
import QuickQueryModal from './presentation/components/QuickQueryModal';
import StringReadModal from './presentation/components/StringReadModal';
import LookIdModal from './presentation/components/LookIdModal';
import SqlBlockingAnalyzerModal from './presentation/components/SqlBlockingAnalyzerModal';
import RunParseModal from './presentation/components/RunParseModal';
import DrainChoiceModal from './presentation/components/DrainChoiceModal';
import ProcessMonitor from './presentation/components/ProcessMonitor';
import MappingEditModal from './presentation/components/MappingEditModal';

import MappingWizardView from './presentation/views/MappingWizardView';
import IntroLoginView from './presentation/views/IntroLoginView';
import WorkflowView from './presentation/views/WorkflowView';
import AreaFlowView from './presentation/views/AreaFlowView';
import TraceAuditView, { FixErrorWizardModal, StructureTimelineModal } from './presentation/views/TraceAuditView';
import LookupToolView from './presentation/views/LookupToolView';
import { useAppViewModel } from './presentation/viewmodels/useAppViewModel';
import { useWizardViewModel } from './presentation/viewmodels/useWizardViewModel';
import { useMappingWizardViewModel, computeMappingRows, computeMappingRowsFromVariants, generateInsertSQL } from './presentation/viewmodels/useMappingWizardViewModel';
import { useMappingEditViewModel } from './presentation/viewmodels/useMappingEditViewModel';
import { useDrainManager } from './presentation/viewmodels/useDrainManager';
import { useWizardSessions } from './presentation/viewmodels/useWizardSessions';
import { useTaskTray } from './presentation/viewmodels/useTaskTray';
import { useIndexHealthViewModel } from './presentation/viewmodels/useIndexHealthViewModel';
import { ApiService } from './data/datasources/api';
import { useDatabase } from './presentation/context/DatabaseContext';
import { useAuth } from './presentation/context/AuthContext';
import { AuditComparisonResult, LineOperation } from './domain/entities';
import { updateStationFieldsUseCase, updateGroupAssemblyUseCase, updateGroupAsmFlagUseCase } from './di';

function AppSidebarItem({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick?: () => void }) {
  return (
    <div className="relative group w-full px-2">
      <button
        type="button"
        onClick={onClick}
        className={`w-full flex items-center justify-center py-3 rounded-xl transition-all cursor-pointer ${
          active ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-slate-800/60 hover:text-white'
        }`}
        title={label}
      >
        {icon}
      </button>
      <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2 py-1 bg-slate-900 text-slate-200 text-[10px] font-bold rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-100 border border-slate-700">
        {label}
      </div>
    </div>
  );
}

export default function App() {
  const appVm = useAppViewModel();
  const dbContext = useDatabase();
  const activeDb = appVm.dbConfig?.database || dbContext.targetDb || 'NexTrace_CD6';
  const isGlobalLoading = appVm.loading || dbContext.loading;
  const { alerts: indexHealthAlerts } = useIndexHealthViewModel();

  const handleIndexHealthAction = (tabla: string, indice: string, action: 'REBUILD' | 'REORGANIZE') => {
    const sql = `ALTER INDEX [${indice}] ON [${tabla}] ${action};`;
    setConfirmModal({
      isOpen: true,
      query: sql,
      onConfirm: async () => {
        action === 'REBUILD'
          ? await ApiService.rebuildIndex(tabla, indice)
          : await ApiService.reorganizeIndex(tabla, indice);
        appVm.showToast(`Index ${indice} ${action === 'REBUILD' ? 'rebuilt' : 'reorganized'}.`, 'success');
      },
      onCancel: () => {},
    });
  };

  const handleUnifiedSwitchDatabase = async (newDbName: string) => {
    try {
      await appVm.handleSwitchDatabase(newDbName);
      await dbContext.handleSwitchDatabase(newDbName);
    } catch (e) {
      console.error("Error switching database in unified handler:", e);
    }
  };
  
  const combinedRefreshData = useCallback(async () => {
    await Promise.all([appVm.refreshData(), dbContext.refreshData()]);
  }, [appVm.refreshData, dbContext.refreshData]);

  const {
    wizardState,
    showCodeFlash,
    cmdLogs,
    handleWizardChange,
    handleNextStep,
    handlePrevStep,
    handleCommit,
    handleCloseWizard,
    handleAddCellInline,
    handleAddAssemblyInline,
    handleUpdateAssemblyInline,
    handleAddGroupInline,
    handleAddOperationInline,
    resetWizard
  } = useWizardViewModel({
    cells: appVm.cells,
    assemblies: appVm.assemblies,
    groups: appVm.groups,
    operations: appVm.operations,
    showToast: appVm.showToast,
    setCurrentStep: appVm.setCurrentStep,
    refreshData: combinedRefreshData,
    setLoading: appVm.setLoading,
    dbName: appVm.dbConfig?.database || 'NexTrace_CD6'
  });

  const mappingVm = useMappingWizardViewModel();
  const [isQuerySidebarOpen, setIsQuerySidebarOpen] = React.useState(false);

  const mappingRows = appVm.mappingOp
    ? (mappingVm.schemaVariants.length > 0
        ? computeMappingRowsFromVariants(mappingVm.schemaVariants, mappingVm.selectedVariantId, appVm.mappingOp)
        : (mappingVm.lastRecord ? computeMappingRows(mappingVm.lastRecord, appVm.mappingOp) : []))
    : [];

  const handleAddCellInlineRef = useRef(handleAddCellInline);
  const handleAddAssemblyInlineRef = useRef(handleAddAssemblyInline);
  const handleUpdateAssemblyInlineRef = useRef(handleUpdateAssemblyInline);
  const handleAddGroupInlineRef = useRef(handleAddGroupInline);
  const handleAddOperationInlineRef = useRef(handleAddOperationInline);
  const handleCommitRef = useRef(handleCommit);

  useEffect(() => {
    handleAddCellInlineRef.current = handleAddCellInline;
    handleAddAssemblyInlineRef.current = handleAddAssemblyInline;
    handleUpdateAssemblyInlineRef.current = handleUpdateAssemblyInline;
    handleAddGroupInlineRef.current = handleAddGroupInline;
    handleAddOperationInlineRef.current = handleAddOperationInline;
    handleCommitRef.current = handleCommit;
  }, [handleAddCellInline, handleAddAssemblyInline, handleUpdateAssemblyInline, handleAddGroupInline, handleAddOperationInline, handleCommit]);

  useEffect(() => {
    if (appVm.mappingStep !== null && appVm.dbConfig) {
      mappingVm.fetchDatabases(appVm.dbConfig);
    }
  }, [appVm.mappingStep, appVm.dbConfig]);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    query: string;
    onConfirm: () => void | Promise<void>;
    onCancel?: () => void;
  } | null>(null);

  const { account, isInitializing, justSignedIn, avatarUrl, clearJustSignedIn, logout } = useAuth();
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    if (!isInitializing && account) {
      setIsAuthenticated(true);
    }
  }, [isInitializing, account]);

  useEffect(() => {
    if (justSignedIn) {
      const t = setTimeout(clearJustSignedIn, 2200);
      return () => clearTimeout(t);
    }
  }, [justSignedIn, clearJustSignedIn]);

  const [showConfetti, setShowConfetti] = useState(false);
  const [quickCreateMode, setQuickCreateMode] = useState<'cell' | 'component' | null>(null);
  const [quickQueryOpen, setQuickQueryOpen] = useState(false);
  const [stringReadOpen, setStringReadOpen] = useState(false);
  const [lookIdOpen, setLookIdOpen] = useState(false);
  const [blockingAnalyzerOpen, setBlockingAnalyzerOpen] = useState(false);
  const taskTray = useTaskTray();
  const drainManager = useDrainManager(activeDb, taskTray, appVm.showToast);
  const wizard = useWizardSessions(taskTray, activeDb);
  const [drainMappingId, setDrainMappingId] = useState<string | null>(null);
  const [structureTimelineOp, setStructureTimelineOp] = useState<string | null>(null);
  const [structureTimelineMinimized, setStructureTimelineMinimized] = useState(false);
  const [structureTimelineMappingId, setStructureTimelineMappingId] = useState<string | null>(null);
  const loadStationsRef = useRef<(() => void) | null>(null);
  const [showCodePreview, setShowCodePreview] = useState(true);

  const [mappingEditGroupId, setMappingEditGroupId] = useState<number | null>(null);
  const [mappingEditOp, setMappingEditOp] = useState<LineOperation | null>(null);
  const mappingEditVm = useMappingEditViewModel({ showToast: appVm.showToast });

  useEffect(() => {
    if (mappingEditGroupId !== null) {
      mappingEditVm.loadRows(mappingEditGroupId, activeDb);
    }
  }, [mappingEditGroupId, activeDb]);

  const onRecreateFromScratch = async (op: LineOperation) => {
    mappingVm.resetMappingWizard();
    appVm.setMappingOp(op);
    appVm.setIsEditingMapping(true);
    appVm.setMappingStep(1);
    try {
      const headers = await ApiService.getMappingHeadersForGroup(op.id_GROUP);
      mappingVm.setCurrentHeaders(headers);
    } catch {
      // non-critical — comparison will show empty left column
    }
    appVm.showToast('Starting mapping edit...', 'info');
  };


  const fabActions: FABAction[] = [
    {
      id: 'new-cell',
      label: 'New Cell',
      icon: <Layers className="w-5 h-5 text-white" />,
      onClick: () => setQuickCreateMode('cell'),
      color: '#0284C7',
    },
    {
      id: 'new-component',
      label: 'New Component',
      icon: <Cpu className="w-5 h-5 text-white" />,
      onClick: () => setQuickCreateMode('component'),
      color: '#4F46E5',
    },
    {
      id: 'quick-query',
      label: 'Quick Query',
      icon: <Terminal className="w-5 h-5 text-white" />,
      onClick: () => setQuickQueryOpen(true),
      color: '#0891B2',
    },
    {
      id: 'string-read',
      label: 'String Read',
      icon: <FileSearch className="w-5 h-5 text-white" />,
      onClick: () => setStringReadOpen(true),
      color: '#0F766E',
    },
    {
      id: 'look-id',
      label: 'Look ID',
      icon: <IdCard className="w-5 h-5 text-white" />,
      onClick: () => setLookIdOpen(true),
      color: '#2563EB',
    },
    {
      id: 'blocking-analyzer',
      label: 'SQL Blocking Analyzer',
      icon: <ShieldAlert className="w-5 h-5 text-white" />,
      onClick: () => setBlockingAnalyzerOpen(true),
      color: '#DC2626',
    },
    {
      id: 'confetti',
      label: 'Celebrate!',
      icon: <PartyPopper className="w-5 h-5 text-white" />,
      onClick: () => setShowConfetti(true),
      color: '#7C3AED',
    },
  ];

  // Audit Cache States to preserve comparisons across view changes
  const [cachedAuditResult, setCachedAuditResult] = useState<AuditComparisonResult | null>(null);
  const [cachedRelations, setCachedRelations] = useState<Record<string, string>>({});
  const [cachedAuditLoadedDb, setCachedAuditLoadedDb] = useState<string>('');

  const handleCompleteWizard = () => {
    resetWizard();
    appVm.setCurrentStep(null);
    appVm.showToast('Hierarchy configuration successfully completed!', 'success');
  };

  const renderModalHighlightedSql = (text: string) => {
    const lines = text.split('\n');
    return lines.map((line, lineIndex) => {
      let codePart = line;
      let commentPart = '';
      const commentIndex = line.indexOf('--');
      if (commentIndex !== -1) {
        codePart = line.substring(0, commentIndex);
        commentPart = line.substring(commentIndex);
      }

      const tokenRegex = /(\'\'|\'[^\']*\'|@[a-zA-Z0-9_]+|\b(?:SELECT|INSERT|INTO|VALUES|DECLARE|INT|SCOPE_IDENTITY|TOP|FROM|WHERE|NULL)\b)/gi;
      const parts = codePart.split(tokenRegex);

      return (
        <div key={lineIndex} className="min-h-[1.2rem]">
          {parts.map((part, partIndex) => {
            if (!part) return null;
            const lowerPart = part.toLowerCase();

            if (part.startsWith("'") && part.endsWith("'")) {
              return <span key={partIndex} className="text-rose-600">{part}</span>;
            }
            if (part.startsWith("@")) {
              return <span key={partIndex} className="text-sky-600">{part}</span>;
            }
            if (['select', 'insert', 'into', 'values', 'declare', 'int', 'top', 'from', 'where'].includes(lowerPart)) {
              return <span key={partIndex} className="text-sky-600 font-bold">{part}</span>;
            }
            if (lowerPart === 'scope_identity') {
              return <span key={partIndex} className="text-fuchsia-600">{part}</span>;
            }
            if (lowerPart === 'null') {
              return <span key={partIndex} className="text-sky-600 font-bold">{part}</span>;
            }
            return <span key={partIndex} className="text-slate-600">{part}</span>;
          })}
          {commentPart && <span className="text-emerald-600 italic">{commentPart}</span>}
        </div>
      );
    });
  };

  if (isInitializing) {
    return null; // splash instantáneo mientras MSAL restaura la sesión desde sessionStorage
  }

  if (!isAuthenticated) {
    return <IntroLoginView onLogin={() => setIsAuthenticated(true)} />;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3, ease: [0.2, 0.85, 0.25, 1] }}
      className="h-dvh overflow-hidden bg-[#F9FAFB] dark:bg-slate-950 flex flex-row font-sans select-none antialiased transition-colors"
    >
      {/* ── Persistent full-height sidebar ── */}
      <nav className="sidebar-main hidden lg:flex flex-col w-15 border-r py-4 items-center gap-1 shrink-0 z-50">
        {/* Brand icon */}
        <button
          type="button"
          onClick={() => {
            if (appVm.currentStep !== null) handleCloseWizard();
            else window.location.reload();
          }}
          className="brand-icon w-10 h-10 bg-sky-600 rounded-2xl flex items-center justify-center shadow-md mb-3 cursor-pointer hover:bg-sky-500 transition-colors shrink-0"
        >
          <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </button>

        <AppSidebarItem icon={<Layers className="w-5 h-5" />} label="Monitor" active={appVm.activeView === 'dashboard' && appVm.currentStep === null} onClick={() => appVm.setActiveView('dashboard')} />
        {appVm.visibleViews.includes('trace_analyzer') && <AppSidebarItem icon={<FileSpreadsheet className="w-5 h-5" />} label="Report" active={appVm.activeView === 'trace_analyzer'} onClick={() => appVm.setActiveView('trace_analyzer')} />}
        {appVm.visibleViews.includes('audit') && <AppSidebarItem icon={<ClipboardCheck className="w-5 h-5" />} label="Audit" active={appVm.activeView === 'audit'} onClick={() => appVm.setActiveView('audit')} />}
        {appVm.visibleViews.includes('trace_input') && <AppSidebarItem icon={<FilePen className="w-5 h-5" />} label="TraceInput" active={appVm.activeView === 'trace_input'} onClick={() => appVm.setActiveView('trace_input')} />}
        {appVm.visibleViews.includes('workflow') && <AppSidebarItem icon={<GitBranch className="w-5 h-5" />} label="Workflow" active={appVm.activeView === 'workflow'} onClick={() => appVm.setActiveView('workflow')} />}
        {appVm.visibleViews.includes('area_flow') && <AppSidebarItem icon={<Network className="w-5 h-5" />} label="Area Flow" active={appVm.activeView === 'area_flow'} onClick={() => appVm.setActiveView('area_flow')} />}
        {appVm.visibleViews.includes('trace_audit') && <AppSidebarItem icon={<DatabaseZap className="w-5 h-5 text-slate-300" />} label="Trace Audit" active={appVm.activeView === 'trace_audit'} onClick={() => appVm.setActiveView('trace_audit')} />}

        <div className="flex-1" />

        <AppSidebarItem icon={<SlidersHorizontal className="w-5 h-5" />} label="DB Settings" active={appVm.activeView === 'settings'} onClick={() => appVm.setActiveView('settings')} />
        <AppSidebarItem icon={<HelpCircle className="w-5 h-5" />} label="Help" active={false} />
      </nav>

      {/* ── Main content column ── */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

      {/* Top Navigation Header */}
      <Header
        currentStep={appVm.currentStep}
        setStep={(step) => {
          if (appVm.currentStep !== null) {
            handleWizardChange({ currentStep: step });
          }
        }}
        onClose={appVm.currentStep !== null ? handleCloseWizard : () => window.location.reload()}
        activeView={appVm.activeView}
        setActiveView={appVm.setActiveView}
        userRole={appVm.userRole}
        dbConfig={appVm.dbConfig}
        onSwitchDatabase={handleUnifiedSwitchDatabase}
        userDisplayName={account?.name || account?.username || 'Usuario'}
        avatarUrl={avatarUrl}
        onLogout={async () => {
          await logout();
          setIsAuthenticated(false);
        }}
        visibleViews={appVm.visibleViews}
        onToggleView={appVm.toggleViewVisibility}
        indexHealthAlerts={indexHealthAlerts}
        onRequestIndexHealthAction={handleIndexHealthAction}
      />

      {/* Frame Screen Routing based on state */}
      <div className="flex-1 flex flex-col lg:flex-row w-full overflow-hidden bg-[#F9FAFB] dark:bg-slate-950 transition-colors">
        
        <AnimatePresence mode="wait">
          {appVm.currentStep === null && appVm.mappingStep !== null && appVm.mappingOp ? (

            /* ---- MAPPING WIZARD SPLIT SCREEN ---- */
            <motion.div
              key="mapping_wizard"
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -30 }}
              className="flex-1 flex flex-col lg:flex-row w-full overflow-hidden"
            >
              {/* Left panel: wizard steps */}
              <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">

                <header className="px-6 md:px-10 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="flex items-center gap-2">
                    <Database className="w-5 h-5 text-sky-600 animate-pulse" />
                    <div>
                      <h2 className="text-xs font-black text-slate-800 dark:text-white tracking-tight">Station Mapping Wizard</h2>
                      <p className="text-[9px] text-slate-400 font-extrabold uppercase mt-0.5 tracking-wider">
                        Step {appVm.mappingStep} of {appVm.isEditingMapping ? 4 : 3} — {
                          appVm.mappingStep === 1 ? 'Information Validation' :
                          appVm.mappingStep === 2 ? 'Schema Identification' :
                          appVm.mappingStep === 3 ? 'Header Mapping' :
                          'Comparison and Confirmation'
                        }
                      </p>
                    </div>
                  </div>

                  {/* Toggle Sidebar Button */}
                  <button
                    onClick={() => setIsQuerySidebarOpen(!isQuerySidebarOpen)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border cursor-pointer active:scale-95 shadow-xs ${
                      isQuerySidebarOpen
                        ? 'bg-sky-500 hover:bg-sky-600 text-white border-transparent'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isQuerySidebarOpen ? 'Hide query' : 'View query'}
                  </button>
                </header>

                <div className="flex-1 overflow-y-auto p-6 md:p-10">
                  <MappingWizardView
                    step={appVm.mappingStep}
                    op={appVm.mappingOp}
                    groups={appVm.groups}
                    mappingDb={mappingVm.mappingDb}
                    availableDatabases={mappingVm.availableDatabases}
                    loadingDatabases={mappingVm.loadingDatabases}
                    onSelectDb={mappingVm.setMappingDb}
                    lastRecord={mappingVm.lastRecord}
                    loadingRecord={mappingVm.loadingRecord}
                    recordError={mappingVm.recordError}
                    schemaVariants={mappingVm.schemaVariants}
                    selectedVariantId={mappingVm.selectedVariantId}
                    onSelectVariant={mappingVm.selectVariant}
                    mappingRows={mappingRows}
                    editableRows={mappingVm.editableRows}
                    onEditRow={mappingVm.updateEditableRow}
                    insertSql={appVm.mappingStep === 3 ? generateInsertSQL(mappingVm.editableRows, activeDb) : undefined}
                    isEditing={appVm.isEditingMapping}
                    currentHeaders={mappingVm.currentHeaders}
                    credentials={mappingVm.credentials}
                    onCredentialChange={mappingVm.setCredentialField}
                    assemblyList={mappingVm.assemblyList}
                  />
                </div>

                <footer className="px-6 md:px-12 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
                  <button
                    onClick={() => {
                      if (window.confirm('Cancel mapping? Unsaved changes will be lost.')) {
                        appVm.setMappingStep(null);
                        appVm.setMappingOp(null);
                        appVm.setIsEditingMapping(false);
                        mappingVm.resetMappingWizard();
                      }
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600 transition-colors py-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" /> Cancel
                  </button>

                  {appVm.mappingStep === 1 && (
                    <button
                      disabled={!mappingVm.mappingDb}
                      onClick={() => {
                        appVm.setMappingStep(2);
                        mappingVm.fetchLastRecord(mappingVm.mappingDb, appVm.mappingOp.StationID);
                      }}
                      className="bg-slate-900 dark:bg-sky-600 text-white hover:bg-sky-600 dark:hover:bg-sky-700 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer"
                    >
                      Continue →
                    </button>
                  )}

                  {appVm.mappingStep === 2 && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => appVm.setMappingStep(1)}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 rounded-xl transition-all active:scale-95 shadow-xs cursor-pointer"
                      >
                        Back Step
                      </button>
                      <button
                        disabled={mappingVm.loadingRecord || !!mappingVm.recordError || !mappingVm.lastRecord?.row}
                        onClick={() => {
                          mappingVm.initEditableRows(mappingRows);
                          mappingVm.fetchAssemblies();
                          appVm.setMappingStep(3);
                        }}
                        className="bg-slate-900 dark:bg-sky-600 text-white hover:bg-sky-600 dark:hover:bg-sky-700 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer"
                      >
                        Continue →
                      </button>
                    </div>
                  )}

                  {appVm.mappingStep === 3 && !appVm.isEditingMapping && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => appVm.setMappingStep(2)}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 rounded-xl transition-all active:scale-95 shadow-xs cursor-pointer"
                      >
                        Back Step
                      </button>
                      <button
                        disabled={mappingVm.editableRows.length === 0 || mappingVm.savingMap}
                        onClick={() => {
                          const sql = generateInsertSQL(mappingVm.editableRows, activeDb);
                          setConfirmModal({
                            isOpen: true,
                            query: sql,
                            onConfirm: async () => {
                              await mappingVm.saveMapping(mappingVm.editableRows, activeDb);
                              await appVm.refreshMappedGroupIds();
                              appVm.showToast(`${mappingVm.editableRows.length} headers mapped successfully.`, 'success');
                              appVm.setMappingStep(null);
                              appVm.setMappingOp(null);
                              mappingVm.resetMappingWizard();
                            },
                          });
                        }}
                        className="bg-sky-600 hover:bg-sky-700 text-white px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Execute Mapping
                      </button>
                    </div>
                  )}

                  {appVm.mappingStep === 3 && appVm.isEditingMapping && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => appVm.setMappingStep(2)}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 rounded-xl transition-all active:scale-95 shadow-xs cursor-pointer"
                      >
                        Back Step
                      </button>
                      <button
                        disabled={mappingVm.editableRows.length === 0}
                        onClick={() => appVm.setMappingStep(4)}
                        className="bg-slate-900 dark:bg-sky-600 text-white hover:bg-sky-600 dark:hover:bg-sky-700 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer"
                      >
                        Continue →
                      </button>
                    </div>
                  )}

                  {appVm.mappingStep === 4 && appVm.isEditingMapping && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => appVm.setMappingStep(3)}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 rounded-xl transition-all active:scale-95 shadow-xs cursor-pointer"
                      >
                        Back Step
                      </button>
                      <button
                        disabled={!mappingVm.credentials.username || !mappingVm.credentials.password || mappingVm.savingMap}
                        onClick={() => {
                          const op = appVm.mappingOp!;
                          const deleteSql = `DELETE FROM [${activeDb}].[dbo].[TA_LINE_OPERATION_MAP]\nWHERE [id_GROUP] = ${op.id_GROUP};`;
                          const insertSql = generateInsertSQL(mappingVm.editableRows, activeDb);
                          const combinedSql = `-- PASO 1: Eliminar mapeo existente\n${deleteSql}\n\n-- PASO 2: Insertar nuevo mapeo\n${insertSql}`;
                          setConfirmModal({
                            isOpen: true,
                            query: combinedSql,
                            onConfirm: async () => {
                              await mappingVm.deleteMappingGroup(op.id_GROUP, activeDb);
                              await mappingVm.saveMapping(mappingVm.editableRows, activeDb);
                              await appVm.refreshMappedGroupIds();
                              appVm.showToast(`Mapping updated: ${mappingVm.editableRows.length} headers inserted for id_GROUP ${op.id_GROUP}.`, 'success');
                              appVm.setMappingStep(null);
                              appVm.setMappingOp(null);
                              appVm.setIsEditingMapping(false);
                              mappingVm.resetMappingWizard();
                            },
                          });
                        }}
                        className="bg-rose-600 hover:bg-rose-700 text-white px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 cursor-pointer flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Confirm Edit
                      </button>
                    </div>
                  )}
                </footer>

              </div>

              {/* Right panel: station context preview (hidden by default) */}
              {isQuerySidebarOpen && (
                <div className="w-full lg:w-105 shrink-0 bg-[#0B1329] flex flex-col p-8 gap-6 border-l border-slate-800 overflow-y-auto">
                  <div>
                    <p className="text-[9px] font-extrabold uppercase tracking-widest text-slate-500">Selected station</p>
                    <h3 className="text-base font-black text-white mt-1">{appVm.mappingOp.StationName}</h3>
                    <span className="font-mono font-bold text-sky-400 text-xs">{appVm.mappingOp.StationID}</span>
                  </div>

                  <div className="h-px bg-slate-800" />

                  {appVm.mappingStep !== 3 && appVm.mappingStep !== 2 && (
                    <div className="bg-[#0f172a] text-white rounded-3xl p-4 font-mono text-[10px] leading-relaxed shadow-md border border-slate-800">
                      <span className="text-sky-400 font-bold block border-b border-slate-800 pb-1.5 mb-2 uppercase text-[9px] tracking-widest">
                        Executed SQL Query
                      </span>
                      <div className="overflow-x-auto text-slate-300 whitespace-pre-wrap break-all custom-scrollbar">
                        {renderModalHighlightedSql(
                          `SELECT * FROM [${activeDb}].[dbo]\n             .[TA_LINE_OPERATION]\nWHERE [StationID] = '${appVm.mappingOp.StationID}';`
                        )}
                      </div>
                    </div>
                  )}

                  {appVm.mappingStep === 2 && (
                    <div className="space-y-3">
                      <div className="bg-[#0f172a] text-white rounded-3xl p-4 font-mono text-[10px] leading-relaxed shadow-md border border-slate-800">
                        <span className="text-sky-400 font-bold block border-b border-slate-800 pb-1.5 mb-2 uppercase text-[9px] tracking-widest">
                          Last Record
                        </span>
                        <div className="overflow-x-auto text-slate-300 whitespace-pre-wrap break-all custom-scrollbar">
                          {renderModalHighlightedSql(
                            `SELECT TOP 1 *\nFROM [${mappingVm.mappingDb}].[dbo]\n     .[${mappingVm.lastRecord?.table_name ?? '_status_backup'}]\nWITH (NOLOCK)\nWHERE [StationID] = '${appVm.mappingOp.StationID}'\n  AND [Status] = '9999'\nORDER BY [ID] DESC;`
                          )}
                        </div>
                      </div>
                      <div className="bg-[#0f172a] text-white rounded-3xl p-4 font-mono text-[10px] leading-relaxed shadow-md border border-slate-800">
                        <span className="text-amber-400 font-bold block border-b border-slate-800 pb-1.5 mb-2 uppercase text-[9px] tracking-widest">
                          Schema Detection
                        </span>
                        <div className="overflow-x-auto text-slate-300 whitespace-pre-wrap break-all custom-scrollbar">
                          {renderModalHighlightedSql(
                            `SELECT TOP 2000 *\nFROM [${mappingVm.mappingDb}].[dbo]\n     .[${mappingVm.lastRecord?.table_name ?? '_status_backup'}]\nWITH (NOLOCK)\nWHERE [StationID] = '${appVm.mappingOp.StationID}'\n  AND [Status] = '9999'\nORDER BY [ID] DESC;\n-- Agrupación por firma de Name{{N}}\n-- ejecutada en Python`
                          )}
                        </div>
                        {mappingVm.schemaVariants.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-slate-800">
                            <span className="text-[9px] text-slate-500 uppercase tracking-widest font-bold">
                              {mappingVm.schemaVariants.length} variant{mappingVm.schemaVariants.length !== 1 ? 's' : ''} detected
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {mappingVm.mappingDb && (
                    <div className="bg-emerald-950/30 border border-emerald-900/40 rounded-2xl p-4 text-xs">
                      <p className="text-[9px] font-extrabold uppercase tracking-widest text-emerald-600 mb-1">Extraction database</p>
                      <p className="font-mono font-bold text-emerald-400">{mappingVm.mappingDb}</p>
                    </div>
                  )}

                  {appVm.mappingStep === 2 && mappingVm.lastRecord && (
                    <div className="bg-sky-950/30 border border-sky-900/40 rounded-2xl p-4 text-xs">
                      <p className="text-[9px] font-extrabold uppercase tracking-widest text-sky-500 mb-1">Source table</p>
                      <p className="font-mono font-bold text-sky-300">[{mappingVm.lastRecord.table_name}]</p>
                      <p className="text-[9px] text-slate-500 mt-1">{mappingVm.lastRecord.columns.length} columns found</p>
                    </div>
                  )}

                  {appVm.mappingStep === 3 && (
                    <div className="bg-sky-950/30 border border-sky-900/40 rounded-2xl p-4 text-xs space-y-3">
                      <div>
                        <p className="text-[9px] font-extrabold uppercase tracking-widest text-sky-500 mb-1">Destination table</p>
                        <p className="font-mono font-bold text-sky-300">[TA_LINE_OPERATION_MAP]</p>
                      </div>
                      <div className="h-px bg-sky-900/40" />
                      <div className="flex items-center justify-between">
                        <p className="text-[9px] font-extrabold uppercase tracking-widest text-slate-500">Rows to insert</p>
                        <span className="font-mono font-black text-sky-400 text-sm">{mappingRows.length}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <p className="text-[9px] font-extrabold uppercase tracking-widest text-slate-500">id_GROUP</p>
                        <span className="font-mono font-bold text-slate-300">{appVm.mappingOp.StationOP}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

            </motion.div>

          ) : null}

          {appVm.currentStep === null && !appVm.mappingStep ? (

            appVm.activeView === 'dashboard' ? (
              /* ---- DASHBOARD VIEW (Pantalla 1) ---- */
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col lg:flex-row w-full overflow-hidden"
              >
                <DashboardView
                  cells={appVm.cells}
                  groups={appVm.groups}
                  assemblies={appVm.assemblies}
                  operations={appVm.operations}
                  onDeleteOperation={appVm.handleDeleteOperation}
                  onStartWizard={() => {
                    resetWizard();
                    appVm.setCurrentStep(1);
                    appVm.showToast('Initializing NexTrace split-screen wizard...', 'info');
                  }}
                  onStartMapping={(op) => {
                    mappingVm.resetMappingWizard();
                    appVm.setMappingOp(op);
                    appVm.setIsEditingMapping(false);
                    appVm.setMappingStep(1);
                    appVm.showToast('Starting Mapping Wizard...', 'info');
                  }}
                  onEditMapping={(op) => {
                    setMappingEditOp(op);
                    setMappingEditGroupId(op.id_GROUP);
                  }}
                  onToast={appVm.showToast}
                  userRole={appVm.userRole}
                  dbName={activeDb}
                  mappedGroupIds={appVm.mappedGroupIds}
                  onRunParse={(op) => drainManager.requestStart(op.StationOP, op.StationName)}
                  onViewBufferRecords={() => appVm.setActiveView('trace_audit')}
                  onUpdateStationFields={async (op, data) => {
                    await updateStationFieldsUseCase.execute(op.ID, data);
                    await appVm.refreshData();
                  }}
                  onUpdateGroupAssembly={async (groupId, assemblyName) => {
                    await updateGroupAssemblyUseCase.execute(groupId, assemblyName);
                    await combinedRefreshData();
                  }}
                  onUpdateGroupAsmFlag={async (groupId, value) => {
                    await updateGroupAsmFlagUseCase.execute(groupId, value);
                    await combinedRefreshData();
                  }}
                />
              </motion.div>
            ) : appVm.activeView === 'trace_analyzer' ? (
              /* ---- TRACE INPUT ANALYZER VIEW ---- */
              <motion.div
                key="trace_analyzer"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <TraceInputAnalizer
                  cells={appVm.cells}
                  groups={appVm.groups}
                  assemblies={appVm.assemblies}
                  operations={appVm.operations}
                  onToast={appVm.showToast}
                  refreshData={appVm.refreshData}
                  onAddCell={handleAddCellInline}
                  onAddAssembly={handleAddAssemblyInline}
                  onAddGroup={handleAddGroupInline}
                  onAddOperation={handleAddOperationInline}
                  dbName={activeDb}
                />
              </motion.div>
            ) : appVm.activeView === 'trace_input' ? (
              /* ---- TRACE INPUT WIZARD VIEW ---- */
              <motion.div
                key="trace_input"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <TraceInputView
                  onToast={appVm.showToast}
                />
              </motion.div>
            ) : appVm.activeView === 'audit' ? (
              /* ---- AUDIT VIEW ---- */
              <motion.div
                key="audit"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <AuditView
                  onToast={appVm.showToast}
                  dbName={activeDb}
                  setActiveView={appVm.setActiveView}
                  cachedAuditResult={cachedAuditResult}
                  setCachedAuditResult={setCachedAuditResult}
                  cachedRelations={cachedRelations}
                  setCachedRelations={setCachedRelations}
                  cachedAuditLoadedDb={cachedAuditLoadedDb}
                  setCachedAuditLoadedDb={setCachedAuditLoadedDb}
                />
              </motion.div>
            ) : appVm.activeView === 'trace_audit' ? (
              /* ---- TRACE AUDIT VIEW ---- */
              <motion.div
                key="trace_audit"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <TraceAuditView
                  onToast={appVm.showToast}
                  dbName={activeDb}
                  onRunParse={(op, stationId, dateRange) => drainManager.requestStart(op, stationId || `OP ${op}`, dateRange)}
                  onOpenStructureTimeline={(op) => { setStructureTimelineOp(op); setStructureTimelineMinimized(false); setStructureTimelineMappingId(null); }}
                  drains={drainManager.drains}
                  taskTray={taskTray}
                  openWizard={wizard.openWizard}
                  registerLoadStations={(fn) => { loadStationsRef.current = fn; }}
                  onConfirmSql={(query, onConfirm) => setConfirmModal({ isOpen: true, query, onConfirm })}
                />
              </motion.div>
            ) : appVm.activeView === 'workflow' ? (
              /* ---- WORKFLOW EDITOR VIEW ---- */
              <motion.div
                key="workflow"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <WorkflowView
                  cells={appVm.cells}
                  groups={appVm.groups}
                  operations={appVm.operations}
                  assemblies={appVm.assemblies}
                  onToast={appVm.showToast}
                  dbConfig={appVm.dbConfig}
                  initialProjectId={appVm.pendingWorkflowProjectId}
                  onConsumeInitialProjectId={() => appVm.setPendingWorkflowProjectId(null)}
                />
              </motion.div>
            ) : appVm.activeView === 'area_flow' ? (
              /* ---- AREA FLOW VIEW ---- */
              <motion.div
                key="area_flow"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <AreaFlowView
                  onOpenWorkflow={(workflowProjectId) => {
                    appVm.setPendingWorkflowProjectId(workflowProjectId);
                    appVm.setActiveView('workflow');
                  }}
                  onToast={appVm.showToast}
                />
              </motion.div>
            ) : appVm.activeView === 'lookup_tool' ? (
              /* ---- LOOKUP TOOL VIEW ---- */
              <motion.div
                key="lookup_tool"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <LookupToolView dbName={activeDb} onToast={appVm.showToast} />
              </motion.div>
            ) : (
              /* ---- CONNECTION SETTINGS VIEW (Pantalla 3) ---- */
              <motion.div
                key="settings"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="flex-1 flex flex-col w-full overflow-hidden"
              >
                <SettingsView
                  dbConfig={appVm.dbConfig}
                  setDbConfig={appVm.setDbConfig}
                  userRole={appVm.userRole}
                  onToast={appVm.showToast}
                />
              </motion.div>
            )

          ) : null}

          {appVm.currentStep !== null ? (

            /* ---- DUAL SCREEN SPLIT VIEW (WIZARD + CODE PREVIEW) (Pantalla 2) ---- */
            <motion.div
              key="wizard_split"
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -30 }}
              className="flex-1 flex flex-col lg:flex-row w-full overflow-hidden"
            >
              
              {/* Left Side: Wizard Stepper & Dynamic forms (Section 3.1 compliance) */}
              <div className="flex-1 flex flex-col min-w-0 bg-white border-r border-slate-200 overflow-hidden shadow-xs">
                
                <header className="px-6 md:px-10 py-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-5/50">
                  <div className="flex items-center gap-2">
                    <Database className="w-5 h-5 text-sky-600 animate-pulse" />
                    <div>
                      <h2 className="text-xs font-black text-slate-800 tracking-tight">Structured Data Provisioning Wizard</h2>
                      <p className="text-[9px] text-slate-400 font-extrabold uppercase mt-0.5 tracking-wider">Step {wizardState.currentStep} of 4: Hierarchy Provisioning</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowCodePreview(!showCodePreview)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:border-slate-350 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-755 text-[10px] font-extrabold text-slate-655 dark:text-slate-200 transition-all active:scale-95 shadow-xs cursor-pointer"
                  >
                    {showCodePreview ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide SQL Preview</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show SQL Preview</span>
                      </>
                    )}
                  </button>
                </header>

                <div className="flex-1 overflow-y-auto p-6 md:p-10 space-y-6">
                  <WizardView
                    state={wizardState}
                    onChange={handleWizardChange}
                    onToast={appVm.showToast}
                    cells={appVm.cells}
                    groups={appVm.groups}
                    assemblies={appVm.assemblies}
                    operations={appVm.operations}
                    dbName={activeDb}
                    onAddCell={async (name) => {
                      return new Promise((resolve, reject) => {
                        const sql = `INSERT INTO [${activeDb}].[dbo].[TA_LINE_CELL]\n(\n       [NAME]\n)\nVALUES\n(\n       '${name.replace(/'/g, "''")}'\n);`;
                        setConfirmModal({
                          isOpen: true,
                          query: sql,
                          onConfirm: async () => {
                            try {
                              const res = await handleAddCellInlineRef.current(name);
                              resolve(res);
                            } catch (e) {
                              reject(e);
                              throw e;
                            }
                          },
                          onCancel: () => {
                            reject(new Error("Transaction aborted by user."));
                          }
                        });
                      });
                    }}
                    onAddAssembly={async (def) => {
                      return new Promise((resolve, reject) => {
                        const parentStr = def.Parent ? `'${def.Parent.replace(/'/g, "''")}'` : 'NULL';
                        const sql = `INSERT INTO [${activeDb}].[dbo].[TA_ASSEMBLY_DEF]\n(\n       [Name]\n      ,[Description]\n      ,[Parent]\n      ,[MainSerial]\n      ,[SerialLength]\n)\nVALUES\n(\n       '${def.Name.replace(/'/g, "''")}'\n      ,'${def.Description.replace(/'/g, "''")}'\n      ,${parentStr}\n      ,${def.MainSerial}\n      ,${def.SerialLength !== null ? def.SerialLength : 'NULL'}\n);`;
                        setConfirmModal({
                          isOpen: true,
                          query: sql,
                          onConfirm: async () => {
                            try {
                              const res = await handleAddAssemblyInlineRef.current(def);
                              await mappingVm.fetchAssemblies();
                              resolve(res);
                            } catch (e) {
                              reject(e);
                              throw e;
                            }
                          },
                          onCancel: () => {
                            reject(new Error("Transaction aborted by user."));
                          }
                        });
                      });
                    }}
                    onAddGroup={async (def) => {
                      return new Promise((resolve, reject) => {
                        const sql = `INSERT INTO [${activeDb}].[dbo].[TA_LINE_GROUP]\n(\n       [id_CELL]\n      ,[OP]\n      ,[Description]\n      ,[AssemblyName]\n      ,[isAsmOP_or_FTC]\n      ,[Force_UTT_Check]\n      ,[Force_EmptySerials]\n      ,[PLC_PassValue]\n)\nVALUES\n(\n       ${def.id_CELL}\n      ,${def.OP}\n      ,'${def.Description.replace(/'/g, "''")}'\n      ,'${def.AssemblyName.replace(/'/g, "''")}'\n      ,${def.isAsmOP_or_FTC}\n      ,${def.Force_UTT_Check}\n      ,${def.Force_EmptySerials}\n      ,'${def.PLC_PassValue.replace(/'/g, "''")}'\n);`;
                        setConfirmModal({
                          isOpen: true,
                          query: sql,
                          onConfirm: async () => {
                            try {
                              const res = await handleAddGroupInlineRef.current(def);
                              resolve(res);
                            } catch (e) {
                              reject(e);
                              throw e;
                            }
                          },
                          onCancel: () => {
                            reject(new Error("Transaction aborted by user."));
                          }
                        });
                      });
                    }}
                    onAddOperation={async (def) => {
                      return new Promise((resolve, reject) => {
                        const sql = `INSERT INTO [${activeDb}].[dbo].[TA_LINE_OPERATION]  (\n     [id_GROUP]\n    ,[StationOP]\n    ,[StationID]\n    ,[StationName]\n    ,[Deleted]\n    ,[Complex_FTQ]\n    ,[FTQ_DATA_Result]\n    ,[FTQ_DATA_UTT]\n    ,[DoNotMove])\nVALUES(\n     ${def.id_GROUP}\n    ,${def.StationOP}                                       -- Numero de identificacion op\n    ,'${def.StationID.replace(/'/g, "''")}'                              -- StationID\n    ,'${def.StationName.replace(/'/g, "''")}'  -- StationName\n    ,0                           -- \n    ,${def.Complex_FTQ}                           -- \n    ,${def.FTQ_DATA_Result !== null ? def.FTQ_DATA_Result : 'NULL'}                        -- \n    ,${def.FTQ_DATA_UTT !== null ? def.FTQ_DATA_UTT : 'NULL'}                        -- \n    ,${def.DoNotMove}\n);`;
                        setConfirmModal({
                          isOpen: true,
                          query: sql,
                          onConfirm: async () => {
                            try {
                              await handleAddOperationInlineRef.current(def);
                              resolve();
                              appVm.setCurrentStep(null);
                              appVm.showToast(`Station "${def.StationID.toUpperCase()}" successfully registered in production database.`, 'success');
                            } catch (e) {
                              reject(e);
                              throw e;
                            }
                          },
                          onCancel: () => {
                            reject(new Error("Transaction aborted by user."));
                          }
                        });
                      });
                    }}
                  />
                </div>

                {/* Sticky Footer buttons styled with Slate / Indigo accents */}
                <footer className="px-6 md:px-12 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-4 shrink-0">
                  <button
                    onClick={handleCloseWizard}
                    className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600 transition-colors py-2"
                  >
                    <ArrowLeft className="w-4 h-4" /> Cancel Wizard
                  </button>

                  <div className="flex items-center gap-2">
                    {appVm.currentStep > 1 && (
                      <button
                        onClick={() => handlePrevStep(appVm.currentStep!)}
                        className="bg-white border border-slate-200 hover:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-600 rounded-xl transition-all active:scale-95 shadow-xs"
                      >
                        Back Step
                      </button>
                    )}

                    {appVm.currentStep < 5 ? (
                      <button
                        onClick={() => handleNextStep(appVm.currentStep!)}
                        className="bg-slate-900 text-white hover:bg-sky-600 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md"
                      >
                        Continue Step
                      </button>
                    ) : (
                      wizardState.machineEntries.every(m => m.committed) ? (
                        <button
                          onClick={handleCompleteWizard}
                          className="bg-emerald-600 text-white hover:bg-emerald-700 hover:shadow-lg hover:shadow-emerald-250 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 flex items-center gap-1.5"
                        >
                          Complete & Exit Wizard <Sparkles className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            const uncommitted = wizardState.machineEntries.filter(m => !m.committed);
                            const sql = uncommitted.map((m, i) => {
                              const grp = wizardState.groupEntries[wizardState.machineEntries.indexOf(m)];
                              const matchedGroup = appVm.groups.find(g => g.id === Number(grp?.selectedGroupId)) || { OP: parseInt(grp?.newGroupOP || '0') || 0 };
                              const stId = m.newStationID.trim().toUpperCase();
                              const stName = m.newStationName.trim();
                              const complexFtqVal = m.newStationComplexFtq ? 1 : 0;
                              const ftqResVal = m.newStationComplexFtq && m.newStationFtqRes ? 1 : 'NULL';
                              const ftqUttVal = m.newStationComplexFtq && m.newStationFtqUtt ? 0 : 'NULL';
                              const doNotMoveVal = m.newStationDoNotMove ? 1 : 0;
                              return `-- Machine ${i + 1}: ${stId}\nINSERT INTO [${activeDb}].[dbo].[TA_LINE_OPERATION] (\n     [id_GROUP],[StationOP],[StationID],[StationName],[Deleted],[Complex_FTQ],[FTQ_DATA_Result],[FTQ_DATA_UTT],[DoNotMove])\nVALUES(\n     ${grp?.selectedGroupId || '@group_id'}\n    ,${matchedGroup.OP || '@station_op'}\n    ,'${stId}'\n    ,'${stName}'\n    ,0\n    ,${complexFtqVal}\n    ,${ftqResVal}\n    ,${ftqUttVal}\n    ,${doNotMoveVal}\n);`;
                            }).join('\n\n');

                            setConfirmModal({
                              isOpen: true,
                              query: sql,
                              onConfirm: () => handleCommitRef.current()
                            });
                          }}
                          className="bg-sky-600 text-white hover:bg-sky-700 hover:shadow-lg hover:shadow-sky-200 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 flex items-center gap-1.5"
                        >
                          Execute in Database <Sparkles className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </footer>

              </div>

              {/* Right Side: Live SQL / JSON Compiled code visualizer (Section 3.2 compliance) */}
              {showCodePreview && (
                <CodePreview
                  state={wizardState}
                  showFlash={showCodeFlash}
                  cmdLogs={cmdLogs}
                  dbName={appVm.dbConfig?.database || 'NexTrace_CD6'}
                />
              )}
            </motion.div>

          ) : null}
        </AnimatePresence>

      </div>

      {/* Standard Animated Toasts */}
      <Toast notification={appVm.toast} />

      <DrainChoiceModal
        station={drainManager.choiceStation}
        suspended={drainManager.gateStation !== null || (drainMappingId !== null && wizard.wizardSessions.some(s => s.id === drainMappingId))}
        checkingGate={drainManager.checkingGate}
        drains={drainManager.drains}
        onChoose={drainManager.confirmChoice}
        onMapColumns={segment => {
          const station = drainManager.choiceStation;
          if (!station) return;
          setDrainMappingId(wizard.openWizard(String(station.op), undefined, {
            recordId: segment.sample_id, headers: segment.headers, recordCount: segment.record_count,
          }));
        }}
        onClose={drainManager.cancelChoice}
      />

      <RunParseModal
        isOpen={drainManager.gateStation !== null}
        stationOP={drainManager.gateStation?.op ?? 0}
        stationName={drainManager.gateStation?.name ?? ''}
        jobName={drainManager.gateStation ? `${drainManager.gateStation.dbName.replace(/_/g, ' ')} - Parse Results` : drainManager.jobName}
        queue={drainManager.gateStation?.queue}
        togglingJob={drainManager.togglingJob}
        onConfirm={drainManager.confirmDisableAndStart}
        onCancel={drainManager.cancelGate}
      />

      {structureTimelineOp && (
        <StructureTimelineModal
          stationOp={structureTimelineOp}
          dbName={activeDb}
          minimized={structureTimelineMinimized}
          suspended={structureTimelineMappingId !== null && wizard.wizardSessions.some(s => s.id === structureTimelineMappingId)}
          onMinimizeChange={setStructureTimelineMinimized}
          taskTray={taskTray}
          onClose={() => { setStructureTimelineOp(null); setStructureTimelineMinimized(false); setStructureTimelineMappingId(null); }}
          onMapColumns={(seg) => setStructureTimelineMappingId(wizard.openWizard(structureTimelineOp ?? '', undefined, {
            recordId: seg.sample_id, headers: seg.headers, recordCount: seg.record_count,
          }))}
          onRunParse={(op, stationId, dateRange) => drainManager.requestStart(op, stationId || `OP ${op}`, dateRange)}
        />
      )}

      {wizard.wizardSessions.map(s => (
        <FixErrorWizardModal
          key={s.id}
          open={true}
          minimized={s.minimized}
          onMinimizeChange={(m) => wizard.setWizardMinimizedById(s.id, m)}
          onClose={() => wizard.closeWizardSession(s.id)}
          onDone={() => {
            if (s.seed) wizard.closeWizardSession(s.id);
            loadStationsRef.current?.();
          }}
          onOperationChange={(op) => wizard.setWizardOperation(s.id, op)}
          onToast={appVm.showToast}
          initialOp={s.initialOp}
          initialErrorCode={s.initialErrorCode}
          initialRecordId={s.seed?.recordId}
          initialSegmentHeaders={s.seed?.headers}
          initialRecordCount={s.seed?.recordCount}
          dbName={activeDb}
          taskTray={taskTray}
          taskId={`wizard-${s.id}`}
          onConfirmSql={(query, onConfirm) => setConfirmModal({ isOpen: true, query, onConfirm })}
        />
      ))}

      <ProcessMonitor
        tasks={taskTray.tasks}
        drains={drainManager.drains}
        onExpand={taskTray.expand}
        activeDb={activeDb}
        togglingJob={drainManager.togglingJob}
        onForceKill={drainManager.forceKill}
        onReenableJob={drainManager.reenableJob}
        onFixError={(stationOp, errorCode) => wizard.openWizard(String(stationOp), errorCode)}
        onRefreshLiveStats={drainManager.refreshLiveStats}
      />

      <MappingEditModal
        isOpen={mappingEditGroupId !== null}
        groupId={mappingEditGroupId}
        stationLabel={mappingEditOp ? `${mappingEditOp.StationID} — ${mappingEditOp.StationName}` : ''}
        rows={mappingEditVm.rows}
        loading={mappingEditVm.loading}
        editingAll={mappingEditVm.editingAll}
        editingRowId={mappingEditVm.editingRowId}
        drafts={mappingEditVm.drafts}
        onClose={() => {
          setMappingEditGroupId(null);
          setMappingEditOp(null);
          mappingEditVm.cancelEdit();
        }}
        onStartEditRow={mappingEditVm.startEditRow}
        onStartEditAll={mappingEditVm.startEditAll}
        onCancelEdit={mappingEditVm.cancelEdit}
        onSetDraft={mappingEditVm.setDraft}
        onSaveRow={(id) => new Promise<void>((resolve, reject) => {
          const newName = mappingEditVm.drafts[id] ?? '';
          const sql = mappingEditVm.buildSaveRowSql(id, activeDb, newName);
          setConfirmModal({
            isOpen: true,
            query: sql,
            onConfirm: async () => {
              try {
                await mappingEditVm.commitSaveRow(id, activeDb, newName);
                await mappingEditVm.loadRows(mappingEditGroupId!, activeDb);
                mappingEditVm.cancelEdit();
                resolve();
              } catch (e) {
                reject(e);
                throw e;
              }
            },
            onCancel: () => reject(new Error('Transaction aborted by user.')),
          });
        })}
        onSaveAll={() => new Promise<void>((resolve, reject) => {
          const changed = mappingEditVm.rows
            .filter(r => (mappingEditVm.drafts[r.ID] ?? '') !== (r.DISPLAY_NAME ?? ''))
            .map(r => ({ id: r.ID, newName: mappingEditVm.drafts[r.ID] ?? '' }));
          if (changed.length === 0) {
            mappingEditVm.cancelEdit();
            resolve();
            return;
          }
          const sql = mappingEditVm.buildSaveAllSql(activeDb, changed);
          setConfirmModal({
            isOpen: true,
            query: sql,
            onConfirm: async () => {
              try {
                await mappingEditVm.commitSaveAll(activeDb, changed);
                await mappingEditVm.loadRows(mappingEditGroupId!, activeDb);
                mappingEditVm.cancelEdit();
                resolve();
              } catch (e) {
                reject(e);
                throw e;
              }
            },
            onCancel: () => reject(new Error('Transaction aborted by user.')),
          });
        })}
        onDeleteRow={(id) => new Promise<void>((resolve, reject) => {
          const sql = mappingEditVm.buildDeleteRowSql(id, activeDb);
          setConfirmModal({
            isOpen: true,
            query: sql,
            onConfirm: async () => {
              try {
                await mappingEditVm.commitDeleteRow(id, activeDb);
                await mappingEditVm.loadRows(mappingEditGroupId!, activeDb);
                await combinedRefreshData();
                resolve();
              } catch (e) {
                reject(e);
                throw e;
              }
            },
            onCancel: () => reject(new Error('Transaction aborted by user.')),
          });
        })}
        onRecreateFromScratch={() => {
          const op = mappingEditOp;
          setMappingEditGroupId(null);
          setMappingEditOp(null);
          mappingEditVm.cancelEdit();
          if (op) onRecreateFromScratch(op);
        }}
      />

      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-scale-in">
            <div className="p-6 border-b border-slate-100 flex items-center gap-3 bg-slate-50/50">
              <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center text-amber-500">
                <Database className="w-5 h-5 text-sky-600" />
              </div>
              <div>
                <h3 className="font-black text-slate-800 text-sm tracking-wide uppercase">
                  Confirm Database Transaction
                </h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                  Target Server: NexTrace CD6 SQL Engine
                </p>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                The configurator is about to execute the following transaction query on the database catalog. Please review the SQL structure before committing:
              </p>

              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-100 bg-slate-50">
                  <div className="flex gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                  </div>
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">SQL · Preview</span>
                </div>
                <div className="p-4 font-mono text-[11px] overflow-x-auto max-h-60 custom-scrollbar select-text leading-relaxed">
                  {renderModalHighlightedSql(confirmModal.query)}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  if (confirmModal.onCancel) {
                    confirmModal.onCancel();
                  }
                  setConfirmModal(null);
                }}
                className="bg-white border border-slate-200 hover:border-slate-800 text-slate-650 hover:text-slate-900 px-4 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-xs"
              >
                Abort Transaction
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await confirmModal.onConfirm();
                    appVm.showToast("Record registered successfully in NexTrace database!", "success");
                  } catch (e: any) {
                    console.error("Popup confirmation execution error:", e);
                    appVm.showToast(e.message || "Error executing transaction.", "error");
                  } finally {
                    setConfirmModal(null);
                  }
                }}
                className="bg-sky-600 hover:bg-sky-700 text-white px-5 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md flex items-center gap-1.5"
              >
                Confirm & Commit <Sparkles className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Button — always visible, all screens */}
      <FloatingActionButton actions={fabActions} />

      {/* Confetti celebration overlay */}
      {showConfetti && (
        <ConfettiOverlay onComplete={() => setShowConfetti(false)} />
      )}

      {/* Quick Create Modal — Cell or Component from FAB */}
      {quickCreateMode && (
        <QuickCreateModal
          initialMode={quickCreateMode}
          assemblies={appVm.assemblies}
          onClose={() => setQuickCreateMode(null)}
          onAddCell={async (name) => {
            return new Promise((resolve, reject) => {
              const sql = `INSERT INTO [${activeDb}].[dbo].[TA_LINE_CELL]\n(\n       [NAME]\n)\nVALUES\n(\n       '${name.replace(/'/g, "''")}'\n);`;
              setQuickCreateMode(null);
              setConfirmModal({
                isOpen: true,
                query: sql,
                onConfirm: async () => {
                  try {
                    const res = await handleAddCellInlineRef.current(name);
                    resolve(res);
                  } catch (e) {
                    reject(e);
                    throw e;
                  }
                },
                onCancel: () => reject(new Error('Transaction aborted by user.')),
              });
            });
          }}
          onAddAssembly={async (def) => {
            return new Promise((resolve, reject) => {
              const parentStr = def.Parent ? `'${def.Parent.replace(/'/g, "''")}'` : 'NULL';
              const sql = `INSERT INTO [${activeDb}].[dbo].[TA_ASSEMBLY_DEF]\n(\n       [Name]\n      ,[Description]\n      ,[Parent]\n      ,[MainSerial]\n      ,[SerialLength]\n)\nVALUES\n(\n       '${def.Name.replace(/'/g, "''")}'\n      ,'${def.Description.replace(/'/g, "''")}'\n      ,${parentStr}\n      ,${def.MainSerial}\n      ,${def.SerialLength !== null ? def.SerialLength : 'NULL'}\n);`;
              setQuickCreateMode(null);
              setConfirmModal({
                isOpen: true,
                query: sql,
                onConfirm: async () => {
                  try {
                    const res = await handleAddAssemblyInlineRef.current(def);
                    await mappingVm.fetchAssemblies();
                    resolve(res);
                  } catch (e) {
                    reject(e);
                    throw e;
                  }
                },
                onCancel: () => reject(new Error('Transaction aborted by user.')),
              });
            });
          }}
          onUpdateAssembly={async (id, def) => {
            return new Promise((resolve, reject) => {
              const parentStr = def.Parent ? `'${def.Parent.replace(/'/g, "''")}'` : 'NULL';
              const sql = `UPDATE [${activeDb}].[dbo].[TA_ASSEMBLY_DEF]\nSET\n       [Name] = '${def.Name.replace(/'/g, "''")}'\n      ,[Description] = '${def.Description.replace(/'/g, "''")}'\n      ,[Parent] = ${parentStr}\n      ,[MainSerial] = ${def.MainSerial}\n      ,[SerialLength] = ${def.SerialLength !== null ? def.SerialLength : 'NULL'}\nWHERE [id] = ${id};`;
              setConfirmModal({
                isOpen: true,
                query: sql,
                onConfirm: async () => {
                  try {
                    const res = await handleUpdateAssemblyInlineRef.current(id, def);
                    await mappingVm.fetchAssemblies();
                    resolve(res);
                  } catch (e) {
                    reject(e);
                    throw e;
                  }
                },
                onCancel: () => reject(new Error('Transaction aborted by user.')),
              });
            });
          }}
          onToast={appVm.showToast}
        />
      )}

      {/* Quick Query Modal — _status_backup last record per station */}
      {quickQueryOpen && (
        <QuickQueryModal
          cells={appVm.cells}
          groups={appVm.groups}
          operations={appVm.operations}
          dbConfig={appVm.dbConfig}
          onClose={() => setQuickQueryOpen(false)}
          onToast={appVm.showToast}
        />
      )}

      {/* String Read Modal — DATA string token parser */}
      {stringReadOpen && (
        <StringReadModal onClose={() => setStringReadOpen(false)} />
      )}

      {/* Look ID Modal — full TA_BUFFER_TABLE record by ID, DATA token-parsed */}
      {lookIdOpen && (
        <LookIdModal onClose={() => setLookIdOpen(false)} />
      )}

      {/* SQL Blocking Analyzer Modal */}
      {blockingAnalyzerOpen && (
        <SqlBlockingAnalyzerModal
          onClose={() => setBlockingAnalyzerOpen(false)}
          onKillSession={(sessionId, sql) => {
            setBlockingAnalyzerOpen(false);
            setConfirmModal({
              isOpen: true,
              query: sql,
              onConfirm: async () => {
                await ApiService.killSession(sessionId);
                appVm.showToast(`Session ${sessionId} killed.`, 'success');
              },
              onCancel: () => {},
            });
          }}
        />
      )}



      {/* Post-login welcome overlay — confirms which Microsoft account signed in */}
      <AnimatePresence>
        {justSignedIn && account && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-110 backdrop-blur-md bg-slate-900/40 flex flex-col items-center justify-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -15, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              className="bg-white/95 border border-slate-100 px-8 py-7 rounded-4xl shadow-2xl flex flex-col items-center gap-3 max-w-sm text-center"
            >
              <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center shadow-inner">
                <UserCheck className="w-7 h-7 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 tracking-tight">Signed in successfully</h3>
                <p className="text-xs text-slate-500 mt-1.5">{account.name || account.username}</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-screen Loading Overlay to block user interaction */}
      <AnimatePresence>
        {isGlobalLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-100 backdrop-blur-md bg-slate-900/30 flex flex-col items-center justify-center gap-4"
          >
            <div className="bg-white/95 border border-slate-100 p-8 rounded-4xl shadow-2xl flex flex-col items-center justify-center gap-4 max-w-sm text-center">
              <div className="w-16 h-16 bg-sky-50 rounded-2xl flex items-center justify-center shadow-inner relative overflow-hidden">
                <Loader2 className="w-8 h-8 animate-spin text-sky-600" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 tracking-tight">Synchronizing database...</h3>
                <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-widest mt-1.5">Connecting with SQL Server</p>
                <p className="text-xs text-slate-500 mt-2.5 px-4">Please wait a moment while the hierarchy catalog for the new project is reloaded.</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      </div> {/* end main content column */}
    </motion.div>
  );
}

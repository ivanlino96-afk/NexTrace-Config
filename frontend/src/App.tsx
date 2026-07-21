import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Sparkles, Database, Loader2, PartyPopper, Layers, Cpu } from 'lucide-react';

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

import { useAppViewModel } from './presentation/viewmodels/useAppViewModel';
import { useWizardViewModel } from './presentation/viewmodels/useWizardViewModel';
import { useDatabase } from './presentation/context/DatabaseContext';
import { AuditComparisonResult } from './domain/entities';

export default function App() {
  const appVm = useAppViewModel();
  const dbContext = useDatabase();
  const activeDb = appVm.dbConfig?.database || dbContext.targetDb || 'NexTrace_CD6';
  const isGlobalLoading = appVm.loading || dbContext.loading;

  const handleUnifiedSwitchDatabase = async (newDbName: string) => {
    try {
      await appVm.handleSwitchDatabase(newDbName);
      await dbContext.handleSwitchDatabase(newDbName);
    } catch (e) {
      console.error("Error switching database in unified handler:", e);
    }
  };
  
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
    handleAddGroupInline,
    handleAddOperationInline
  } = useWizardViewModel({
    cells: appVm.cells,
    assemblies: appVm.assemblies,
    groups: appVm.groups,
    operations: appVm.operations,
    showToast: appVm.showToast,
    setCurrentStep: appVm.setCurrentStep,
    refreshData: appVm.refreshData,
    setLoading: appVm.setLoading,
    dbName: appVm.dbConfig?.database || 'NexTrace_CD6'
  });

  const handleAddCellInlineRef = useRef(handleAddCellInline);
  const handleAddAssemblyInlineRef = useRef(handleAddAssemblyInline);
  const handleAddGroupInlineRef = useRef(handleAddGroupInline);
  const handleAddOperationInlineRef = useRef(handleAddOperationInline);
  const handleCommitRef = useRef(handleCommit);

  useEffect(() => {
    handleAddCellInlineRef.current = handleAddCellInline;
    handleAddAssemblyInlineRef.current = handleAddAssemblyInline;
    handleAddGroupInlineRef.current = handleAddGroupInline;
    handleAddOperationInlineRef.current = handleAddOperationInline;
    handleCommitRef.current = handleCommit;
  }, [handleAddCellInline, handleAddAssemblyInline, handleAddGroupInline, handleAddOperationInline, handleCommit]);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    query: string;
    onConfirm: () => void | Promise<void>;
    onCancel?: () => void;
  } | null>(null);

  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');

  const [showConfetti, setShowConfetti] = useState(false);
  const [quickCreateMode, setQuickCreateMode] = useState<'cell' | 'component' | null>(null);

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

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginUser.trim() === 'admin' && loginPass === 'admin') {
      appVm.setUserRole('admin');
      appVm.showToast('Administrator access authorized. Write permissions enabled.', 'success');
      setLoginModalOpen(false);
      setLoginUser('');
      setLoginPass('');
      setLoginError('');
    } else {
      setLoginError('Incorrect username or password. Please verify.');
    }
  };

  const handleCompleteWizard = () => {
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
              return <span key={partIndex} style={{ color: '#FF8B8B' }}>{part}</span>;
            }
            if (part.startsWith("@")) {
              return <span key={partIndex} style={{ color: '#E0E0E0' }}>{part}</span>;
            }
            if (['select', 'insert', 'into', 'values', 'declare', 'int', 'top', 'from', 'where'].includes(lowerPart)) {
              return <span key={partIndex} className="text-sky-400 font-bold">{part}</span>;
            }
            if (lowerPart === 'scope_identity') {
              return <span key={partIndex} style={{ color: '#FF77FF' }}>{part}</span>;
            }
            if (lowerPart === 'null') {
              return <span key={partIndex} className="text-sky-400 font-bold">{part}</span>;
            }
            return <span key={partIndex} className="text-slate-350">{part}</span>;
          })}
          {commentPart && <span style={{ color: '#00FF00', fontStyle: 'italic' }}>{commentPart}</span>}
        </div>
      );
    });
  };

  return (
    <div className="h-screen overflow-hidden bg-[#F9FAFB] dark:bg-slate-950 flex flex-col font-sans select-none antialiased transition-colors">
      
      {/* Top clean gray Navigation bar with Bright Blue Sky accents */}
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
      />

      {/* Frame Screen Routing based on state */}
      <div className="flex-1 flex flex-col lg:flex-row w-full overflow-hidden bg-[#F9FAFB] dark:bg-slate-950 transition-colors">
        
        <AnimatePresence mode="wait">
          {appVm.currentStep === null ? (
            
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
                    appVm.setCurrentStep(1);
                    appVm.showToast('Initializing NexTrace split-screen wizard...', 'info');
                  }}
                  onToast={appVm.showToast}
                  userRole={appVm.userRole}
                  setUserRole={(role) => {
                    if (role === 'admin') {
                      setLoginModalOpen(true);
                      setLoginError('');
                    } else {
                      appVm.setUserRole(role);
                    }
                  }}
                  dbName={activeDb}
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
                  setUserRole={(role) => {
                    if (role === 'admin') {
                      setLoginModalOpen(true);
                      setLoginError('');
                    } else {
                      appVm.setUserRole(role);
                    }
                  }}
                  onToast={appVm.showToast}
                />
              </motion.div>
            )

          ) : (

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
                
                <header className="px-6 md:px-10 py-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
                  <div className="flex items-center gap-2">
                    <Database className="w-5 h-5 text-sky-600 animate-pulse" />
                    <div>
                      <h2 className="text-xs font-black text-slate-800 tracking-tight">Structured Data Provisioning Wizard</h2>
                      <p className="text-[9px] text-slate-400 font-extrabold uppercase mt-0.5 tracking-wider">Step {wizardState.currentStep} of 4: Hierarchy Provisioning</p>
                    </div>
                  </div>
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
                              resolve(res);
                            } catch (e) {
                              reject(e);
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
                      appVm.operations.some(op => op.StationID.toUpperCase() === wizardState.newStationID.trim().toUpperCase()) ? (
                        <button
                          onClick={handleCompleteWizard}
                          className="bg-emerald-600 text-white hover:bg-emerald-700 hover:shadow-lg hover:shadow-emerald-250 px-6 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 flex items-center gap-1.5"
                        >
                          Complete & Exit Wizard <Sparkles className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            const matchedGroup = appVm.groups.find(g => g.id === Number(wizardState.selectedGroupId)) || { OP: parseInt(wizardState.newGroupOP) || 0 };
                            const stId = wizardState.newStationID.trim().toUpperCase();
                            const stName = wizardState.newStationName.trim();
                            const complexFtqVal = wizardState.newStationComplexFtq ? 1 : 0;
                            const ftqResVal = wizardState.newStationComplexFtq && wizardState.newStationFtqRes ? 1 : 'NULL';
                            const ftqUttVal = wizardState.newStationComplexFtq && wizardState.newStationFtqUtt ? 0 : 'NULL';
                            const doNotMoveVal = wizardState.newStationDoNotMove ? 1 : 0;
                            
                            const sql = `INSERT INTO [${activeDb}].[dbo].[TA_LINE_OPERATION]  (\n     [id_GROUP]\n    ,[StationOP]\n    ,[StationID]\n    ,[StationName]\n    ,[Deleted]\n    ,[Complex_FTQ]\n    ,[FTQ_DATA_Result]\n    ,[FTQ_DATA_UTT]\n    ,[DoNotMove])\nVALUES(\n     ${wizardState.selectedGroupId || '@group_id'}\n    ,${matchedGroup.OP || '@station_op'}                                       -- Numero de identificacion op\n    ,'${stId}'                              -- StationID\n    ,'${stName}'  -- StationName\n    ,0                           -- \n    ,${complexFtqVal}                           -- \n    ,${ftqResVal}                        -- \n    ,${ftqUttVal}                        -- \n    ,${doNotMoveVal}\n);`;
                            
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
              <CodePreview
                state={wizardState}
                showFlash={showCodeFlash}
                cmdLogs={cmdLogs}
                dbName={appVm.dbConfig?.database || 'NexTrace_CD6'}
              />
            </motion.div>

          )}
        </AnimatePresence>

      </div>

      {/* Standard Animated Toasts */}
      <Toast
        message={appVm.toast.message}
        type={appVm.toast.type}
        isVisible={appVm.toast.isVisible}
        onClose={appVm.hideToast}
      />

      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-scale-in">
            <div className="p-6 border-b border-slate-100 flex items-center gap-3 bg-slate-50/50">
              <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center text-amber-500">
                <Database className="w-5 h-5 text-indigo-600" />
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

              <div className="bg-slate-950 rounded-2xl p-4 font-mono text-[11.5px] text-slate-300 overflow-x-auto border border-slate-850 max-h-60 custom-scrollbar select-text leading-relaxed">
                {renderModalHighlightedSql(confirmModal.query)}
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
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md flex items-center gap-1.5"
              >
                Confirm & Commit <Sparkles className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {loginModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
            <div className="p-6 border-b border-slate-100 flex items-center gap-3 bg-slate-50/50">
              <div className="w-8 h-8 rounded-full bg-sky-50 flex items-center justify-center text-sky-600">
                <Database className="w-5 h-5 text-sky-600" />
              </div>
              <div>
                <h3 className="font-black text-slate-800 text-sm tracking-wide uppercase">
                  Administrator Access
                </h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                  DBA Authentication Required
                </p>
              </div>
            </div>

            <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                To activate the Administrator role and enable write permissions in the data warehouse, please enter the corresponding security credentials:
              </p>

              <div className="space-y-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    value={loginUser}
                    onChange={(e) => setLoginUser(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white transition-all font-mono"
                    placeholder="Enter username"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-600 focus:bg-white transition-all font-mono"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              {loginError && (
                <p className="text-[10px] text-rose-500 font-bold flex items-center gap-1.5 mt-2 animate-pulse">
                  {loginError}
                </p>
              )}

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setLoginModalOpen(false);
                    setLoginUser('');
                    setLoginPass('');
                    setLoginError('');
                  }}
                  className="bg-white border border-slate-200 hover:border-slate-800 text-slate-650 hover:text-slate-900 px-4 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-sky-600 hover:bg-sky-700 text-white px-5 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md"
                >
                  Verify Access
                </button>
              </div>
            </form>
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
                    resolve(res);
                  } catch (e) {
                    reject(e);
                  }
                },
                onCancel: () => reject(new Error('Transaction aborted by user.')),
              });
            });
          }}
          onToast={appVm.showToast}
        />
      )}

      {/* Full-screen Loading Overlay to block user interaction */}
      <AnimatePresence>
        {isGlobalLoading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] backdrop-blur-md bg-slate-900/30 flex flex-col items-center justify-center gap-4"
          >
            <div className="bg-white/95 border border-slate-100 p-8 rounded-[2rem] shadow-2xl flex flex-col items-center justify-center gap-4 max-w-sm text-center">
              <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center shadow-inner relative overflow-hidden">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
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

    </div>
  );
}

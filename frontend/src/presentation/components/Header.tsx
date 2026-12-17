import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Check, Database, LayoutGrid, Key, User, FileSpreadsheet, ClipboardCheck, FilePen, LogOut, ChevronDown, GitBranch, SlidersHorizontal, Eye, EyeOff, DatabaseZap, Search, Network, Server } from 'lucide-react';

import { DbConfig, IndexHealthAlertRecord } from '../../domain/entities';
import { CustomDropdown } from './CustomDropdown';
import NotificationCenter from './NotificationCenter';

type AppView = 'dashboard' | 'settings' | 'trace_analyzer' | 'audit' | 'trace_input' | 'workflow' | 'area_flow' | 'trace_audit' | 'lookup_tool';

const TOGGLEABLE_VIEWS: { key: Exclude<AppView, 'dashboard' | 'settings'>; label: string; Icon: React.FC<{ className?: string }>; iconClass: string }[] = [
  { key: 'trace_analyzer', label: 'Report', Icon: FileSpreadsheet, iconClass: 'text-emerald-600' },
  { key: 'audit', label: 'Audit', Icon: ClipboardCheck, iconClass: 'text-indigo-500' },
  { key: 'trace_input', label: 'TraceInput', Icon: FilePen, iconClass: 'text-violet-500' },
  { key: 'workflow', label: 'Workflow', Icon: GitBranch, iconClass: 'text-sky-500' },
  { key: 'area_flow', label: 'Area Flow', Icon: Network, iconClass: 'text-amber-500' },
  { key: 'trace_audit', label: 'Trace Audit', Icon: DatabaseZap, iconClass: 'text-violet-500' },
  { key: 'lookup_tool', label: 'Lookup Tool', Icon: Search, iconClass: 'text-rose-500' },
];

interface HeaderProps {
  currentStep: number | null;
  setStep: (step: number) => void;
  onClose: () => void;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  userRole: 'admin' | 'viewer';
  userDisplayName: string;
  avatarUrl?: string | null;
  dbConfig: DbConfig | null;
  onSwitchDatabase: (newDbName: string) => void;
  onSwitchSite: (siteId: string) => void;
  onLogout: () => void;
  visibleViews: AppView[];
  onToggleView: (view: AppView) => void;
  indexHealthAlerts: IndexHealthAlertRecord[];
  onRequestIndexHealthAction: (tabla: string, indice: string, action: 'REBUILD' | 'REORGANIZE') => void;
}

export default function Header({
  currentStep,
  setStep,
  onClose,
  activeView,
  setActiveView,
  userRole,
  userDisplayName,
  avatarUrl,
  dbConfig,
  onSwitchDatabase,
  onSwitchSite,
  onLogout,
  visibleViews,
  onToggleView,
  indexHealthAlerts,
  onRequestIndexHealthAction,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewConfigOpen, setViewConfigOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const viewConfigRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (viewConfigRef.current && !viewConfigRef.current.contains(e.target as Node)) {
        setViewConfigOpen(false);
      }
    };
    if (viewConfigOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [viewConfigOpen]);

  return (
    <header className="h-22 flex items-center px-3 sm:px-4 md:px-6 2xl:px-12 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-50 shadow-xs transition-colors">
      <div className="flex items-center justify-between w-full gap-2 md:gap-3 min-w-0">
        {/* App title text */}
        <div className="flex flex-col shrink-0 select-none">
          <div className="flex items-center gap-1.5">
            <h1 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight leading-none">NexTrace</h1>
            <span className="text-[9px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold px-1.5 py-0.5 rounded uppercase font-mono">NHC</span>
          </div>
          <p className="hidden 2xl:block text-[9px] text-slate-400 dark:text-slate-500 font-extrabold uppercase tracking-widest mt-0.5 font-mono">Hierarchy Configurator</p>
        </div>

        {/* Navigation block */}
        {currentStep !== null ? (
          /* Enhanced Wizard Stepper */
          <div className="flex-1 flex flex-col items-center justify-center gap-1.5 overflow-x-auto px-4 no-scrollbar">
            {/* Step indicators row */}
            <nav className="flex items-center gap-1 md:gap-2">
              {[
                { num: 1, label: 'Cell', desc: 'Parent Cell' },
                { num: 2, label: 'Group', desc: 'Operation Group' },
                { num: 3, label: 'Station', desc: 'Machine Node' },
                { num: 4, label: 'Compile', desc: 'Verify & Commit' },
              ].map((step, i) => {
                const isDone = currentStep > step.num;
                const isActive = currentStep === step.num;
                const canClick = currentStep >= step.num - 1;
                return (
                  <>
                    <button
                      key={step.num}
                      onClick={() => canClick && setStep(step.num)}
                      className={`flex items-center gap-1.5 group focus:outline-none shrink-0 transition-all ${
                        canClick ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-black rounded-xl flex items-center justify-center w-7 h-7 transition-all shrink-0 ${
                          isActive
                            ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30 animate-step-ring'
                            : isDone
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {isDone ? <Check className="w-3.5 h-3.5" /> : `0${step.num}`}
                      </span>
                      <span className={`text-[11px] font-bold transition-colors hidden sm:block ${
                        isActive ? 'text-sky-600 dark:text-sky-400' : isDone ? 'text-emerald-600 dark:text-emerald-500' : 'text-slate-400 dark:text-slate-500'
                      }`}>
                        {step.label}
                      </span>
                    </button>
                    {i < 3 && (
                      <div className="flex items-center shrink-0">
                        <div className={`h-px transition-all duration-500 ${
                          currentStep > step.num ? 'w-6 md:w-10 bg-emerald-400 dark:bg-emerald-600' : 'w-6 md:w-10 bg-slate-200 dark:bg-slate-700'
                        }`} />
                      </div>
                    )}
                  </>
                );
              })}
            </nav>
            {/* Active step description */}
            {[
              { num: 1, desc: 'Select or create the parent production cell' },
              { num: 2, desc: 'Configure the operation group and component' },
              { num: 3, desc: 'Register the machine node / station' },
              { num: 4, desc: 'Verify diagnostics and commit to database' },
            ].map(s => s.num === currentStep && (
              <p key={s.num} className="text-[9px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-widest font-mono animate-fade-in">
                {s.desc}
              </p>
            ))}
          </div>
        ) : (
          <div className="flex-1 min-w-0 flex items-center justify-center gap-2">
            <div className="min-w-0 overflow-x-auto no-scrollbar">
              <nav className="flex w-max mx-auto items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setActiveView('dashboard')}
                title="Monitor"
                className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeView === 'dashboard'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden 2xl:inline whitespace-nowrap">Monitor</span>
              </button>
              {visibleViews.includes('trace_analyzer') && (
                <button
                  onClick={() => setActiveView('trace_analyzer')}
                  title="Report"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'trace_analyzer'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden 2xl:inline whitespace-nowrap">Report</span>
                </button>
              )}
              {visibleViews.includes('audit') && (
                <button
                  onClick={() => setActiveView('audit')}
                  title="Audit"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'audit'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden 2xl:inline whitespace-nowrap">Audit</span>
                </button>
              )}
              {visibleViews.includes('trace_input') && (
                <button
                  onClick={() => setActiveView('trace_input')}
                  title="TraceInput"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'trace_input'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <FilePen className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden 2xl:inline whitespace-nowrap">TraceInput</span>
                </button>
              )}
              {visibleViews.includes('workflow') && (
                <button
                  onClick={() => setActiveView('workflow')}
                  title="Workflow"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'workflow'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden 2xl:inline whitespace-nowrap">Workflow</span>
                </button>
              )}
              {visibleViews.includes('area_flow') && (
                <button
                  onClick={() => setActiveView('area_flow')}
                  title="Area Flow"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'area_flow'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Network className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden 2xl:inline whitespace-nowrap">Area Flow</span>
                </button>
              )}
              {visibleViews.includes('trace_audit') && (
                <button
                  onClick={() => setActiveView('trace_audit')}
                  title="Trace Audit"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'trace_audit'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <DatabaseZap className="w-3.5 h-3.5 text-violet-500" />
                  <span className="hidden 2xl:inline whitespace-nowrap">Trace Audit</span>
                </button>
              )}
              {visibleViews.includes('lookup_tool') && (
                <button
                  onClick={() => setActiveView('lookup_tool')}
                  title="Lookup"
                  className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'lookup_tool'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden 2xl:inline whitespace-nowrap">Lookup</span>
                </button>
              )}
              {userRole === 'admin' && <button
                onClick={() => setActiveView('settings')}
                title="Settings"
                className={`shrink-0 px-2.5 2xl:px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeView === 'settings'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden 2xl:inline whitespace-nowrap">Settings</span>
              </button>}
              </nav>
            </div>

            {/* View visibility configurator */}
            {userRole === 'admin' && <div className="relative" ref={viewConfigRef}>
              <button
                onClick={() => setViewConfigOpen(o => !o)}
                title="Configure visible screens"
                className={`p-2 rounded-xl border transition-all ${
                  viewConfigOpen
                    ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400'
                    : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>

              <AnimatePresence>
                {viewConfigOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                    className="absolute left-0 mt-2 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg shadow-slate-200/60 dark:shadow-slate-950/60 overflow-hidden z-50"
                    style={{ top: '100%' }}
                  >
                    <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">Visible screens</p>
                    </div>
                    <div className="p-1.5 flex flex-col gap-0.5">
                      {TOGGLEABLE_VIEWS.map(({ key, label, Icon, iconClass }) => {
                        const isOn = visibleViews.includes(key);
                        return (
                          <button
                            key={key}
                            onClick={() => onToggleView(key)}
                            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${
                              isOn ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${isOn ? iconClass : 'text-slate-300 dark:text-slate-600'}`} />
                            <span className="flex-1 text-left">{label}</span>
                            {isOn
                              ? <Eye className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              : <EyeOff className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                            }
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>}
          </div>
        )}

        {/* System status details */}
        <div className="flex items-center gap-2 lg:gap-4 shrink-0">
          <NotificationCenter
            alerts={indexHealthAlerts}
            isAdmin={userRole === 'admin'}
            onRequestAction={onRequestIndexHealthAction}
          />

          <div className="hidden md:flex gap-2">
            {(dbConfig?.sites?.length ?? 0) > 1 && (
              <CustomDropdown
                options={(dbConfig?.sites ?? []).map(site => ({ value: site.id, label: site.name }))}
                selectedValue={dbConfig?.sites?.find(site => site.active)?.id ?? ''}
                onSelect={onSwitchSite}
                placeholder="Select site..."
                searchPlaceholder="Search sites..."
                icon={<Server className="w-3.5 h-3.5 text-sky-500" />}
                align="right"
                className="w-36 xl:w-44"
                triggerClassName="!rounded-full !py-1.5 !px-3.5 !bg-slate-50 dark:!bg-slate-950 border-slate-205 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
                boldLabel={false}
              />
            )}
            <CustomDropdown
              options={(dbConfig?.availableDatabases || 'NexTrace_CD6')
                .split(',')
                .map(dbName => dbName.trim())
                .filter(dbName => dbName !== '' && dbName.toLowerCase().startsWith('nextrace'))
                .map(dbName => ({
                  value: dbName,
                  label: dbName
                }))
              }
              selectedValue={dbConfig?.database || 'NexTrace_CD6'}
              onSelect={onSwitchDatabase}
              placeholder="Select database..."
              searchPlaceholder="Search databases..."
              icon={<Database className="w-3.5 h-3.5 text-sky-500" />}
              align="right"
              className="w-36 xl:w-44"
              triggerClassName="!rounded-full !py-1.5 !px-3.5 !bg-slate-50 dark:!bg-slate-950 border-slate-205 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
              boldLabel={false}
             />
            <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 rounded-full text-[9px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 leading-none select-none">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Active
            </span>
          </div>

          <div className="flex items-center gap-2 pl-2 lg:pl-4 border-l border-slate-200 dark:border-slate-800">
            {/* User avatar + dropdown */}
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen(o => !o)}
                className={`flex items-center gap-1.5 rounded-full pl-0.5 pr-2 py-0.5 transition-all ${
                  menuOpen
                    ? 'bg-slate-100 dark:bg-slate-800'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
                title="Account"
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black text-white shadow-xs overflow-hidden ${
                  userRole === 'admin'
                    ? 'bg-slate-900 dark:bg-slate-800 border-2 border-amber-500'
                    : 'bg-sky-600 border-2 border-white dark:border-slate-800'
                }`}>
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={userDisplayName} className="w-full h-full object-cover" />
                  ) : userRole === 'admin' ? (
                    <Key className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <User className="w-3.5 h-3.5 text-white" />
                  )}
                </div>
                <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                    className="absolute right-0 mt-2 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg shadow-slate-200/60 dark:shadow-slate-950/60 overflow-hidden z-50"
                    style={{ top: '100%' }}
                  >
                    {/* User info */}
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 overflow-hidden ${
                          userRole === 'admin'
                            ? 'bg-slate-900 border-2 border-amber-500'
                            : 'bg-sky-600'
                        }`}>
                          {avatarUrl ? (
                            <img src={avatarUrl} alt={userDisplayName} className="w-full h-full object-cover" />
                          ) : userRole === 'admin' ? (
                            <Key className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-white" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-50 leading-none font-mono truncate">{userDisplayName}</p>
                          <span className={`mt-1 inline-block text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full leading-none ${
                            userRole === 'admin'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                              : 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400'
                          }`}>
                            {userRole}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Logout */}
                    <div className="p-1.5 flex flex-col gap-0.5">
                      <button
                        onClick={() => { setMenuOpen(false); onLogout(); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/20 hover:text-rose-600 dark:hover:text-rose-400 transition-colors group"
                      >
                        <LogOut className="w-3.5 h-3.5 text-slate-400 group-hover:text-rose-500 transition-colors" />
                        Log out
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {currentStep !== null && (
              <button
                onClick={onClose}
                className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/20 hover:text-rose-600 transition-colors rounded-xl ml-1 border border-slate-100 dark:border-slate-800"
                title="Cancel Wizard"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            )}
          </div>
        </div>

      </div>
    </header>
  );
}

import React from 'react';
import { X, Check, Database, LayoutGrid, Key, User, Lock, FileSpreadsheet, ClipboardCheck, FilePen } from 'lucide-react';

import { DbConfig } from '../../domain/entities';
import { CustomDropdown } from './CustomDropdown';

interface HeaderProps {
  currentStep: number | null; // 1 | 2 | 3 | 4 | null (null is outside wizard)
  setStep: (step: number) => void;
  onClose: () => void;
  activeView: 'dashboard' | 'settings' | 'trace_analyzer' | 'audit' | 'trace_input';
  setActiveView: (view: 'dashboard' | 'settings' | 'trace_analyzer' | 'audit' | 'trace_input') => void;
  userRole: 'admin' | 'engineer';
  dbConfig: DbConfig | null;
  onSwitchDatabase: (newDbName: string) => void;
}

export default function Header({ 
  currentStep, 
  setStep, 
  onClose, 
  activeView, 
  setActiveView,
  userRole,
  dbConfig,
  onSwitchDatabase
}: HeaderProps) {
  return (
    <header className="h-22 flex items-center px-6 md:px-12 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-50 shadow-xs transition-colors">
      <div className="flex items-center justify-between w-full">
        
        {/* NextRace Logo Section in Bento Grid Theme */}
        <div className="flex items-center gap-3 shrink-0 cursor-pointer select-none" onClick={onClose}>
          <div className="w-11 h-11 bg-sky-600 rounded-2xl flex items-center justify-center shadow-md shadow-sky-100/50">
            <svg className="w-5.5 h-5.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight leading-none">NexTrace</h1>
              <span className="text-[9px] bg-slate-100 dark:bg-slate-805 text-slate-500 dark:text-slate-400 font-bold px-1.5 py-0.5 rounded uppercase font-mono">NHC</span>
            </div>
            <p className="text-[9px] text-slate-400 dark:text-slate-500 font-extrabold uppercase tracking-widest mt-0.5 font-mono">Hierarchy Configurator</p>
          </div>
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
          <nav className="flex items-center justify-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setActiveView('dashboard')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeView === 'dashboard'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-sky-600" />
              <span className="hidden sm:inline">Monitor</span>
            </button>
            <button
              onClick={() => setActiveView('trace_analyzer')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeView === 'trace_analyzer'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Import Roadmap</span>
            </button>
            <button
              onClick={() => setActiveView('audit')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeView === 'audit'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-indigo-500" />
              <span className="hidden sm:inline">Audit</span>
            </button>
            <button
              onClick={() => setActiveView('trace_input')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeView === 'trace_input'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FilePen className="w-3.5 h-3.5 text-violet-500" />
              <span className="hidden sm:inline">TraceInput</span>
            </button>
            <button
              onClick={() => setActiveView('settings')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeView === 'settings'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Database className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">DB Settings</span>
              {userRole === 'engineer' && <Lock className="w-3 h-3 ml-0.5 text-amber-500 shrink-0" />}
            </button>
          </nav>
        )}

        {/* System status details */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden lg:flex gap-2">
            <CustomDropdown
              options={(dbConfig?.availableDatabases || 'NexTrace_CD6')
                .split(',')
                .map(dbName => dbName.trim())
                .filter(dbName => dbName !== '' && dbName.toLowerCase().startsWith('nextrace'))
                .map(dbName => ({
                  value: dbName,
                  label: dbName,
                  sublabel: `NexTrace Project DB: ${dbName}`
                }))
              }
              selectedValue={dbConfig?.database || 'NexTrace_CD6'}
              onSelect={onSwitchDatabase}
              placeholder="Select database..."
              searchPlaceholder="Search databases..."
              icon={<Database className="w-3.5 h-3.5 text-indigo-500" />}
              align="right"
              className="w-60"
              triggerClassName="!rounded-full !py-1.5 !px-3.5 !bg-slate-50 dark:!bg-slate-950 border-slate-205 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
             />
            <span className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 rounded-full text-[9px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 leading-none select-none">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Active
            </span>
          </div>

          <div className="flex items-center gap-2 pl-4 border-l border-slate-200 dark:border-slate-800">
            <div className={`w-8.5 h-8.5 rounded-full flex items-center justify-center text-xs font-black text-white shadow-xs ${
              userRole === 'admin' 
                ? 'bg-slate-900 dark:bg-slate-800 border-2 border-amber-500' 
                : 'bg-sky-600 border-2 border-white dark:border-slate-800'
            }`} title={`Active role: ${userRole}`}>
              {userRole === 'admin' ? <Key className="w-4 h-4 text-amber-400" /> : <User className="w-4 h-4 text-white" />}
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

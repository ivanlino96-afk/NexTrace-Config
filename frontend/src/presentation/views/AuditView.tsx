import React, { useState, useEffect, useCallback } from 'react';
import { 
  ClipboardCheck, 
  Database, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  Search, 
  Settings, 
  CircleHelp, 
  ShieldCheck, 
  Building,
  X,
  Play,
  Ban,
  Activity,
  Zap,
  Layers,
  Download
} from 'lucide-react';
import { ApiService } from '../../data/datasources/api';
import { AuditComparisonResult } from '../../domain/entities';
import { ToastType } from '../components/Toast';

interface AuditViewProps {
  onToast: (msg: string, type: ToastType) => void;
  dbName: string;
  setActiveView: (view: 'dashboard' | 'settings' | 'trace_analyzer' | 'audit') => void;
  cachedAuditResult: AuditComparisonResult | null;
  setCachedAuditResult: (res: AuditComparisonResult | null) => void;
  cachedRelations: Record<string, string>;
  setCachedRelations: (rels: Record<string, string>) => void;
  cachedAuditLoadedDb: string;
  setCachedAuditLoadedDb: (db: string) => void;
}

export default function AuditView({ 
  onToast, 
  dbName, 
  setActiveView,
  cachedAuditResult,
  setCachedAuditResult,
  cachedRelations,
  setCachedRelations,
  cachedAuditLoadedDb,
  setCachedAuditLoadedDb
}: AuditViewProps) {
  const [relations, setRelations] = useState<Record<string, string>>(cachedRelations);
  const [loadingRelations, setLoadingRelations] = useState(false);
  
  // Store audit results per database
  const [auditResults, setAuditResults] = useState<Record<string, AuditComparisonResult>>(() => {
    if (cachedAuditResult && cachedAuditLoadedDb) {
      return { [cachedAuditLoadedDb]: cachedAuditResult };
    }
    return {};
  });

  // Track loading status for each line audit
  const [loadingAudits, setLoadingAudits] = useState<Record<string, boolean>>({});

  // Active database for the details right panel
  const [activeModalDb, setActiveModalDb] = useState<string | null>(null);


  // Search filter query inside the popup modal
  const [modalSearchQuery, setModalSearchQuery] = useState('');

  // Selected stations checkboxes
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  
  // Omit Reason Prompt Modal states
  const [showOmitReasonModal, setShowOmitReasonModal] = useState(false);
  const [omitReason, setOmitReason] = useState('');
  const [stationsToOmit, setStationsToOmit] = useState<string[]>([]);
  const [omitting, setOmitting] = useState(false);

  // 1. Fetch relations on load
  const loadRelations = useCallback(async () => {
    try {
      setLoadingRelations(true);
      const rels = await ApiService.getDbRelations();
      setRelations(rels);
      setCachedRelations(rels);
    } catch (err: any) {
      console.error(err);
      onToast(err.message || 'Error fetching database relationships.', 'error');
    } finally {
      setLoadingRelations(false);
    }
  }, [onToast, setCachedRelations]);

  useEffect(() => {
    loadRelations();
  }, [loadRelations]);

  // Load cached audit results on mount to populate cards instantly
  useEffect(() => {
    if (Object.keys(relations).length > 0) {
      Object.entries(relations).forEach(([glDb, ntDb]) => {
        ApiService.getAuditComparison(ntDb as string, glDb, false)
          .then(result => {
            setAuditResults(prev => ({ ...prev, [glDb]: result }));
            if (glDb === cachedAuditLoadedDb) {
              setCachedAuditResult(result);
            }
          })
          .catch(err => {
            console.log(`No active cached audit file found for ${glDb}:`, err.message);
          });
      });
    }
  }, [relations, setCachedAuditResult, cachedAuditLoadedDb]);


  // 2. Perform manual audit for a specific database
  const runAuditForDb = useCallback(async (glDb: string, forceRefresh: boolean = false) => {
    const ntDb = relations[glDb];
    if (!ntDb) {
      onToast(`No NexTrace database configured for "${glDb}".`, 'error');
      return;
    }
    
    if (forceRefresh) {
      onToast(`Running live audit query on: ${ntDb} vs ${glDb}`, 'info');
    }
    
    setLoadingAudits(prev => ({ ...prev, [glDb]: true }));
    try {
      const result = await ApiService.getAuditComparison(ntDb, glDb, forceRefresh);
      setAuditResults(prev => ({ ...prev, [glDb]: result }));
      
      if (glDb === cachedAuditLoadedDb) {
        setCachedAuditResult(result);
      }
      
      if (forceRefresh) {
        onToast(`Audit query successfully completed for: ${glDb}`, 'success');
      }
    } catch (err: any) {
      console.error(err);
      onToast(err.message || `Error running audit query for: ${glDb}`, 'error');
    } finally {
      setLoadingAudits(prev => ({ ...prev, [glDb]: false }));
    }
  }, [relations, onToast, setCachedAuditResult, cachedAuditLoadedDb]);

  // Handle card click
  const handleCardClick = (glDb: string) => {
    setModalSearchQuery('');
    setSelectedStations([]);
    setActiveModalDb(glDb);
  };

  // Trigger omission process
  const triggerOmit = (stations: string[]) => {
    if (stations.length === 0) return;
    setStationsToOmit(stations);
    setOmitReason('');
    setShowOmitReasonModal(true);
  };

  // Submit Omit request
  const handleOmitSubmit = async () => {
    if (!activeModalDb) return;
    if (!omitReason.trim()) {
      onToast('Please enter a reason for omission.', 'error');
      return;
    }
    setOmitting(true);
    const targetDbName = relations[activeModalDb] || 'NexTrace_CD6';
    onToast(`Running blacklist update query on: ${targetDbName}`, 'info');
    try {
      const res = await ApiService.omitStations(stationsToOmit, targetDbName, omitReason.trim());
      if (res.success) {
        onToast(`Omission successfully registered in blacklist.`, 'success');
        
        // Instant UI feedback: close modal and clear select states first
        setShowOmitReasonModal(false);
        setSelectedStations([]);
        setOmitReason('');
        setStationsToOmit([]);
        
        // Trigger background audit refresh (re-calculate using cache, no sql query)
        runAuditForDb(activeModalDb, false);
      } else {
        onToast(res.message || 'Error updating blacklist', 'error');
      }
    } catch (err: any) {
      console.error(err);
      onToast(err.message || 'Error updating blacklist', 'error');
    } finally {
      setOmitting(false);
    }
  };

  // Find audit results for the active modal database
  const activeAudit = activeModalDb ? auditResults[activeModalDb] : null;
  
  // Filter missing stations inside the active modal
  const filteredMissing = activeAudit?.missing_stations_details?.filter(station =>
    station.id.toLowerCase().includes(modalSearchQuery.toLowerCase()) ||
    station.name.toLowerCase().includes(modalSearchQuery.toLowerCase())
  ) || [];

  const handleCheckboxChange = (stationId: string) => {
    setSelectedStations(prev => {
      if (prev.includes(stationId)) {
        return prev.filter(x => x !== stationId);
      } else {
        return [...prev, stationId];
      }
    });
  };

  const handleSelectAllChange = () => {
    const allFilteredSelected = filteredMissing.every(st => selectedStations.includes(st.id));
    if (allFilteredSelected) {
      // Uncheck all filtered
      setSelectedStations(prev => prev.filter(id => !filteredMissing.some(st => st.id === id)));
    } else {
      // Check all filtered
      setSelectedStations(prev => {
        const ids = filteredMissing.map(st => st.id);
        const unique = new Set([...prev, ...ids]);
        return Array.from(unique);
      });
    }
  };

  const handleExportCsv = () => {
    if (!activeAudit || !activeAudit.missing_in_nextrace) return;
    const stations = activeAudit.missing_in_nextrace.map(st => `'${st}',`);
    const csvContent = ["StationID,", ...stations].join("\r\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `missing_stations_${activeModalDb}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast("CSV exported successfully!", "success");
  };

  const allFilteredSelected = filteredMissing.length > 0 && filteredMissing.every(st => selectedStations.includes(st.id));

  // Calculate Global Summary metrics dynamically
  const linesCount = Object.keys(relations).length;
  let totalConfigured = 0;
  let totalMissing = 0;
  let auditedCount = 0;
  let totalPercentages = 0;

  Object.entries(relations).forEach(([ntDb]) => {
    const res = auditResults[ntDb];
    if (res) {
      auditedCount++;
      totalConfigured += res.nextrace_stations_count || 0;
      totalMissing += res.missing_in_nextrace?.length || 0;
      if (res.percent !== undefined) {
        totalPercentages += res.percent;
      }
    }
  });

  const globalCoverage = auditedCount > 0 ? Math.round(totalPercentages / auditedCount) : 100;

  return (
    <div className="flex-1 bg-[#F9FAFB] dark:bg-slate-955 p-6 md:p-8 overflow-y-auto custom-scrollbar flex flex-col space-y-6 transition-colors w-full h-full relative text-slate-800 dark:text-slate-100">
      
      {/* Title banner matching wizard header styling */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 shrink-0">
        <div>
          <span className="text-[9px] font-black text-slate-400 dark:text-slate-550 uppercase tracking-widest font-mono block">
            Real-time synchronization diagnostics
          </span>
          <h1 className="text-2xl font-black tracking-tight text-[#0B192C] flex items-center gap-2 mt-1">
            <ClipboardCheck className="w-7 h-7 text-[#0090FF] shrink-0" />
            Station Coverage Audit
          </h1>
        </div>

        {/* Database Active Pill matching Wizard Header right section */}
        <div className="flex items-center gap-2.5 bg-white dark:bg-slate-900 border border-slate-205 dark:border-[#E2E8F0] px-4 py-2 rounded-full shadow-xs">
          <Database className="w-4 h-4 text-[#0B192C]" />
          <span className="text-xs font-black text-[#0B192C] dark:text-slate-200 font-mono">
            {dbName}
          </span>
          <span className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-800/50 text-[10px] font-bold text-emerald-600 dark:text-emerald-455">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            Active
          </span>
        </div>
      </div>

      {/* Summary Metrics Row (fixed width to prevent full screen stretch) */}
      <div className="flex flex-wrap gap-4 shrink-0 justify-start items-center w-full">
        {/* Card 1: Global Coverage */}
        {(() => {
          const r = 20; const circ = 2 * Math.PI * r;
          const offset = circ - (globalCoverage / 100) * circ;
          return (
            <div className="bg-[#0F172A] border border-slate-800 rounded-3xl p-5 flex items-center justify-between shadow-md hover:shadow-lg transition-shadow w-[230px] shrink-0">
              <div>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest font-mono block">Global Coverage</span>
                <p className="text-4xl font-black text-white mt-1 tabular-nums font-mono">{globalCoverage}%</p>
                <span className="text-[10px] font-bold text-[#0090FF] mt-1 block">across all lines</span>
              </div>
              <div className="relative w-12 h-12 shrink-0">
                <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#1e293b" strokeWidth="5" />
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#0091FF" strokeWidth="5"
                    strokeDasharray={circ} strokeDashoffset={offset}
                    strokeLinecap="round" className="transition-all duration-1000" />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Activity className="w-3.5 h-3.5 text-[#0090FF]" />
                </div>
              </div>
            </div>
          );
        })()}

        {/* Card 2: Lines Tracked */}
        {(() => {
          const pct = linesCount === 0 ? 0 : Math.min(100, linesCount * 25);
          const r = 20; const circ = 2 * Math.PI * r;
          const offset = circ - (pct / 100) * circ;
          return (
            <div className="bg-[#0F172A] border border-slate-800 rounded-3xl p-5 flex items-center justify-between shadow-md hover:shadow-lg transition-shadow w-[230px] shrink-0">
              <div>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest font-mono block">Lines Tracked</span>
                <p className="text-4xl font-black text-white mt-1 tabular-nums font-mono">{linesCount}</p>
                <span className="text-[10px] font-bold text-[#818cf8] mt-1 block">production lines</span>
              </div>
              <div className="relative w-12 h-12 shrink-0">
                <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#1e293b" strokeWidth="5" />
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#818cf8" strokeWidth="5"
                    strokeDasharray={circ} strokeDashoffset={offset}
                    strokeLinecap="round" className="transition-all duration-1000" />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Zap className="w-3.5 h-3.5 text-[#818cf8]" />
                </div>
              </div>
            </div>
          );
        })()}

        {/* Card 3: Total Configured */}
        {(() => {
          const pct = totalConfigured === 0 ? 0 : Math.min(100, (totalConfigured / (totalConfigured + totalMissing || 1)) * 100);
          const r = 20; const circ = 2 * Math.PI * r;
          const offset = circ - (pct / 100) * circ;
          return (
            <div className="bg-[#0F172A] border border-slate-800 rounded-3xl p-5 flex items-center justify-between shadow-md hover:shadow-lg transition-shadow w-[230px] shrink-0">
              <div>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest font-mono block">Total Configured</span>
                <p className="text-4xl font-black text-white mt-1 tabular-nums font-mono">{totalConfigured}</p>
                <span className="text-[10px] font-bold text-emerald-400 mt-1 block">NexTrace stations</span>
              </div>
              <div className="relative w-12 h-12 shrink-0">
                <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#1e293b" strokeWidth="5" />
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#10b981" strokeWidth="5"
                    strokeDasharray={circ} strokeDashoffset={offset}
                    strokeLinecap="round" className="transition-all duration-1000" />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Database className="w-3.5 h-3.5 text-[#10b981]" />
                </div>
              </div>
            </div>
          );
        })()}

        {/* Card 4: Total Missing */}
        {(() => {
          const pct = totalMissing === 0 ? 0 : Math.min(100, (totalMissing / (totalConfigured + totalMissing || 1)) * 100);
          const r = 20; const circ = 2 * Math.PI * r;
          const offset = circ - (pct / 100) * circ;
          return (
            <div className="bg-[#0F172A] border border-slate-800 rounded-3xl p-5 flex items-center justify-between shadow-md hover:shadow-lg transition-shadow w-[230px] shrink-0">
              <div>
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest font-mono block">Total Missing</span>
                <p className="text-4xl font-black text-white mt-1 tabular-nums font-mono">{totalMissing}</p>
                <span className="text-[10px] font-bold text-rose-400 mt-1 block">unconfigured stations</span>
              </div>
              <div className="relative w-12 h-12 shrink-0">
                <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#1e293b" strokeWidth="5" />
                  <circle cx="25" cy="25" r={r} fill="none" stroke="#f43f5e" strokeWidth="5"
                    strokeDasharray={circ} strokeDashoffset={offset}
                    strokeLinecap="round" className="transition-all duration-1000" />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Layers className="w-3.5 h-3.5 text-[#f43f5e]" />
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {loadingRelations ? (
        <div className="flex-1 flex flex-col items-center justify-center min-h-[350px]">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-955/40 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
            <RefreshCw className="w-6 h-6 animate-spin" />
          </div>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Loading configurations...</p>
        </div>
      ) : Object.keys(relations).length === 0 ? (
        /* Config Required State */
        <div className="flex-1 flex flex-col items-center justify-center min-h-[350px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center max-w-lg mx-auto shadow-xs self-center">
          <div className="w-14 h-14 bg-indigo-50 dark:bg-indigo-955/40 rounded-2xl flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-4 animate-pulse">
            <Database className="w-7 h-7" />
          </div>
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 tracking-tight">No Database Mappings Established</h3>
          <p className="text-xs text-slate-550 dark:text-slate-400 mt-2 px-4 leading-relaxed">
            There are no configuration relationships established between your NexTrace databases and sister global databases.
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-555 mt-1 px-4">
            Configure line relationships in Settings to enable discrepancy monitoring.
          </p>
          <button
            onClick={() => setActiveView('settings')}
            className="mt-5 bg-[#0B192C] hover:bg-[#15253F] text-white text-[11px] font-bold px-4.5 py-2.5 rounded-xl transition-all cursor-pointer active:scale-97"
          >
            Go to DB Settings
          </button>
        </div>
      ) : (
        /* Grid of Line Cards (aligned to top-left, higher height, larger percent text, tighter spacing) */
        <div className="space-y-6 w-full pt-2">
          {/* Section Divider Title */}
          <div className="border-b border-[#E2E8F0] pb-3">
            <h2 className="text-base font-bold text-[#0F172A]">Lines</h2>
            <p className="text-[11px] text-[#64748B]">Active database relations mapped for diagnostic discrepancies.</p>
          </div>

          <div className="flex flex-wrap gap-4 items-start justify-start w-full">
            {Object.entries(relations).map(([glDb, ntDb]) => {
              const res = auditResults[glDb];
              
              // Calculate statistics if audited
              let total = 0;
              let missing = 0;
              let mapped = 0;
              let percent = 0;
              
              if (res) {
                total = res.global_stations_count || 0;
                missing = res.missing_in_nextrace.length;
                mapped = Math.max(0, total - missing);
                percent = res.percent !== undefined ? res.percent : (total > 0 ? Math.max(0, Math.min(100, Math.round((mapped / total) * 100))) : 100);
              }

              return (
                <div
                  key={glDb}
                  onClick={() => handleCardClick(glDb)}
                  className={`bg-white border border-[#E2E8F0] rounded-2xl p-5 flex flex-col justify-between shadow-xs transition-all duration-300 hover:shadow-[0_4px_16px_rgba(0,0,0,0.05)] hover:-translate-y-0.5 select-none cursor-pointer group min-h-[300px] w-[310px] relative overflow-hidden`}
                >
                  {/* Card Header matching image */}
                  <div>
                    <div className="flex items-start justify-between w-full mt-1">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#0090FF]/10 flex items-center justify-center text-[#0090FF] shrink-0">
                          <Layers className="w-4 h-4" strokeWidth={2} />
                        </div>
                        <div>
                          <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide">
                            {glDb.replace('_', ' ')}
                          </h3>
                          <span className="text-[10px] font-bold text-slate-400 font-mono block">
                            Audited by {ntDb}
                          </span>
                        </div>
                      </div>
                      
                      {dbName === ntDb && (
                        <span className="px-2.5 py-0.5 bg-[#0090FF]/10 text-[#0090FF] border border-[#0090FF]/15 text-[9px] font-bold rounded-full tracking-wide uppercase">
                          Active
                        </span>
                      )}
                    </div>

                    {/* Prominent Health Percentage / Progress Ring */}
                    <div className="mt-5">
                      <div className="flex items-center gap-4">
                        <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                          <svg className="w-12 h-12 transform -rotate-90">
                            <circle cx="24" cy="24" r="19" className="stroke-slate-100" strokeWidth="4.5" fill="transparent" />
                            <circle cx="24" cy="24" r="19" 
                              className="stroke-[#3B82F6]" 
                              strokeWidth="4.5" fill="transparent"
                              strokeDasharray={119}
                              strokeDashoffset={119 - (119 * percent) / 100}
                              strokeLinecap="round"
                            />
                          </svg>
                          <span className="absolute text-[10px] font-mono font-bold text-[#3B82F6]">
                            {res ? `${percent}%` : '—'}
                          </span>
                        </div>

                        <div>
                          <span className="text-[9px] font-bold tracking-wider text-[#64748B] uppercase block">
                            LINE COVERAGE
                          </span>
                          <span className="text-2xl font-bold text-[#3B82F6] block mt-0.5 font-mono">
                            {res ? `${percent}%` : 'Not Audited'}
                          </span>
                        </div>
                      </div>

                      {/* Horizontal progress bar */}
                      <div className="w-full bg-slate-100 h-2.5 rounded-full mt-4 overflow-hidden">
                        <div 
                          className="bg-[#3B82F6] h-full rounded-full transition-all duration-500" 
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Machine counts block with styled containers */}
                  <div className="grid grid-cols-2 gap-3 mt-4">
                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 flex flex-col justify-between min-h-[64px]">
                      <div className="flex items-center gap-1.5 text-[#64748B]">
                        <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        <span className="text-[9px] font-bold uppercase tracking-wider block">
                          NEXTRACE
                        </span>
                      </div>
                      <span className="text-lg font-bold text-[#0F172A] font-mono mt-1">
                        {res ? res.nextrace_stations_count : '—'}
                      </span>
                    </div>

                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 flex flex-col justify-between min-h-[64px]">
                      <div className="flex items-center gap-1.5 text-[#64748B]">
                        <Database className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        <span className="text-[9px] font-bold uppercase tracking-wider block">
                          PHYSICAL
                        </span>
                      </div>
                      <span className="text-lg font-bold text-[#0F172A] font-mono mt-1">
                        {res ? res.global_stations_count : '—'}
                      </span>
                    </div>
                  </div>

                  {/* Footer style with discrepancy flag and inspect button */}
                  <div className="mt-4 pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5 font-bold text-rose-500">
                      {res && missing > 0 ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                          <span>{missing} missing</span>
                        </>
                      ) : res ? (
                        <span className="text-emerald-600">Fully synchronized</span>
                      ) : (
                        <span className="text-[#64748B]">Audit pending</span>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2 text-[#0090FF] font-bold group-hover:translate-x-0.5 transition-transform">
                      <RefreshCw className="w-3.5 h-3.5 text-[#64748B] hover:text-[#0090FF] transition-colors" strokeWidth={2} />
                      <span className="text-xs">Inspect ➔</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          
          <div className="bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 rounded-3xl p-5 text-[10px] font-semibold text-slate-400 dark:text-slate-555 flex items-center gap-2">
            <CircleHelp className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <span>
              Line audit checks are manual. Select any active line card above to perform or view database matching discrepancies. Exclusions from Centralized Blacklist are automatically ignored from mapping discrepancies.
            </span>
          </div>
        </div>
      )}

      {/* DETAILED POPUP MODAL */}
      {activeModalDb && (
        <div 
          className="fixed inset-0 z-50 bg-[#020D28]/30 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setActiveModalDb(null)}
        >
          <div 
            className="bg-white border border-[#E2E8F0] rounded-2xl max-w-xl w-full p-6 md:p-8 flex flex-col shadow-[0_4px_16px_rgba(0,0,0,0.05)] relative animate-in fade-in zoom-in-95 duration-205 max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              onClick={() => setActiveModalDb(null)}
              className="absolute top-4 right-4 p-1.5 bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#64748B] rounded-xl text-[#64748B] hover:text-[#0F172A] transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div className="border-b border-[#E2E8F0] pb-4 shrink-0 pr-8">
              <span className="text-[#0090FF] font-semibold uppercase tracking-wider text-[10px] font-mono block">
                Mapping Diagnostics View
              </span>
              <h2 className="text-xl font-bold text-[#0F172A] mt-1 tracking-wide">
                Line: {activeModalDb.replace('_', ' ')}
              </h2>
              <p className="text-[11px] text-[#64748B] mt-1 font-mono">
                Physical DB: {activeModalDb} ↔ NexTrace: {relations[activeModalDb]}
              </p>
            </div>

            {/* If NOT audited yet, show a premium Scan Prompt inside the modal */}
            {!activeAudit ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                <div className="w-16 h-16 rounded-2xl bg-[#0090FF]/5 flex items-center justify-center text-[#0090FF] mb-5">
                  <Database className="w-8 h-8" strokeWidth={2} />
                </div>
                <h3 className="text-sm font-semibold text-[#0F172A] uppercase tracking-wider">
                  Audit Connection Scan Pending
                </h3>
                <p className="text-xs text-[#64748B] mt-2.5 max-w-sm leading-relaxed px-2">
                  No active comparison has been run yet for this line relationship. Trigger a manual audit scan below to fetch physical machine records from the sister database.
                </p>
                
                <button
                  onClick={() => runAuditForDb(activeModalDb, true)}
                  disabled={loadingAudits[activeModalDb] || false}
                  className="mt-6 bg-[#0090FF] hover:bg-[#1E6FFF] disabled:opacity-50 text-white text-xs font-semibold px-6 py-3 rounded-full transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 shadow-xs"
                >
                  {loadingAudits[activeModalDb] ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-white/70" />
                  )}
                  <span>Run Audit Connection Scan</span>
                </button>
              </div>
            ) : (
              <>
                {/* Stats Overview */}
                {(() => {
                  const total = activeAudit.global_stations_count || 0;
                  const missing = activeAudit.missing_in_nextrace.length;
                  const mapped = Math.max(0, total - missing);
                  const percent = activeAudit.percent !== undefined ? activeAudit.percent : (total > 0 ? Math.round((mapped / total) * 100) : 100);
                  const blacklist = activeAudit.blacklist_count || 0;
                  
                  return (
                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-5 flex items-center justify-between gap-6 shrink-0 mt-4">
                      {/* Circle SVG */}
                      <div className="flex items-center gap-3.5">
                        <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                          <svg className="w-14 h-14 transform -rotate-90">
                            <circle cx="28" cy="28" r="23" className="stroke-slate-200" strokeWidth="4.5" fill="transparent" />
                            <circle cx="28" cy="28" r="23" 
                              className={missing > 0 ? 'stroke-[#0090FF]' : 'stroke-emerald-500'} 
                              strokeWidth="4.5" fill="transparent"
                              strokeDasharray={144}
                              strokeDashoffset={144 - (144 * percent) / 100}
                              strokeLinecap="round"
                            />
                          </svg>
                          <span className="absolute text-xs font-mono font-semibold text-[#0F172A]">
                            {percent}%
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] font-semibold tracking-wider text-[#64748B] uppercase block font-mono">Line Coverage</span>
                          <span className={`text-xs font-bold block ${missing > 0 ? 'text-[#0090FF]' : 'text-emerald-600'}`}>
                            {missing > 0 ? 'Discrepancy Found' : 'Fully Synchronized'}
                          </span>
                        </div>
                      </div>

                      {/* Summary items */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-right">
                        <div>
                          <span className="text-[9px] font-semibold text-[#64748B] block uppercase font-mono">Config</span>
                          <span className="text-xs font-bold text-[#0F172A] font-mono">
                            {activeAudit.nextrace_stations_count}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] font-semibold text-[#64748B] block uppercase font-mono">Physical</span>
                          <span className="text-xs font-bold text-[#0F172A] font-mono">
                            {total}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] font-semibold text-[#64748B] block uppercase font-mono">Blacklist</span>
                          <span className="text-xs font-bold text-[#0F172A] font-mono">
                            {blacklist}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] font-semibold text-[#64748B] block uppercase font-mono">Missing</span>
                          <span className={`text-xs font-bold font-mono ${missing > 0 ? 'text-rose-500' : 'text-[#64748B]'}`}>
                            {missing}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Missing Stations Title & Filter */}
                <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    {filteredMissing.length > 0 && (
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={handleSelectAllChange}
                        className="w-4 h-4 rounded border-slate-350 text-[#0090FF] focus:ring-[#0090FF] cursor-pointer"
                        title="Select/unselect all filtered items"
                      />
                    )}
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      Missing Stations in Configuration ({activeAudit.missing_in_nextrace.length})
                    </h3>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {selectedStations.length > 0 && (
                      <button
                        onClick={() => triggerOmit(selectedStations)}
                        className="bg-[#0090FF] hover:bg-[#1E6FFF] text-white text-[10px] font-bold px-4 py-2 rounded-full transition-all shadow-xs flex items-center gap-1.5 active:scale-95 cursor-pointer"
                      >
                        <Ban className="w-3 h-3 text-white/90" strokeWidth={2} />
                        Omit Selected ({selectedStations.length})
                      </button>
                    )}

                    {activeAudit.missing_in_nextrace.length > 0 && (
                      <>
                        <button
                          onClick={handleExportCsv}
                          className="bg-[#0B192C] hover:bg-[#1E293B] text-white text-[10px] font-extrabold py-1.5 px-3 rounded-full transition-all shadow-xs flex items-center gap-1 active:scale-95 cursor-pointer whitespace-nowrap"
                          title="Export all missing stations to CSV"
                        >
                          <Download className="w-3 h-3 text-white/95" strokeWidth={2.5} />
                          <span>Export CSV</span>
                        </button>
                        
                        <div className="relative w-40">
                          <input
                            type="text"
                            value={modalSearchQuery}
                            onChange={(e) => setModalSearchQuery(e.target.value)}
                            placeholder="Filter stations..."
                            className="w-full bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-bold text-[#0F172A] rounded-xl py-1.5 pl-8 pr-3 focus:outline-none focus:border-[#0090FF] transition-all placeholder:text-[#64748B]"
                          />
                          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-2.5" />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Missing Stations List */}
                <div className="flex-1 overflow-y-auto custom-scrollbar border border-[#E2E8F0] rounded-2xl p-4 mt-3 min-h-[180px] max-h-[300px] bg-[#F8FAFC]/55 shrink-0">
                  {filteredMissing.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-8">
                      <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-3" />
                      <span className="text-xs font-bold text-[#0F172A]">No Missing Stations</span>
                      <p className="text-[10px] text-[#64748B] mt-1">This line matches configured station registries.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredMissing.map(stationId => (
                        <div 
                          key={stationId}
                          className="flex items-center justify-between p-3 bg-white border border-[#E2E8F0] rounded-xl hover:shadow-[0_4px_16px_rgba(0,0,0,0.02)] transition-all flex-wrap gap-2 group shrink-0"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={selectedStations.includes(stationId)}
                              onChange={() => handleCheckboxChange(stationId)}
                              className="w-4 h-4 rounded border-[#E2E8F0] text-[#0090FF] focus:ring-[#0090FF] cursor-pointer"
                            />
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B] shrink-0">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" strokeWidth={2} />
                              </div>
                              <span className="text-xs font-mono font-bold text-[#0F172A] tracking-wide">
                                {stationId}
                              </span>
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            <span className="text-[8px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0]">
                              Missing
                            </span>
                            
                            <button
                              onClick={() => triggerOmit([stationId])}
                              className="p-1.5 bg-[#F8FAFC] hover:bg-[#0090FF]/10 border border-[#E2E8F0] text-[#64748B] hover:text-[#0090FF] rounded-xl transition-all active:scale-90 cursor-pointer"
                              title="Omit this station"
                            >
                              <Ban className="w-3.5 h-3.5" strokeWidth={2} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Modal Footer Actions */}
            <div className="border-t border-[#E2E8F0] pt-4 mt-4 flex items-center justify-end gap-2.5 shrink-0">
              {activeAudit && (
                <button
                  onClick={() => {
                    const ntDb = activeModalDb;
                    runAuditForDb(ntDb, true);
                  }}
                  disabled={loadingAudits[activeModalDb] || false}
                  className="bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-xs font-semibold px-4.5 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-97"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#64748B] ${loadingAudits[activeModalDb] ? 'animate-spin' : ''}`} strokeWidth={2} />
                  <span>Re-Run Audit</span>
                </button>
              )}

              <button
                onClick={() => setActiveModalDb(null)}
                className="bg-[#0090FF] hover:bg-[#1E6FFF] text-white text-xs font-semibold px-5 py-2.5 rounded-full transition-all cursor-pointer active:scale-97 shadow-xs"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OMIT REASON MODAL (Nested Prompt) */}
      {showOmitReasonModal && (
        <div 
          className="fixed inset-0 z-[60] bg-slate-955/65 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowOmitReasonModal(false)}
        >
          <div 
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-sm w-full p-6 flex flex-col shadow-2xl relative animate-in fade-in zoom-in-95 duration-205"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowOmitReasonModal(false)}
              className="absolute top-4 right-4 p-1 bg-slate-50 dark:bg-slate-955 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>

            <h3 className="text-xs font-black text-slate-900 dark:text-slate-550 flex items-center gap-2 uppercase tracking-wider">
              <Ban className="w-4 h-4 text-[#0B192C]" />
              Omit Stations from Audit
            </h3>
            <p className="text-[10px] text-slate-550 dark:text-slate-400 mt-2 font-medium">
              You are omitting <strong>{stationsToOmit.length}</strong> station(s) from discrepancy checks. Please specify the reason below.
            </p>

            <textarea
              value={omitReason}
              onChange={(e) => setOmitReason(e.target.value)}
              placeholder="E.g., Secondary process machine / Bypass loop / Special config..."
              className="mt-4 w-full bg-slate-50 dark:bg-slate-955 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-355 rounded-xl p-3 h-24 focus:outline-none focus:border-[#0B192C] focus:bg-white dark:focus:bg-slate-900 resize-none transition-all placeholder:text-slate-400"
            />

            <div className="mt-5 flex items-center justify-end gap-2 shrink-0">
              <button
                onClick={() => setShowOmitReasonModal(false)}
                className="bg-slate-50 hover:bg-slate-100 dark:bg-slate-955 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-750 dark:text-slate-355 text-[10px] font-bold px-3.5 py-2 rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              
              <button
                onClick={handleOmitSubmit}
                disabled={omitting || !omitReason.trim()}
                className="bg-[#0B192C] hover:bg-[#15253F] disabled:opacity-50 text-white text-[10px] font-bold px-4.5 py-2 rounded-full transition-all flex items-center gap-1.5 cursor-pointer active:scale-97 shadow-md"
              >
                {omitting && <RefreshCw className="w-3 h-3 animate-spin" />}
                <span>Confirm Omission</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

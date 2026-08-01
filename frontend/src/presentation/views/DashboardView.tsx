import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Search,
  Layers,
  Database,
  MapPin,
  Trash2,
  Edit,
  Cpu,
  Zap,
  Lock,
  Unlock,
  Eye,
  Settings,
  X,
  Map,
  CheckCircle2,
  List,
  Loader2,
  Hash,
  Edit3,
  Terminal,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  PlayCircle,
  GitMerge,
} from 'lucide-react';
import { LineCell, LineGroup, AssemblyDef, LineOperation } from '../../domain/entities';
import { useDatabase } from '../context/DatabaseContext';
import { ApiService } from '../../data/datasources/api';

interface DashboardProps {
  cells: LineCell[];
  groups: LineGroup[];
  assemblies: AssemblyDef[];
  operations: LineOperation[];
  onDeleteOperation: (id: number) => void;
  onStartWizard: () => void;
  onStartMapping: (op: LineOperation) => void;
  onEditMapping: (op: LineOperation) => void;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  userRole: 'admin' | 'engineer';
  setUserRole: (role: 'admin' | 'engineer') => void;
  dbName?: string;
  mappedGroupIds?: Set<number>;
  onRunParse: (op: LineOperation) => void;
}

export default function Dashboard({
  cells: propsCells,
  groups: propsGroups,
  assemblies: propsAssemblies,
  operations: propsOperations,
  onDeleteOperation,
  onStartWizard,
  onStartMapping,
  onEditMapping,
  onToast,
  userRole,
  setUserRole,
  dbName: propsDbName,
  mappedGroupIds = new Set<number>(),
  onRunParse,
}: DashboardProps) {
  const context = useDatabase();
  const cells = context?.cells || propsCells;
  const groups = context?.groups || propsGroups;
  const assemblies = context?.assemblies || propsAssemblies;
  const operations = context?.operations || propsOperations;
  const targetDb = context?.targetDb || propsDbName || 'NexTrace_CD6';
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCellFilter, setSelectedCellFilter] = useState<string>('All');
  const [selectedOp, setSelectedOp] = useState<LineOperation | null>(null);
  const [selectedFromTree, setSelectedFromTree] = useState(false);
  const [mappingHeaders, setMappingHeaders] = useState<string[]>([]);
  const [headersLoading, setHeadersLoading] = useState(false);
  const [headersError, setHeadersError] = useState<string | null>(null);
  const [collapsedCells, setCollapsedCells] = useState<Set<number>>(new Set());
  const toggleCell = (cellId: number) =>
    setCollapsedCells(prev => {
      const next = new Set(prev);
      next.has(cellId) ? next.delete(cellId) : next.add(cellId);
      return next;
    });

  
  // Keep selectedOperation synchronized if list updates
  useEffect(() => {
    if (selectedOp && operations.length > 0) {
      const fresh = operations.find(op => op.ID === selectedOp.ID);
      if (fresh) setSelectedOp(fresh);
      else setSelectedOp(null);
    } else if (operations.length === 0) {
      setSelectedOp(null);
    }
  }, [operations]);

  useEffect(() => {
    if (!selectedOp) { setMappingHeaders([]); setHeadersError(null); return; }
    setMappingHeaders([]);
    setHeadersError(null);
    setHeadersLoading(true);
    ApiService.getMappingHeadersForGroup(selectedOp.id_GROUP)
      .then(setMappingHeaders)
      .catch((err: Error) => setHeadersError(err?.message ?? 'Unknown error'))
      .finally(() => setHeadersLoading(false));
  }, [selectedOp?.id_GROUP]);

  // Compute stats
  const totalCells = cells.length;
  const totalGroups = groups.length;
  const totalMachines = operations.length;
  const onlineCount = operations.filter(op => op.Deleted === 0).length;
  const deletedCount = operations.filter(op => op.Deleted !== 0).length;
  const safetyCount = operations.filter(op => op.DoNotMove === 1).length;
  const onlinePct = totalMachines > 0 ? Math.round((onlineCount / totalMachines) * 100) : 0;
  const avgGroupsPerCell = totalCells > 0 ? (totalGroups / totalCells).toFixed(1) : '—';
  const avgStationsPerGroup = totalGroups > 0 ? (totalMachines / totalGroups).toFixed(1) : '—';

  // Filter and build hierarchy
  const filteredOperations = operations.filter(op => {
    // Find parent group of this operation
    const parentGroup = groups.find(g => g.id === op.id_GROUP);
    if (!parentGroup) return false;

    // Filter by selected cell
    const matchesCell = selectedCellFilter === 'All' || parentGroup.id_CELL === Number(selectedCellFilter);

    // Search by name, StationID, or OP number
    const matchesSearch = 
      op.StationID.toLowerCase().includes(searchTerm.toLowerCase()) ||
      op.StationName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(op.StationOP).includes(searchTerm) ||
      parentGroup.Description.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesCell && matchesSearch;
  });

  return (
    <div className="flex-1 flex flex-col w-full mx-auto bg-slate-100 dark:bg-slate-950 min-h-[calc(100vh-5.5rem)] overflow-hidden transition-colors">


      {/* 1. MAIN PANEL: STATS, FILTERS, HIERARCHICAL GRID */}
      <section className="flex-1 px-6 md:px-12 py-8 overflow-y-auto custom-scrollbar border-r border-slate-205 dark:border-slate-800">
        
        {/* Welcome Header & Role Selector */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-50 leading-none">
                Monitor
              </h1>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                {targetDb} · Active Plant Grid · Hierarchy Configurator
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Simple Role Switcher Widget */}
            <div className="bg-slate-100 dark:bg-slate-950 p-1 rounded-full flex items-center border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setUserRole('engineer');
                  onToast('Switched to Process Engineer Role (Wizard & Dashboard Access)', 'info');
                }}
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1 cursor-pointer ${
                  userRole === 'engineer'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-150 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5 text-sky-600" /> Engineer
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserRole('admin');
                  onToast('Switched to Administrator Role (Full Access Granted)', 'info');
                }}
                className={`px-3 py-1.5 rounded-full transition-all flex items-center gap-1 cursor-pointer ${
                  userRole === 'admin'
                    ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Lock className="w-3.5 h-3.5 text-amber-500" /> Admin (DBA)
              </button>
            </div>

            <button
              onClick={onStartWizard}
              className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Machine Wizard
            </button>
          </div>
        </div>

        {/* KPI Cards — compact arc gauge */}
        <div className="flex flex-wrap gap-3 mb-8">

          {/* Cells */}
          {(() => {
            const r = 30, circ = 2 * Math.PI * r, arcFull = circ * 0.75;
            const pct = totalCells === 0 ? 0 : Math.min(100, totalCells * 12);
            const arcFill = arcFull * (pct / 100);
            const arcColor = '#0ea5e9';
            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow"
                style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, minWidth: 240 }}>
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <svg width="80" height="80" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r={r} fill="none" stroke="#e0f2fe" strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFull} ${circ - arcFull}`}
                      transform="rotate(135 40 40)" />
                    <circle cx="40" cy="40" r={r} fill="none" stroke={arcColor} strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFill} ${circ - arcFill}`}
                      transform="rotate(135 40 40)"
                      style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: 14, fontWeight: 900, color: arcColor, lineHeight: 1 }}>{pct}%</span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 block font-mono">Total Cells (L2)</span>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums leading-none">{totalCells}</p>
                  <span className="text-[10px] font-bold text-sky-500 dark:text-sky-400 block mt-1.5">avg {avgGroupsPerCell} groups / cell</span>
                </div>
              </div>
            );
          })()}

          {/* Groups */}
          {(() => {
            const r = 30, circ = 2 * Math.PI * r, arcFull = circ * 0.75;
            const pct = totalGroups === 0 ? 0 : Math.min(100, totalGroups * 8);
            const arcFill = arcFull * (pct / 100);
            const arcColor = '#818cf8';
            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow"
                style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, minWidth: 240 }}>
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <svg width="80" height="80" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r={r} fill="none" stroke="#e0e7ff" strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFull} ${circ - arcFull}`}
                      transform="rotate(135 40 40)" />
                    <circle cx="40" cy="40" r={r} fill="none" stroke={arcColor} strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFill} ${circ - arcFill}`}
                      transform="rotate(135 40 40)"
                      style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: 14, fontWeight: 900, color: arcColor, lineHeight: 1 }}>{pct}%</span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 block font-mono">Op Groups (L3)</span>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums leading-none">{totalGroups}</p>
                  <span className="text-[10px] font-bold text-indigo-500 dark:text-indigo-400 block mt-1.5">avg {avgStationsPerGroup} stations / group</span>
                </div>
              </div>
            );
          })()}

          {/* Stations */}
          {(() => {
            const r = 30, circ = 2 * Math.PI * r, arcFull = circ * 0.75;
            const pct = onlinePct;
            const arcFill = arcFull * (pct / 100);
            const arcColor = pct >= 80 ? '#34d399' : pct >= 50 ? '#64748B' : '#F87171';
            const trackColor = pct >= 80 ? '#d1fae5' : pct >= 50 ? '#f1f5f9' : '#fee2e2';
            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow"
                style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, minWidth: 240 }}>
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <svg width="80" height="80" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r={r} fill="none" stroke={trackColor} strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFull} ${circ - arcFull}`}
                      transform="rotate(135 40 40)" />
                    <circle cx="40" cy="40" r={r} fill="none" stroke={arcColor} strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFill} ${circ - arcFill}`}
                      transform="rotate(135 40 40)"
                      style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: 14, fontWeight: 900, color: arcColor, lineHeight: 1 }}>{pct}%</span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 block font-mono">Active Stations (L4)</span>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums leading-none">
                    {onlineCount} <span className="text-sm font-semibold text-slate-400 dark:text-slate-500">/ {totalMachines}</span>
                  </p>
                  <span className="text-[10px] font-bold block mt-1.5" style={{ color: arcColor }}>{deletedCount} deleted · {safetyCount} safety lock</span>
                </div>
              </div>
            );
          })()}

        </div>

        {/* Search Input Banner (Prominent Visibility) */}
        <div className="mb-4">
          <div className="relative w-full">
            <Search className="w-5 h-5 text-slate-400 absolute left-4.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search station by ID (e.g. SD802524X02), Name or OP Number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border-2 border-transparent dark:border-transparent focus:border-[#0D0F14]/30 focus:ring-2 focus:ring-[#0D0F14]/08 rounded-2xl pl-13 pr-12 py-4 text-xs sm:text-sm font-bold shadow-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-4 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-3 h-3 text-slate-500 dark:text-slate-300" />
              </button>
            )}
          </div>
        </div>

        {/* Cell Filter selection (Auto-adjustable Multi-line Layout) */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-start gap-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 sm:mt-2.5">
            Filter by Cell:
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedCellFilter('All')}
              className={`px-4 py-2.5 rounded-full text-xs font-bold tracking-tight transition-all cursor-pointer ${
                selectedCellFilter === 'All'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-600 dark:text-white ring-1 ring-slate-200 dark:ring-slate-700'
              }`}
            >
              All Cells
            </button>
            {cells.map((cell) => (
              <button
                key={cell.ID}
                onClick={() => setSelectedCellFilter(String(cell.ID))}
                className={`px-4 py-2.5 rounded-full text-xs font-bold tracking-tight transition-all cursor-pointer ${
                  selectedCellFilter === String(cell.ID)
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-600 dark:text-white ring-1 ring-slate-200 dark:ring-slate-700'
                }`}
              >
                {cell.NAME}
              </button>
            ))}
          </div>
        </div>

        {/* Status Summary Bar */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3 px-1">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            {onlineCount} Online
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-rose-500 dark:text-rose-400">
            <span className="w-2 h-2 rounded-full bg-rose-400"></span>
            {deletedCount} Deleted
          </div>
          {safetyCount > 0 && (
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3 h-3" />
              {safetyCount} Safety Lock
            </div>
          )}
          <span className="ml-auto text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            {filteredOperations.length} / {operations.length} stations
          </span>
        </div>

        {/* VIEW: Hierarchical Tree — grouped by Cell */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto overflow-y-auto max-h-150">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-sm border-b-2 border-slate-200 dark:border-slate-700">
                  <th className="px-4 py-3 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest min-w-56">Structure Node</th>
                  <th className="px-4 py-3 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Station ID</th>
                  <th className="px-4 py-3 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">OP</th>
                  <th className="px-4 py-3 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Assembly</th>
                  <th className="px-4 py-3 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Mapped</th>
                  <th className="px-4 py-3 text-[9px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Status</th>
                  <th className="px-4 py-3 w-24"></th>
                </tr>
              </thead>
              <tbody className="text-xs text-slate-700 dark:text-slate-300">
                {filteredOperations.length > 0 ? (() => {
                  const activeCells = cells.filter(c =>
                    filteredOperations.some(op => {
                      const g = groups.find(gr => gr.id === op.id_GROUP);
                      return g?.id_CELL === c.ID;
                    })
                  );
                  return activeCells.map(cell => {
                    const cellOps = filteredOperations.filter(op => {
                      const g = groups.find(gr => gr.id === op.id_GROUP);
                      return g?.id_CELL === cell.ID;
                    });
                    const isCollapsed = collapsedCells.has(cell.ID);
                    return (
                      <React.Fragment key={cell.ID}>
                        {/* Cell group header row */}
                        <tr
                          onClick={() => toggleCell(cell.ID)}
                          className="bg-slate-50 dark:bg-slate-800/60 cursor-pointer select-none hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <td colSpan={7} className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              {isCollapsed
                                ? <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                : <ChevronDown className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              }
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">{cell.NAME}</span>
                              <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-700 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-600 ml-1">
                                {cellOps.length} station{cellOps.length !== 1 ? 's' : ''}
                              </span>
                            </div>
                          </td>
                        </tr>
                        {/* Station rows */}
                        {!isCollapsed && cellOps.map((op) => {
                          const parentGroup = groups.find(g => g.id === op.id_GROUP);
                          const isSelected = selectedOp?.ID === op.ID;
                          return (
                            <tr
                              key={op.ID}
                              onClick={() => { setSelectedOp(op); setSelectedFromTree(true); }}
                              className={`group cursor-pointer transition-colors border-b border-slate-50 dark:border-slate-800/60 last:border-0 ${
                                isSelected
                                  ? 'bg-sky-50/70 dark:bg-sky-900/20'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              {/* Structure Node */}
                              <td className={`px-4 py-3 transition-all ${
                                isSelected ? 'border-l-[3px] border-l-sky-500 pl-3.5' : 'border-l-[3px] border-l-transparent'
                              }`}>
                                <div className="flex items-center gap-2.5">
                                  <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                                    isSelected ? 'bg-sky-100 dark:bg-sky-900/40' : 'bg-slate-100 dark:bg-slate-800'
                                  }`}>
                                    <Cpu className={`w-3.5 h-3.5 ${isSelected ? 'text-sky-500' : 'text-slate-400 dark:text-slate-500'}`} />
                                  </div>
                                  <div>
                                    <span className="font-bold text-slate-900 dark:text-slate-100 block leading-tight">{op.StationName}</span>
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                      {parentGroup?.Description || 'UNKNOWN GROUP'}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              {/* Station ID */}
                              <td className="px-4 py-3">
                                <span className="font-mono font-bold text-[11px] text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg">
                                  {op.StationID}
                                </span>
                              </td>
                              {/* OP Code */}
                              <td className="px-4 py-3">
                                <span className="bg-[#0B192C]/8 dark:bg-white/8 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold">
                                  OP {op.StationOP}
                                </span>
                              </td>
                              {/* Assembly */}
                              <td className="px-4 py-3">
                                {parentGroup?.AssemblyName ? (
                                  <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 px-2.5 py-1 rounded-lg">
                                    {parentGroup.AssemblyName}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-300 dark:text-slate-600">—</span>
                                )}
                              </td>
                              {/* Mapped */}
                              <td className="px-4 py-3">
                                {mappedGroupIds.has(parentGroup?.id ?? -1) ? (
                                  <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Mapped
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-slate-300 dark:text-slate-600">—</span>
                                )}
                              </td>
                              {/* Status */}
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap gap-1">
                                  {op.Deleted === 0 ? (
                                    <span className="flex items-center gap-1 text-[9px] bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full font-extrabold">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                                      ONLINE
                                    </span>
                                  ) : (
                                    <span className="text-[9px] bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-full font-extrabold">
                                      DELETED
                                    </span>
                                  )}
                                  {op.DoNotMove === 1 && (
                                    <span className="flex items-center gap-1 text-[9px] bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-extrabold">
                                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                      SAFETY
                                    </span>
                                  )}
                                </div>
                              </td>
                              {/* Quick actions — visible on row hover */}
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onRunParse(op); }}
                                    title="Run Parse"
                                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[9px] font-extrabold transition-all active:scale-95 shadow-sm cursor-pointer"
                                  >
                                    <PlayCircle className="w-3 h-3" />
                                    Parse
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); mappedGroupIds.has(parentGroup?.id ?? -1) ? onEditMapping(op) : onStartMapping(op); }}
                                    title={mappedGroupIds.has(parentGroup?.id ?? -1) ? 'Edit Mapping' : 'Map'}
                                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0B192C] hover:bg-slate-700 text-white text-[9px] font-extrabold transition-all active:scale-95 shadow-sm cursor-pointer"
                                  >
                                    <GitMerge className="w-3 h-3" />
                                    Map
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  });
                })() : (
                  <tr>
                    <td colSpan={7} className="py-20 text-center">
                      <div className="flex flex-col items-center gap-3 opacity-60">
                        <svg width="64" height="64" viewBox="0 0 64 64" fill="none" className="text-slate-300 dark:text-slate-700">
                          <rect x="8" y="16" width="48" height="36" rx="6" stroke="currentColor" strokeWidth="2" fill="none"/>
                          <path d="M8 24h48" stroke="currentColor" strokeWidth="2"/>
                          <path d="M20 32h8M20 40h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                          <circle cx="48" cy="38" r="8" fill="white" className="dark:fill-slate-900"/>
                          <path d="M44 38h8M48 34v8" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round"/>
                        </svg>
                        <p className="text-sm font-bold text-slate-400 dark:text-slate-500">No matching records</p>
                        <p className="text-xs text-slate-300 dark:text-slate-600 max-w-50">Try adjusting your search term or cell filter</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* DATABASE CATALOGS SECTION (Cells & Assembly Components) */}
        <div className="pt-6 border-t border-slate-100">
          <div className="mb-4">
            <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Database className="w-4.5 h-4.5 text-indigo-600 animate-pulse" />
              System Base Catalogs (Cells and Components)
            </h3>
            <p className="text-[11px] text-slate-400 font-semibold mt-1">
              List of physical cells and assembly components configured in the industrial database.
            </p>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-[11px] font-semibold text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500 animate-ping"></span>
                  Manufacturing Cells ({cells.length})
                </span>
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 rounded-full font-mono">
                  [TA_LINE_CELL]
                </span>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-55 overflow-y-auto pr-1">
                {cells.map(cell => (
                  <div key={cell.ID} className="bg-white dark:bg-slate-900 ring-1 ring-slate-200 dark:ring-slate-800 hover:shadow-md rounded-2xl p-3.5 flex items-center gap-3 transition-all shadow-sm">
                    <div className="w-9 h-9 rounded-full bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
                      <span className="text-xs font-bold text-sky-600 dark:text-sky-400 font-mono">#{cell.ID}</span>
                    </div>
                    <div className="truncate">
                      <span className="font-bold text-[12px] block text-slate-850 dark:text-white truncate">{cell.NAME}</span>
                      <span className="text-[9px] font-bold text-slate-400 dark:text-slate-550 uppercase tracking-wider block">Cell ID</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Components Panel */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-205 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                  Assembly Components ({assemblies.length})
                </span>
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 rounded-full font-mono">
                  [TA_ASSEMBLY_DEF]
                </span>
              </div>

              <div className="space-y-2.5 max-h-55 overflow-y-auto pr-1">
                {assemblies.map(asm => (
                  <div key={asm.id} className="bg-white dark:bg-slate-900 ring-1 ring-slate-200 dark:ring-slate-800 hover:shadow-md rounded-2xl p-3.5 flex items-center justify-between gap-4 transition-all shadow-sm">
                    <div className="flex items-center gap-3 truncate">
                      <div className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 font-mono">ID {asm.id}</span>
                      </div>
                      <div className="truncate">
                        <span className="font-bold text-[11px] block text-slate-850 dark:text-slate-100 truncate">{asm.Name}</span>
                        <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 truncate block">{asm.Description || 'No description'}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col gap-1 text-[9px] font-bold">
                      <span className="bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-350 px-2 py-0.5 rounded-full">
                        Parent: {asm.Parent || 'NONE'}
                      </span>
                      <span className="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full border border-indigo-100/10">
                        Serial Len: {asm.SerialLength !== null ? asm.SerialLength : 'ANY'}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
          </div>
        </div>

      </section>

      {/* STATION DETAIL MODAL */}
      <AnimatePresence>
      {selectedOp && selectedFromTree && (
        <>
          {/* Backdrop — covers entire screen including sidebar */}
          <motion.div
            key="station-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setSelectedFromTree(false)}
            className="fixed inset-0 z-60 bg-black/50 backdrop-blur-sm"
          />

          {/* Modal panel — floating, ~88vh, centered vertically */}
          <motion.div
            key="station-modal"
            initial={{ opacity: 0, x: 40, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed right-5 top-1/2 -translate-y-1/2 h-[88vh] max-h-195 w-full max-w-md z-61 bg-white dark:bg-slate-950 shadow-2xl rounded-3xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between px-7 pt-7 pb-5 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                </div>
                <div>
                  <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
                    {selectedOp.StationName}
                  </h2>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                    Station specs &amp; configuration
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFromTree(false)}
                className="text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ml-3"
              >
                Close
              </button>
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar px-7 py-6 space-y-5">

              {/* Identity row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-100 dark:border-slate-800">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">Station ID</span>
                  <span className="font-mono font-bold text-[11px] text-slate-800 dark:text-slate-100">{selectedOp.StationID}</span>
                </div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-100 dark:border-slate-800">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">OP Code</span>
                  <span className="font-mono font-bold text-[11px] text-slate-800 dark:text-slate-100">OP {selectedOp.StationOP}</span>
                </div>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-100 dark:border-slate-800">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">Status</span>
                  {selectedOp.Deleted === 0 ? (
                    <span className="flex items-center gap-1 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>Online
                    </span>
                  ) : (
                    <span className="text-[10px] font-extrabold text-rose-500">Deleted</span>
                  )}
                </div>
              </div>

              {/* Hierarchy Paths */}
              <div>
                <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-3">Relational Hierarchy</h3>
                <div className="space-y-2.5">
                  <div className="flex justify-between items-center py-2.5 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Database container</span>
                    <span className="font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">[{targetDb}].[dbo]</span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Operation group</span>
                    <span className="font-mono font-bold text-[10px] text-indigo-600 dark:text-indigo-400">ID {selectedOp.id_GROUP}</span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Assembly def</span>
                    <span className="font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">
                      {groups.find(g => g.id === selectedOp.id_GROUP)?.AssemblyName || 'T_BUSH'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Complex FTQ</span>
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                      selectedOp.Complex_FTQ === 1
                        ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/50'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}>
                      {selectedOp.Complex_FTQ === 1 ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  {selectedOp.DoNotMove === 1 && (
                    <div className="flex items-center gap-2 py-2.5 px-4 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-100 dark:border-amber-900/40">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-[11px] font-extrabold text-amber-700 dark:text-amber-400">Safety Lock — station is locked from movement</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Assembly Component */}
              {(() => {
                const parentGroup = groups.find(g => g.id === selectedOp.id_GROUP);
                const activeAssembly = assemblies.find(asm => asm.Name === parentGroup?.AssemblyName);
                const subComponents = assemblies.filter(asm => asm.Parent === activeAssembly?.Name);
                return (
                  <div>
                    <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-3">Assembly Component</h3>
                    {activeAssembly ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between py-2.5 px-4 bg-indigo-50 dark:bg-indigo-950/20 rounded-xl border border-indigo-100 dark:border-indigo-900/40">
                          <span className="font-mono font-bold text-[11px] text-indigo-700 dark:text-indigo-300">{activeAssembly.Name}</span>
                          <span className="text-[10px] text-indigo-500 dark:text-indigo-400 truncate ml-2 max-w-36">{activeAssembly.Description || 'No description'}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="py-2.5 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">Level</span>
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              {activeAssembly.Parent ? `Sub (${activeAssembly.Parent})` : 'Main Assembly'}
                            </span>
                          </div>
                          <div className="py-2.5 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">Traceability</span>
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              {activeAssembly.MainSerial ? `Serial (${activeAssembly.SerialLength || 'Any'} dg)` : 'Lot/Group'}
                            </span>
                          </div>
                        </div>
                        {subComponents.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block px-1">
                              Child components ({subComponents.length})
                            </span>
                            {subComponents.map(sub => (
                              <div key={sub.id} className="flex items-center justify-between py-2 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                                <span className="font-mono font-semibold text-[10px] text-indigo-600 dark:text-indigo-400">{sub.Name}</span>
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate ml-2 max-w-36">{sub.Description}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 py-3 px-4 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-100 dark:border-amber-900/40 text-[11px] text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        No assembly registered in [TA_ASSEMBLY_DEF] for this station.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Mapping Headers */}
              <div>
                <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
                  <List className="w-3.5 h-3.5" />
                  Mapping Headers
                  {mappingHeaders.length > 0 && (
                    <span className="ml-auto text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded-full">
                      {mappingHeaders.length} cols
                    </span>
                  )}
                </h3>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 px-4 py-2.5 font-mono text-[10px] text-slate-500 dark:text-slate-400 mb-2">
                  [dbo].[TA_LINE_OPERATION_MAP] — id_GROUP = <span className="text-amber-600 dark:text-amber-400 font-bold">{selectedOp.id_GROUP}</span>
                </div>
                {headersLoading ? (
                  <div className="flex items-center gap-2 py-2 px-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                    <span className="text-[10px] text-slate-400 font-semibold">Loading…</span>
                  </div>
                ) : headersError ? (
                  <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 rounded-xl p-3">
                    <p className="text-[9px] font-bold text-rose-500">Error loading headers</p>
                    <p className="text-[9px] text-rose-400 mt-0.5 font-mono break-all">{headersError}</p>
                  </div>
                ) : mappingHeaders.length === 0 ? (
                  <div className="flex items-center gap-2 py-3 px-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                    <Hash className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">Not mapped yet</span>
                  </div>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto custom-scrollbar">
                    {mappingHeaders.map((header, i) => (
                      <div key={i} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl px-3 py-2">
                        <span className="text-[9px] font-bold text-slate-300 dark:text-slate-600 font-mono w-4 text-right shrink-0">{i + 1}</span>
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 font-mono truncate">{header}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SQL snippet */}
              <div>
                <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mb-3">SQL Context</h3>
                <div className="bg-[#0B192C] dark:bg-slate-900 rounded-2xl p-4 font-mono text-[10px] leading-relaxed border border-slate-800">
                  <pre className="overflow-x-auto text-slate-300">
{`SELECT * FROM [${targetDb}].[dbo].[TA_LINE_OPERATION]
WHERE [StationID] = '${selectedOp.StationID}';`}
                  </pre>
                </div>
              </div>

            </div>

            {/* Footer actions */}
            <div className="shrink-0 px-7 py-5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => onRunParse(selectedOp)}
                  className="flex-1 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Terminal className="w-4 h-4" /> Run Parse SP
                </button>
                {mappedGroupIds.has(selectedOp.id_GROUP) ? (
                  <button
                    type="button"
                    onClick={() => onEditMapping(selectedOp)}
                    className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" /> Edit Mapping
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartMapping(selectedOp)}
                    className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Map className="w-4 h-4" /> Start Mapping
                  </button>
                )}
              </div>
              {userRole === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    if(confirm(`Are you sure you want to physically delete station ${selectedOp.StationID}?`)) {
                      onDeleteOperation(selectedOp.ID);
                      onToast(`Station ${selectedOp.StationID} deleted.`, 'success');
                    }
                  }}
                  className="w-full bg-rose-50 dark:bg-rose-950/20 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/40 font-bold text-xs py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" /> Delete Station from DB
                </button>
              )}
            </div>
          </motion.div>
        </>
      )}
      </AnimatePresence>

    </div>
  );
}


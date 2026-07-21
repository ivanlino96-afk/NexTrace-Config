import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  Layers, 
  Activity, 
  Database, 
  MapPin, 
  Trash2, 
  Edit, 
  Network, 
  Cpu, 
  Zap, 
  TrendingUp, 
  Thermometer, 
  Lock,
  Unlock,
  Eye,
  Settings,
  HelpCircle
} from 'lucide-react';
import { LineCell, LineGroup, AssemblyDef, LineOperation } from '../../domain/entities';
import { useDatabase } from '../context/DatabaseContext';

interface DashboardProps {
  cells: LineCell[];
  groups: LineGroup[];
  assemblies: AssemblyDef[];
  operations: LineOperation[];
  onDeleteOperation: (id: number) => void;
  onStartWizard: () => void;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  userRole: 'admin' | 'engineer';
  setUserRole: (role: 'admin' | 'engineer') => void;
  dbName?: string;
}

export default function Dashboard({ 
  cells: propsCells, 
  groups: propsGroups, 
  assemblies: propsAssemblies, 
  operations: propsOperations, 
  onDeleteOperation, 
  onStartWizard,
  onToast,
  userRole,
  setUserRole,
  dbName: propsDbName
}: DashboardProps) {
  const context = useDatabase();
  const cells = context?.cells || propsCells;
  const groups = context?.groups || propsGroups;
  const assemblies = context?.assemblies || propsAssemblies;
  const operations = context?.operations || propsOperations;
  const targetDb = context?.targetDb || propsDbName || 'NexTrace_CD6';
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCellFilter, setSelectedCellFilter] = useState<string>('All');
  const [selectedOp, setSelectedOp] = useState<LineOperation | null>(operations[0] || null);
  
  const [dashboardView, setDashboardView] = useState<'tree' | 'topology'>('tree');
  const [activeCellId, setActiveCellId] = useState<number | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);

  useEffect(() => {
    if (cells.length > 0 && activeCellId === null) {
      setActiveCellId(cells[0].ID);
    }
  }, [cells, activeCellId]);

  useEffect(() => {
    if (activeCellId !== null) {
      const cellGroups = groups.filter(g => g.id_CELL === activeCellId);
      if (cellGroups.length > 0) {
        if (activeGroupId === null || !cellGroups.some(g => g.id === activeGroupId)) {
          setActiveGroupId(cellGroups[0].id);
        }
      } else {
        setActiveGroupId(null);
      }
    }
  }, [activeCellId, groups, activeGroupId]);

  useEffect(() => {
    if (selectedCellFilter !== 'All') {
      setActiveCellId(Number(selectedCellFilter));
    }
  }, [selectedCellFilter]);
  
  // Keep selectedOperation synchronized if list updates
  useEffect(() => {
    if (operations.length > 0) {
      if (!selectedOp || !operations.some(op => op.ID === selectedOp.ID)) {
        setSelectedOp(operations[0]);
      } else {
        const fresh = operations.find(op => op.ID === selectedOp.ID);
        if (fresh) setSelectedOp(fresh);
      }
    } else {
      setSelectedOp(null);
    }
  }, [operations, selectedOp]);

  // Compute stats
  const totalCells = cells.length;
  const totalGroups = groups.length;
  const totalMachines = operations.length;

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
    <div className="flex-1 flex flex-col lg:flex-row w-full mx-auto bg-[#F9FAFB] dark:bg-slate-950 min-h-[calc(100vh-5.5rem)] overflow-hidden transition-colors">
      
      {/* 1. MAIN PANEL: STATS, FILTERS, HIERARCHICAL GRID */}
      <section className="flex-1 px-6 md:px-12 py-8 overflow-y-auto custom-scrollbar border-r border-slate-205 dark:border-slate-800">
        
        {/* Welcome Header & Role Selector */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 mb-1">
              NexTrace Hierarchy Monitor
            </h1>
            <p className="text-slate-400 dark:text-slate-500 text-xs font-bold uppercase tracking-wider">
              System Instance: <span className="text-sky-600 dark:text-sky-400 font-extrabold">[{targetDb}]</span> • Active Plant Grid
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Simple Role Switcher Widget */}
            <div className="bg-slate-100 dark:bg-slate-950 p-1 rounded-xl flex items-center border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setUserRole('engineer');
                  onToast('Switched to Process Engineer Role (Wizard & Dashboard Access)', 'info');
                }}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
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
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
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
              className="flex items-center justify-center gap-2 bg-sky-600 hover:bg-sky-700 text-white px-5 py-2.5 rounded-2xl text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Machine Wizard
            </button>
          </div>
        </div>

        {/* Premium KPI Cards with Donut Rings */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">

          {/* Cells */}
          {(() => {
            const pct = totalCells === 0 ? 0 : Math.min(100, totalCells * 12);
            const r = 20; const circ = 2 * Math.PI * r;
            const offset = circ - (pct / 100) * circ;
            return (
              <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-sky-900/30 rounded-3xl p-5 flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest font-mono block">Total Cells (L2)</span>
                  <p className="text-4xl font-black text-slate-900 dark:text-slate-50 mt-1 tabular-nums">{totalCells}</p>
                  <span className="text-[10px] font-bold text-sky-500 dark:text-sky-400 mt-1 block">Production sectors</span>
                </div>
                <div className="relative w-14 h-14 shrink-0">
                  <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                    <circle cx="25" cy="25" r={r} fill="none" stroke="#e0f2fe" strokeWidth="5" />
                    <circle cx="25" cy="25" r={r} fill="none" stroke="#0ea5e9" strokeWidth="5"
                      strokeDasharray={circ} strokeDashoffset={offset}
                      strokeLinecap="round" className="transition-all duration-1000" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Layers className="w-4 h-4 text-sky-500" />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Groups */}
          {(() => {
            const pct = totalGroups === 0 ? 0 : Math.min(100, totalGroups * 8);
            const r = 20; const circ = 2 * Math.PI * r;
            const offset = circ - (pct / 100) * circ;
            return (
              <div className="bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/30 rounded-3xl p-5 flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest font-mono block">Op Groups (L3)</span>
                  <p className="text-4xl font-black text-slate-900 dark:text-slate-50 mt-1 tabular-nums">{totalGroups}</p>
                  <span className="text-[10px] font-bold text-indigo-500 dark:text-indigo-400 mt-1 block">Operation clusters</span>
                </div>
                <div className="relative w-14 h-14 shrink-0">
                  <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                    <circle cx="25" cy="25" r={r} fill="none" stroke="#e0e7ff" strokeWidth="5" />
                    <circle cx="25" cy="25" r={r} fill="none" stroke="#818cf8" strokeWidth="5"
                      strokeDasharray={circ} strokeDashoffset={offset}
                      strokeLinecap="round" className="transition-all duration-1000" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Cpu className="w-4 h-4 text-indigo-500" />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Stations */}
          {(() => {
            const pct = totalMachines === 0 ? 0 : Math.min(100, totalMachines * 3);
            const r = 20; const circ = 2 * Math.PI * r;
            const offset = circ - (pct / 100) * circ;
            return (
              <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-900/30 rounded-3xl p-5 flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest font-mono block">Active Stations (L4)</span>
                  <p className="text-4xl font-black text-slate-900 dark:text-slate-50 mt-1 tabular-nums">{totalMachines}</p>
                  <span className="text-[10px] font-bold text-emerald-500 dark:text-emerald-400 mt-1 block">Registered machines</span>
                </div>
                <div className="relative w-14 h-14 shrink-0">
                  <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
                    <circle cx="25" cy="25" r={r} fill="none" stroke="#d1fae5" strokeWidth="5" />
                    <circle cx="25" cy="25" r={r} fill="none" stroke="#34d399" strokeWidth="5"
                      strokeDasharray={circ} strokeDashoffset={offset}
                      strokeLinecap="round" className="transition-all duration-1000" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Activity className="w-4 h-4 text-emerald-500" />
                  </div>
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
              className="w-full bg-white dark:bg-slate-900 border-2 border-transparent dark:border-transparent focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 rounded-2xl pl-13 pr-4 py-4 text-xs sm:text-sm font-bold shadow-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none transition-all"
            />
          </div>
        </div>

        {/* Cell Filter selection (Auto-adjustable Multi-line Layout) */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-start gap-3">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0 sm:mt-2.5">
            Filter by Cell:
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedCellFilter('All')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-tight transition-all cursor-pointer ${
                selectedCellFilter === 'All'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-650 dark:text-white border border-slate-200 dark:border-slate-800'
              }`}
            >
              All Cells
            </button>
            {cells.map((cell) => (
              <button
                key={cell.ID}
                onClick={() => setSelectedCellFilter(String(cell.ID))}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-tight transition-all cursor-pointer ${
                  selectedCellFilter === String(cell.ID)
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-650 dark:text-white border border-slate-200 dark:border-slate-800'
                }`}
              >
                {cell.NAME}
              </button>
            ))}
          </div>
        </div>

        {/* Toggle Bar Container */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[1.5rem] p-3 flex flex-col sm:flex-row items-center justify-between shadow-xs gap-3">
          <div className="bg-slate-50 dark:bg-slate-950 p-1 rounded-xl flex items-center border border-slate-100 dark:border-slate-800 text-xs font-bold gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setDashboardView('tree')}
              className={`px-4 py-2 rounded-lg transition-all flex items-center gap-2 cursor-pointer uppercase tracking-wider font-extrabold text-[10px] w-full sm:w-auto justify-center ${
                dashboardView === 'tree'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Hierarchical Tree List
            </button>
            <button
              type="button"
              onClick={() => setDashboardView('topology')}
              className={`px-4 py-2 rounded-lg transition-all flex items-center gap-2 cursor-pointer uppercase tracking-wider font-extrabold text-[10px] w-full sm:w-auto justify-center ${
                dashboardView === 'topology'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Network className="w-3.5 h-3.5" /> Interactive Topology Map
            </button>
          </div>
          <div className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mr-2 text-center sm:text-right shrink-0">
            Showing {filteredOperations.length} of {operations.length} Stations
          </div>
        </div>

        {/* VIEW 1: Hierarchical Tree List (Standard Table) */}
        {dashboardView === 'tree' && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                    <th className="p-4">Structure Node</th>
                    <th className="p-4">Station ID</th>
                    <th className="p-4">OP Code</th>
                    <th className="p-4">Associated Component</th>
                    <th className="p-4">Status / Safety</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                  {filteredOperations.length > 0 ? (
                    filteredOperations.map((op) => {
                      const parentGroup = groups.find(g => g.id === op.id_GROUP);
                      const parentCell = cells.find(c => c.ID === parentGroup?.id_CELL);
                      const isSelected = selectedOp?.ID === op.ID;

                      return (
                        <tr 
                          key={op.ID}
                          onClick={() => setSelectedOp(op)}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors ${
                            isSelected ? 'bg-sky-50/30 dark:bg-sky-950/20 font-semibold' : ''
                          }`}
                        >
                          <td className={`p-4 transition-all ${
                            isSelected ? 'border-l-4 border-l-sky-600 pl-3.5' : 'border-l-4 border-l-transparent'
                          }`}>
                            <div className="flex flex-col">
                              <span className="font-extrabold text-slate-900 dark:text-slate-100">{op.StationName}</span>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                                {parentCell?.NAME || 'UNKNOWN CELL'} → {parentGroup?.Description || 'UNKNOWN GROUP'}
                              </span>
                            </div>
                          </td>
                          <td className="p-4 font-mono font-bold text-sky-700 dark:text-sky-400">
                            {op.StationID}
                          </td>
                          <td className="p-4">
                            <span className="bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-md font-mono text-[10px]">
                              OP {op.StationOP}
                            </span>
                          </td>
                          <td className="p-4">
                            <span className="font-semibold text-slate-600 dark:text-slate-350 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded">
                              {parentGroup?.AssemblyName || 'NONE'}
                            </span>
                          </td>
                          <td className="p-4">
                            <div className="flex flex-wrap gap-1">
                              {op.Deleted === 0 ? (
                                <span className="flex items-center gap-1 text-[9px] bg-emerald-50 border border-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold">
                                  <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></span>
                                  ONLINE
                                </span>
                              ) : (
                                <span className="text-[9px] bg-rose-50 text-rose-600 px-2 py-0.5 rounded-full font-bold">
                                  DELETED
                                </span>
                              )}
                              {op.DoNotMove === 1 && (
                                <span className="text-[9px] bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded-full font-bold">
                                  SAFETY LOCK
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-20 text-center">
                        <div className="flex flex-col items-center gap-3 opacity-60">
                          <svg width="64" height="64" viewBox="0 0 64 64" fill="none" className="text-slate-300 dark:text-slate-700">
                            <rect x="8" y="16" width="48" height="36" rx="6" stroke="currentColor" strokeWidth="2" fill="none"/>
                            <path d="M8 24h48" stroke="currentColor" strokeWidth="2"/>
                            <path d="M20 32h8M20 40h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                            <circle cx="48" cy="38" r="8" fill="white" className="dark:fill-slate-900"/>
                            <path d="M44 38h8M48 34v8" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round"/>
                          </svg>
                          <p className="text-sm font-bold text-slate-400 dark:text-slate-500">No matching records</p>
                          <p className="text-xs text-slate-300 dark:text-slate-600 max-w-[200px]">Try adjusting your search term or cell filter</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
             {/* VIEW 2: Interactive Topology Map (3 Columns with cascading selection & custom left border styling) */}
        {dashboardView === 'topology' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 overflow-x-auto min-w-[750px] items-start pb-4">
            
            {/* L2: ACTIVE CELLS */}
            <div className="space-y-3.5 flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">• L2: ACTIVE CELLS</span>
                {activeCellId !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCellId(null);
                      setActiveGroupId(null);
                      setSelectedOp(null);
                    }}
                    className="text-[9.5px] font-bold text-sky-600 hover:text-sky-855 uppercase tracking-wider cursor-pointer bg-transparent border-0"
                  >
                    See All
                  </button>
                )}
              </div>
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
                {cells
                  .filter(cell => activeCellId === null || cell.ID === activeCellId)
                  .map(cell => {
                    const isSelected = activeCellId === cell.ID;
                    const alignedGroupsCount = groups.filter(g => g.id_CELL === cell.ID).length;

                    return (
                      <div
                        key={cell.ID}
                        onClick={() => {
                          if (activeCellId === cell.ID) {
                            // Toggle deselect
                            setActiveCellId(null);
                            setActiveGroupId(null);
                            setSelectedOp(null);
                          } else {
                            setActiveCellId(cell.ID);
                            const cellGrps = groups.filter(g => g.id_CELL === cell.ID);
                            if (cellGrps.length > 0) {
                              setActiveGroupId(cellGrps[0].id);
                              const grpOps = operations.filter(op => op.id_GROUP === cellGrps[0].id);
                              setSelectedOp(grpOps.length > 0 ? grpOps[0] : null);
                            } else {
                              setActiveGroupId(null);
                              setSelectedOp(null);
                            }
                          }
                        }}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between min-h-[110px] ${
                          isSelected 
                            ? 'border-sky-500 bg-sky-50/20 dark:bg-sky-950/20 border-l-[6px] border-l-sky-500 shadow-md scale-[1.01]' 
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50/50 dark:hover:bg-slate-850/50'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <span className="font-extrabold text-[13px] text-slate-855 dark:text-white block">{cell.NAME}</span>
                            <span className="text-[9.5px] font-bold text-slate-400 dark:text-slate-500 mt-1 block">DB-CELL-ID: {cell.ID}</span>
                          </div>
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-sky-650 text-white' : 'bg-slate-100 dark:bg-slate-950 text-slate-500 dark:text-slate-400'
                          }`}>
                            <Layers className="w-4 h-4" />
                          </div>
                        </div>
                        <div className="border-t border-slate-100/80 dark:border-slate-800 pt-2 flex items-center justify-between text-[11px] mt-3">
                          <span className="text-slate-400 dark:text-slate-500 font-medium">OP Groups aligned:</span>
                          <span className="font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded-full">{alignedGroupsCount}</span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* L3: OPERATION GROUPS */}
            <div className="space-y-3.5 flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest font-mono">• L3: OPERATION GROUPS</span>
                {activeGroupId !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGroupId(null);
                      setSelectedOp(null);
                    }}
                    className="text-[9.5px] font-bold text-sky-600 hover:text-sky-850 uppercase tracking-wider cursor-pointer bg-transparent border-0"
                  >
                    See All
                  </button>
                )}
              </div>
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
                {groups
                  .filter(g => activeCellId === null || g.id_CELL === activeCellId)
                  .filter(g => activeGroupId === null || g.id === activeGroupId)
                  .map(group => {
                    const isSelected = activeGroupId === group.id;
                    const alignedOpsCount = operations.filter(op => op.id_GROUP === group.id).length;

                    return (
                      <div
                        key={group.id}
                        onClick={() => {
                          if (activeGroupId === group.id) {
                            setActiveGroupId(null);
                            setSelectedOp(null);
                          } else {
                            setActiveGroupId(group.id);
                            const grpOps = operations.filter(op => op.id_GROUP === group.id);
                            setSelectedOp(grpOps.length > 0 ? grpOps[0] : null);
                          }
                        }}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between min-h-[110px] ${
                          isSelected 
                            ? 'border-sky-500 bg-sky-50/20 dark:bg-sky-950/20 border-l-[6px] border-l-sky-500 shadow-md scale-[1.01]' 
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50/50 dark:hover:bg-slate-850/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="truncate">
                            <span className="font-extrabold text-[12px] text-slate-850 dark:text-slate-100 block truncate" title={group.Description}>
                              {group.Description}
                            </span>
                            <span className="text-[9.5px] font-mono font-bold text-slate-400 dark:text-slate-500 mt-1 block">OP_CODE: {group.OP}</span>
                          </div>
                          <span className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-105 dark:border-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[8.5px] font-extrabold px-2 py-0.5 rounded-md font-mono shrink-0">
                            {group.AssemblyName}
                          </span>
                        </div>
                        <div className="border-t border-slate-100/80 dark:border-slate-805 pt-2 flex items-center justify-between text-[11px] mt-3">
                          <span className="text-slate-400 dark:text-slate-500 font-medium">Active Stations:</span>
                          <span className="font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded-full">{alignedOpsCount}</span>
                        </div>
                      </div>
                    );
                  })}
                {groups.filter(g => activeCellId === null || g.id_CELL === activeCellId).length === 0 && (
                  <div className="py-12 text-center flex flex-col items-center gap-3 opacity-60">
                    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" className="text-slate-300 dark:text-slate-700">
                      <rect x="6" y="14" width="36" height="26" rx="5" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                      <path d="M14 22h10M14 29h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                      <path d="M32 22v10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                    <p className="text-xs font-bold text-slate-400 dark:text-slate-500">No groups for this cell</p>
                  </div>
                )}
              </div>
            </div>

            {/* L4: STATION NODES */}
            <div className="space-y-3.5 flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest font-mono">• L4: STATION NODES</span>
                {selectedOp !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOp(null);
                    }}
                    className="text-[9.5px] font-bold text-sky-600 hover:text-sky-850 uppercase tracking-wider cursor-pointer bg-transparent border-0"
                  >
                    See All
                  </button>
                )}
              </div>
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1 custom-scrollbar">
                {operations
                  .filter(op => {
                    const matchesSearch = searchTerm === '' ||
                      op.StationID.toLowerCase().includes(searchTerm.toLowerCase()) ||
                      op.StationName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                      String(op.StationOP).includes(searchTerm);
                    const matchesGroup = activeGroupId === null || op.id_GROUP === activeGroupId;
                    return matchesGroup && matchesSearch;
                  })
                  .filter(op => selectedOp === null || op.ID === selectedOp.ID)
                  .map(op => {
                    const isSelected = selectedOp?.ID === op.ID;
                    const parentGroup = groups.find(g => g.id === op.id_GROUP);

                    return (
                      <div
                        key={op.ID}
                        onClick={() => {
                          if (selectedOp?.ID === op.ID) {
                            setSelectedOp(null);
                          } else {
                            setSelectedOp(op);
                          }
                        }}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-3.5 relative ${
                          isSelected 
                            ? 'border-sky-500 bg-sky-50/20 dark:bg-sky-950/20 border-l-[6px] border-l-sky-500 shadow-md scale-[1.01]' 
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50/50 dark:hover:bg-slate-850/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 truncate">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                              isSelected ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-950 text-slate-500 dark:text-slate-400'
                            }`}>
                              <Activity className="w-4 h-4" />
                            </div>
                            <div className="truncate">
                              <span className="font-extrabold text-[12.5px] text-slate-855 dark:text-slate-100 block truncate animate-fade-in" title={op.StationName}>
                                {op.StationName}
                              </span>
                              <span className="text-[9.5px] font-mono text-slate-450 dark:text-slate-500 mt-1 block">
                                {op.StationID} • OP {op.StationOP}
                              </span>
                            </div>
                          </div>
                          
                          <span className={`text-[8.5px] font-black uppercase px-2 py-0.5 rounded-md ${
                            op.Deleted === 0 
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-350 border border-emerald-100 dark:border-emerald-900/30' 
                              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-350 border border-rose-100 dark:border-rose-900/30'
                          }`}>
                            {op.Deleted === 0 ? 'ONLINE' : 'DELETED'}
                          </span>
                        </div>

                        <div className="border-t border-slate-100/80 dark:border-slate-800 pt-2 flex items-center justify-between text-[10px] font-bold text-slate-400 dark:text-slate-500">
                          <span>Group Path:</span>
                          <span className="text-slate-600 dark:text-slate-350 truncate max-w-[190px] uppercase font-mono tracking-wider">{parentGroup?.Description || 'N/A'}</span>
                        </div>
                      </div>
                    );
                  })}
                {operations.filter(op => activeGroupId === null || op.id_GROUP === activeGroupId).length === 0 && (
                  <div className="py-12 text-center flex flex-col items-center gap-3 opacity-60">
                    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" className="text-slate-300 dark:text-slate-700">
                      <rect x="8" y="8" width="32" height="32" rx="6" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                      <circle cx="24" cy="24" r="6" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                      <path d="M24 14v4M24 30v4M14 24h4M30 24h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                    <p className="text-xs font-bold text-slate-400 dark:text-slate-500">No stations in this group</p>
                  </div>
                )}
              </div>
            </div>

          </div>
        )}

        {/* DATABASE CATALOGS SECTION (Cells & Assembly Components) */}
        <div className="pt-6 border-t border-slate-100">
          <div className="mb-4">
            <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Database className="w-4.5 h-4.5 text-indigo-600 animate-pulse" />
              System Base Catalogs (Cells and Components)
            </h3>
            <p className="text-[11px] text-slate-400 font-semibold mt-1">
              List of physical cells and assembly components configured in the industrial database.
            </p>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-[11px] font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500 animate-ping"></span>
                  Manufacturing Cells ({cells.length})
                </span>
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 rounded-full font-mono">
                  [TA_LINE_CELL]
                </span>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[220px] overflow-y-auto pr-1">
                {cells.map(cell => (
                  <div key={cell.ID} className="bg-slate-50 dark:bg-slate-950 border border-sky-200 dark:border-sky-900/30 hover:border-sky-400 hover:bg-sky-50/10 dark:hover:bg-slate-900/50 rounded-2xl p-3.5 flex items-center gap-3 transition-all">
                    <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center shrink-0">
                      <span className="text-xs font-extrabold text-sky-700 dark:text-sky-400 font-mono">#{cell.ID}</span>
                    </div>
                    <div className="truncate">
                      <span className="font-extrabold text-[12px] block text-slate-850 dark:text-white truncate">{cell.NAME}</span>
                      <span className="text-[9px] font-bold text-slate-400 dark:text-slate-550 uppercase tracking-wider block">Cell ID</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Components Panel */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-[11px] font-black text-slate-800 dark:text-slate-205 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                  Assembly Components ({assemblies.length})
                </span>
                <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 rounded-full font-mono">
                  [TA_ASSEMBLY_DEF]
                </span>
              </div>

              <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                {assemblies.map(asm => (
                  <div key={asm.id} className="bg-slate-50 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-900/30 hover:border-indigo-400 hover:bg-indigo-50/10 dark:hover:bg-slate-900/50 rounded-2xl p-3.5 flex items-center justify-between gap-4 transition-all">
                    <div className="flex items-center gap-3 truncate">
                      <div className="w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-black text-indigo-700 dark:text-indigo-400 font-mono">ID {asm.id}</span>
                      </div>
                      <div className="truncate">
                        <span className="font-extrabold text-[12px] block text-slate-850 dark:text-slate-100 truncate">{asm.Name}</span>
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

      {/* 2. SIDEBAR PANEL: CONTROL ROOM DETAILS */}
      {selectedOp ? (
        <aside className="w-full lg:w-[460px] bg-[#0B1329] border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col relative overflow-hidden shrink-0 p-6 md:p-8 justify-between">
          
          <div className="space-y-6 overflow-y-auto custom-scrollbar flex-1 pr-1">
            
            {/* Header: Station title */}
            <div className="flex justify-between items-start border-b border-slate-800 pb-4">
              <div>
                <p className="text-[9px] text-sky-400 font-extrabold uppercase tracking-widest">Selected Station Specs</p>
                <h3 className="text-base font-black text-white mt-1 truncate max-w-[260px]">
                  {selectedOp.StationName}
                </h3>
              </div>
              <span className="bg-sky-600 text-white font-mono font-bold text-[10px] px-2.5 py-1 rounded-lg">
                {selectedOp.StationID}
              </span>
            </div>

            {/* Logical parent mapping */}
            <div className="space-y-3.5 bg-[#0f172a] p-5 rounded-3xl border border-slate-800 shadow-xs">
              <h4 className="text-[10px] font-black tracking-widest text-slate-400 uppercase">
                ⚙️ Relational Hierarchy Paths
              </h4>
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-slate-500 text-[10px] block">Database System Container</span>
                  <span className="font-bold text-slate-200">[{targetDb}].[dbo].[TA_LINE_OPERATION]</span>
                </div>

                <div className="h-px bg-slate-800"></div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-500 text-[10px] block">Operation Group (id_GROUP)</span>
                    <span className="font-bold text-indigo-400">ID: {selectedOp.id_GROUP} (OP {selectedOp.StationOP})</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Comp Assembly Def</span>
                    <span className="font-bold text-slate-200">
                      {groups.find(g => g.id === selectedOp.id_GROUP)?.AssemblyName || 'T_BUSH'}
                    </span>
                  </div>
                </div>

                <div className="h-px bg-slate-800"></div>

                <div>
                  <span className="text-slate-500 text-[10px] block">Complex FTQ Verification Matrix</span>
                  <span className="font-bold text-slate-300">
                    {selectedOp.Complex_FTQ === 1 
                      ? 'Enabled (Evaluates scanner parameters before pass-bit)' 
                      : 'Disabled (Standard edge-trigger pass-bit)'}
                  </span>
                </div>
              </div>
            </div>

            {/* Component Assembly & Database Specs Section */}
            {(() => {
              const parentGroup = groups.find(g => g.id === selectedOp.id_GROUP);
              const activeAssembly = assemblies.find(asm => asm.Name === parentGroup?.AssemblyName);
              const subComponents = assemblies.filter(asm => asm.Parent === activeAssembly?.Name);

              return (
                <div className="space-y-3.5">
                  <h4 className="text-[10px] font-black tracking-widest text-sky-400 uppercase flex items-center gap-1">
                    <span>📦</span> Assembly Component Specifications
                  </h4>

                  {activeAssembly ? (
                    <div className="bg-[#0f172a] p-5 rounded-3xl border border-slate-800 space-y-4 shadow-xs">
                      
                      {/* Name & Description */}
                      <div>
                        <span className="text-slate-500 text-[9px] block uppercase tracking-wider font-bold">Componente Activo</span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="bg-indigo-950 text-indigo-300 border border-indigo-900/50 text-xs font-black px-2 py-0.5 rounded-lg font-mono">
                            {activeAssembly.Name}
                          </span>
                          <span className="font-extrabold text-slate-200 text-xs truncate">
                            {activeAssembly.Description || 'No description'}
                          </span>
                        </div>
                      </div>

                      <div className="h-px bg-slate-800"></div>

                      {/* Specs Grid */}
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="bg-slate-900/50 p-3 rounded-2xl border border-slate-800/80">
                          <span className="text-slate-500 text-[9px] block uppercase tracking-wider font-bold">Assembly Level</span>
                          <span className="font-bold text-slate-300 mt-1 block">
                            {activeAssembly.Parent ? `Sub-assembly of ${activeAssembly.Parent}` : 'Main Assembly'}
                          </span>
                        </div>
                        <div className="bg-slate-900/50 p-3 rounded-2xl border border-slate-800/80">
                          <span className="text-slate-500 text-[9px] block uppercase tracking-wider font-bold">Traceability Control</span>
                          <span className="font-bold text-slate-300 mt-1 block">
                            {activeAssembly.MainSerial ? `Mandatory Serial (${activeAssembly.SerialLength || 'Any'} dgs)` : 'Lot/Group Registry'}
                          </span>
                        </div>
                      </div>

                      {/* Sub-components / Child Assemblies */}
                      {subComponents.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-slate-500 text-[9px] block uppercase tracking-wider font-bold">
                            Child Components Assembled Here ({subComponents.length})
                          </span>
                          <div className="space-y-1.5">
                            {subComponents.map(sub => (
                              <div key={sub.id} className="flex items-center justify-between text-xs bg-indigo-950/40 border border-indigo-900/30 rounded-xl p-2.5">
                                <span className="font-mono font-black text-indigo-400 text-[11px]">{sub.Name}</span>
                                <span className="text-slate-300 truncate text-[11px] max-w-[200px]">{sub.Description}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {subComponents.length === 0 && (
                        <div>
                          <span className="text-slate-500 text-[9px] block uppercase tracking-wider font-bold">Child Sub-components</span>
                          <span className="text-slate-400 text-[11px] italic mt-0.5 block">
                            This component is a leaf node (contains no registered sub-components).
                          </span>
                        </div>
                      )}

                    </div>
                  ) : (
                    <div className="bg-amber-950/20 border border-amber-900/30 rounded-3xl p-5 text-xs text-amber-350 shadow-xs">
                      ⚠️ This station is assigned to a group with no specific assembly component registered in the table [TA_ASSEMBLY_DEF].
                    </div>
                  )}
                </div>
              );
            })()}

            {/* SQL Snippet box */}
            <div className="bg-[#0f172a] text-white rounded-3xl p-4 font-mono text-[10px] leading-relaxed shadow-md border border-slate-800">
              <span className="text-sky-400 font-bold block border-b border-slate-800 pb-1.5 mb-2 uppercase text-[9px] tracking-widest">
                SQL Query Context lookup
              </span>
              <pre className="overflow-x-auto text-slate-350">
{`SELECT * FROM [${targetDb}].[dbo].[TA_LINE_OPERATION] 
WHERE [StationID] = '${selectedOp.StationID}';`}
              </pre>
            </div>

            {/* Danger delete section */}
            {userRole === 'admin' && (
              <div className="pt-4 border-t border-slate-850">
                <button
                  onClick={() => {
                    if(confirm(`Are you sure you want to physically delete station ${selectedOp.StationID}?`)) {
                      onDeleteOperation(selectedOp.ID);
                      onToast(`Station ${selectedOp.StationID} deleted.`, 'success');
                    }
                  }}
                  className="w-full bg-rose-950/40 hover:bg-rose-900/40 text-rose-400 border border-rose-900/30 font-bold text-xs py-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" /> Delete Station from DB
                </button>
              </div>
            )}

          </div>

        </aside>
      ) : (
        <aside className="w-full lg:w-[460px] bg-[#0B1329] border-l border-slate-800 flex flex-col p-8 justify-center items-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-sky-950/60 border border-sky-900/40 flex items-center justify-center animate-float">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
              <rect x="4" y="6" width="24" height="20" rx="4" stroke="#38bdf8" strokeWidth="1.5" fill="none"/>
              <path d="M4 12h24" stroke="#38bdf8" strokeWidth="1.5"/>
              <circle cx="16" cy="21" r="3" stroke="#0ea5e9" strokeWidth="1.5" fill="none"/>
              <path d="M10 21h3M19 21h3" stroke="#0ea5e9" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>
          <div>
            <p className="text-sm font-black text-slate-200 mb-1">Select a Station</p>
            <p className="text-xs text-slate-500 max-w-[220px] leading-relaxed">
              Click any row in the hierarchy grid or topology map to view live Modbus registers and assembly specs.
            </p>
          </div>
        </aside>
      )}

    </div>
  );
}

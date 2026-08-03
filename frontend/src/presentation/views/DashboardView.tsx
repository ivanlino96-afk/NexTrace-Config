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
  MoreVertical,
  Folder,
  FolderPlus,
  Calendar,
  Box,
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
  const [openDropdownOpId, setOpenDropdownOpId] = useState<number | null>(null);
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

  // ─── 3D MODEL FOLDERS STATES & HANDLERS ───
  interface ModelFolder {
    id: string;
    name: string;
    filesCount: number;
    size: string;
    modelFile: string;
    modifyDate: string;
    cellId: number;
    avatars: string[];
    color: 'dark' | 'light';
  }

  const [folders, setFolders] = useState<ModelFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<ModelFolder | null>(null);
  const [isFolderDetailOpen, setIsFolderDetailOpen] = useState(false);
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);

  // Initialize folders once cells load
  useEffect(() => {
    if (cells.length > 0 && folders.length === 0) {
      setFolders([
        {
          id: 'folder-1',
          name: 'Dashboard Designs',
          filesCount: 62,
          size: '2.6 GB',
          modelFile: 'dashboard_main_v2.gltf',
          modifyDate: '2026-08-01 10:14',
          cellId: cells[0]?.ID ?? 1,
          avatars: ['IL', 'AG', 'JD'],
          color: 'dark',
        },
        {
          id: 'folder-2',
          name: 'Figma Files',
          filesCount: 202,
          size: '2.6 GB',
          modelFile: 'ui_hmi_layouts.obj',
          modifyDate: '2026-07-28 16:45',
          cellId: cells[1]?.ID ?? 2,
          avatars: ['AG', 'JD', 'FB', 'NL'],
          color: 'light',
        },
        {
          id: 'folder-3',
          name: 'Robot Arm CADs',
          filesCount: 12,
          size: '145 MB',
          modelFile: 'kuka_kr16_assembly.step',
          modifyDate: '2026-08-02 08:22',
          cellId: cells[0]?.ID ?? 1,
          avatars: ['IL', 'NL'],
          color: 'light',
        }
      ]);
    }
  }, [cells]);

  const handleCreateFolder = (name: string, modelFile: string, cellId: number, color: 'dark' | 'light') => {
    const newFolder: ModelFolder = {
      id: `folder-${Date.now()}`,
      name,
      filesCount: Math.floor(Math.random() * 50) + 1,
      size: `${(Math.random() * 300 + 10).toFixed(0)} MB`,
      modelFile,
      modifyDate: new Date().toISOString().replace('T', ' ').slice(0, 16),
      cellId,
      avatars: ['IL', userRole === 'admin' ? 'AD' : 'EN'],
      color,
    };
    setFolders(prev => [...prev, newFolder]);
    onToast(`Folder "${name}" created successfully!`, 'success');
  };

  const handleSaveChanges = (updated: ModelFolder) => {
    setFolders(prev => prev.map(f => f.id === updated.id ? updated : f));
    onToast(`Changes for folder "${updated.name}" saved!`, 'success');
  };

  const handleDeleteFolder = (id: string) => {
    const f = folders.find(folder => folder.id === id);
    setFolders(prev => prev.filter(folder => folder.id !== id));
    onToast(`Folder "${f?.name}" deleted!`, 'success');
  };

  // Create folder wizard inputs state
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderModel, setNewFolderModel] = useState('assembly_feed_cell.gltf');
  const [newFolderCellId, setNewFolderCellId] = useState<number>(1);
  const [newFolderColor, setNewFolderColor] = useState<'dark' | 'light'>('light');

  useEffect(() => {
    if (isCreateFolderOpen) {
      setNewFolderName('');
      setNewFolderModel('assembly_feed_cell.gltf');
      setNewFolderCellId(cells[0]?.ID ?? 1);
      setNewFolderColor('light');
    }
  }, [isCreateFolderOpen, cells]);

  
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
        <div className="w-fit max-w-full">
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
            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow"
                style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 16, minWidth: 240 }}>
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <svg width="80" height="80" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r={r} fill="none" className="text-slate-200 dark:text-slate-800" stroke="currentColor" strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFull} ${circ - arcFull}`}
                      transform="rotate(135 40 40)" />
                    <circle cx="40" cy="40" r={r} fill="none" className="text-cyan-500 dark:text-cyan-400" stroke="currentColor" strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${arcFill} ${circ - arcFill}`}
                      transform="rotate(135 40 40)"
                      style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span className="text-[14px] font-black text-cyan-500 dark:text-cyan-400 leading-none">{pct}%</span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 block font-mono">Active Stations (L4)</span>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums leading-none">
                    {onlineCount} <span className="text-sm font-semibold text-slate-400 dark:text-slate-500">/ {totalMachines}</span>
                  </p>
                  <span className="text-[10px] font-bold block mt-1.5 text-cyan-600 dark:text-cyan-400">
                    {deletedCount} deleted · {safetyCount} safety lock
                  </span>
                </div>
              </div>
            );
          })()}

        </div>

        {/* Search Input Banner (Prominent Visibility) */}
        <div className="mb-4">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search station by ID (e.g. SD802524X02), Name or OP Number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border-2 border-transparent dark:border-transparent focus:border-[#0D0F14]/30 focus:ring-2 focus:ring-[#0D0F14]/08 rounded-xl pl-10 pr-10 py-2.5 text-[75%] font-bold shadow-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-650 focus:outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-2.5 h-2.5 text-slate-500 dark:text-slate-300" />
              </button>
            )}
          </div>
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
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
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
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-600 dark:text-white ring-1 ring-slate-200 dark:ring-slate-700'
                }`}
              >
                {cell.NAME}
              </button>
            ))}
          </div>
        </div>

        {/* Status Summary Bar */}
        <div className="flex justify-end mb-3 px-1">
          <span className="ml-auto text-[10px] font-semibold text-slate-400 dark:text-slate-550 uppercase tracking-wider">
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
                              {/* Quick actions — 3 dots dropdown */}
                              <td className="px-3 py-3">
                                <div className={`flex items-center justify-end transition-opacity ${openDropdownOpId === op.ID ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                                  <div className="relative">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenDropdownOpId(openDropdownOpId === op.ID ? null : op.ID);
                                      }}
                                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                    {openDropdownOpId === op.ID && (
                                      <>
                                        {/* Click outside backdrop to close */}
                                        <div className="fixed inset-0 z-30" onClick={(e) => { e.stopPropagation(); setOpenDropdownOpId(null); }} />
                                        <div className="absolute right-0 mt-1 w-36 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg py-1 z-40 animate-in fade-in slide-in-from-top-1 duration-100">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setOpenDropdownOpId(null);
                                              onRunParse(op);
                                            }}
                                            className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 transition-colors text-left cursor-pointer"
                                          >
                                            <PlayCircle className="w-3.5 h-3.5 text-sky-600" />
                                            Run Parse
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setOpenDropdownOpId(null);
                                              mappedGroupIds.has(parentGroup?.id ?? -1) ? onEditMapping(op) : onStartMapping(op);
                                            }}
                                            className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 transition-colors text-left cursor-pointer"
                                          >
                                            <GitMerge className="w-3.5 h-3.5 text-slate-900 dark:text-sky-400" />
                                            {mappedGroupIds.has(parentGroup?.id ?? -1) ? 'Edit Mapping' : 'Map Group'}
                                          </button>
                                        </div>
                                      </>
                                    )}
                                  </div>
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

        {/* VIEW: 3D Model Shared Folders Section */}
        <div className="mt-8 pt-6 border-t border-slate-205 dark:border-slate-800">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Folder className="w-4.5 h-4.5 text-slate-400 dark:text-slate-550 animate-pulse" />
                Shared Folders
              </h3>
              <p className="text-[11px] text-slate-400 font-semibold mt-1">
                Manage 3D CAD meshes, layouts, and active tooling files associated with production cells.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreateFolderOpen(true)}
              className="bg-slate-900 hover:bg-black dark:bg-slate-950 dark:hover:bg-black text-white rounded-xl px-4 py-2 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Create Folder
            </button>
          </div>

          <div className="flex flex-wrap gap-8 py-4 mb-6">
            {folders.map((folder) => (
              <div
                key={folder.id}
                onClick={() => {
                  setSelectedFolder({ ...folder });
                  setIsFolderDetailOpen(true);
                }}
                className="relative group cursor-pointer w-48 h-36 select-none mt-2"
              >
                {/* Back Tab 2 (Backmost paper sheet - simple rounded-3xl card) */}
                <div className="absolute inset-0 bg-purple-500/10 dark:bg-purple-500/5 rounded-3xl transform rotate-3 -translate-y-3 transition-transform duration-350 group-hover:-translate-y-4.5 group-hover:rotate-4" />

                {/* Back Tab 1 (Middle paper sheet - simple rounded-3xl card) */}
                <div className="absolute inset-0 bg-indigo-500/20 dark:bg-indigo-500/10 rounded-3xl transform -rotate-2 -translate-y-1.5 transition-transform duration-350 group-hover:-translate-y-2.5 group-hover:-rotate-3" />

                {/* Main Front Folder Card */}
                <div className="absolute inset-0 w-full h-full transition-transform duration-300 group-hover:-translate-y-0.5 filter drop-shadow-xs dark:drop-shadow-none group-hover:drop-shadow-md">
                  {/* Background folder shaped path */}
                  <svg viewBox="0 0 192 144" className="absolute inset-0 w-full h-full">
                    <path
                      className={`transition-colors duration-300 ${
                        folder.color === 'dark'
                          ? 'fill-slate-900 stroke-slate-800'
                          : 'fill-white stroke-slate-205 dark:fill-slate-900 dark:stroke-slate-800'
                      }`}
                      strokeWidth="1.2"
                      d="M 0 32 C 0 20, 8 12, 20 12 L 65 12 C 80 12, 85 36, 100 36 L 172 36 C 183 36, 192 45, 192 56 L 192 124 C 192 135, 183 144, 172 144 L 20 144 C 8 144, 0 135, 0 124 L 0 32 Z"
                    />
                  </svg>

                  {/* Overlaid content container */}
                  <div className="absolute inset-0 p-4.5 pt-10.5 flex flex-col justify-between select-none">
                    {/* Top Row: SolidWorks Logo */}
                    <div className="flex items-start">
                      {/* SolidWorks Isometric Cube Logo */}
                      <svg viewBox="0 0 24 24" className="w-7 h-7 select-none shrink-0" fill="currentColor">
                        {/* Top Face */}
                        <path d="M12 2L4 6L12 10L20 6L12 2Z" fill="#EF4444" />
                        {/* Left Face */}
                        <path d="M4 6V18L12 22V10L4 6Z" fill="#B91C1C" />
                        {/* Right Face */}
                        <path d="M12 22L20 18V6L12 10V22Z" fill="#DC2626" />
                        {/* Left Face Text "S" centered in local coordinate system */}
                        <g transform="translate(8, 14.2) skewY(26.5)">
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#FFFFFF"
                            fontSize="7.5"
                            fontWeight="900"
                            fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
                          >
                            S
                          </text>
                        </g>
                        {/* Right Face Text "W" centered in local coordinate system */}
                        <g transform="translate(16, 14.2) skewY(-26.5)">
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#FFFFFF"
                            fontSize="7.5"
                            fontWeight="900"
                            fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
                          >
                            W
                          </text>
                        </g>
                      </svg>
                    </div>

                    {/* Bottom Row: Title and Date */}
                    <div className="flex flex-col gap-1 mb-1.5">
                      <h4 className={`text-xs font-extrabold truncate leading-tight ${
                        folder.color === 'dark' ? 'text-white' : 'text-slate-850 dark:text-white'
                      }`}>
                        {folder.name}
                      </h4>
                      <span className={`text-[8.5px] font-semibold font-mono ${
                        folder.color === 'dark' ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}>
                        {folder.modifyDate.split(' ')[0]}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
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
              
              <div className="space-y-2 max-h-55 overflow-y-auto pr-1">
                {cells.map(cell => (
                  <div
                    key={cell.ID}
                    className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/45 rounded-xl p-3 flex items-center gap-3.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/30 flex items-center justify-center shrink-0">
                      <span className="text-[10px] font-bold text-sky-600 dark:text-sky-400 font-mono">#{cell.ID}</span>
                    </div>
                    <div className="truncate flex-1">
                      <span className="font-bold text-[11px] block text-slate-850 dark:text-white truncate leading-tight">{cell.NAME}</span>
                      <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mt-0.5 font-mono">Cell ID</span>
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

              <div className="space-y-2 max-h-55 overflow-y-auto pr-1">
                {assemblies.map(asm => (
                  <div
                    key={asm.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/45 rounded-xl p-3 flex items-center justify-between gap-4 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 truncate">
                      <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/30 flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 font-mono">ID {asm.id}</span>
                      </div>
                      <div className="truncate">
                        <span className="font-bold text-[11px] block text-slate-855 dark:text-slate-100 truncate leading-tight">{asm.Name}</span>
                        <span className="text-[9px] font-semibold text-slate-400 dark:text-slate-500 truncate block mt-0.5">{asm.Description || 'No description'}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col gap-1 text-[9px] font-bold">
                      <span className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded-full border border-slate-200/10">
                        Parent: {asm.Parent || 'NONE'}
                      </span>
                      <span className="bg-indigo-50/80 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full border border-indigo-100/50 dark:border-indigo-900/30">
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
                  onClick={() => {
                    setSelectedFromTree(false);
                    onRunParse(selectedOp);
                  }}
                  className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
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

      {/* FOLDER DETAIL MODAL */}
      <AnimatePresence>
      {isFolderDetailOpen && selectedFolder && (
        <>
          <motion.div
            key="folder-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsFolderDetailOpen(false)}
            className="fixed inset-0 z-60 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            key="folder-modal"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="fixed inset-x-4 bottom-4 md:inset-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 z-70 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 flex items-center justify-center shrink-0">
                  <Folder className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">Folder Details</h3>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold font-mono">ID: {selectedFolder.id}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFolderDetailOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-550 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
              {/* Folder Name Input */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">Folder Name</label>
                <input
                  type="text"
                  value={selectedFolder.name}
                  onChange={(e) => setSelectedFolder(prev => prev ? { ...prev, name: e.target.value } : null)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                />
              </div>

              {/* 3D Model File Info */}
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-205 dark:border-slate-800/80 rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 flex items-center justify-center shrink-0">
                    <Box className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block leading-none">Loaded 3D Model</span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block truncate mt-1.5 font-mono">{selectedFolder.modelFile}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-slate-100 dark:border-slate-800 pt-3 text-[10px]">
                  <div>
                    <span className="text-slate-400 font-semibold block">Files Count</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200 mt-1 block">{selectedFolder.filesCount} files</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-semibold block">Folder Size</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200 mt-1 block">{selectedFolder.size}</span>
                  </div>
                </div>
              </div>

              {/* Cell Mapping Selector */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">Associated Cell</label>
                <select
                  value={selectedFolder.cellId}
                  onChange={(e) => setSelectedFolder(prev => prev ? { ...prev, cellId: Number(e.target.value) } : null)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer"
                >
                  {cells.map(cell => (
                    <option key={cell.ID} value={cell.ID}>
                      {cell.NAME}
                    </option>
                  ))}
                </select>
              </div>

              {/* Metadata Info */}
              <div className="flex items-center gap-2 text-[10px] text-slate-400 font-semibold">
                <Calendar className="w-3.5 h-3.5 text-slate-450" />
                <span>Last Modified:</span>
                <span className="font-mono text-slate-500 dark:text-slate-400">{selectedFolder.modifyDate}</span>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (confirm('Are you sure you want to delete this folder?')) {
                    handleDeleteFolder(selectedFolder.id);
                    setIsFolderDetailOpen(false);
                  }
                }}
                className="bg-rose-50 dark:bg-rose-950/20 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-450 font-bold text-xs px-4 py-2.5 rounded-xl border border-rose-105 dark:border-rose-900/40 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Delete
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsFolderDetailOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-350 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSaveChanges(selectedFolder);
                    setIsFolderDetailOpen(false);
                  }}
                  className="bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-colors shadow-md shadow-purple-600/10 cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
      </AnimatePresence>

      {/* CREATE FOLDER MODAL */}
      <AnimatePresence>
      {isCreateFolderOpen && (
        <>
          <motion.div
            key="create-folder-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsCreateFolderOpen(false)}
            className="fixed inset-0 z-60 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            key="create-folder-modal"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="fixed inset-x-4 bottom-4 md:inset-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 z-70 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 flex items-center justify-center shrink-0">
                  <FolderPlus className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">Create Shared Folder</h3>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">Store cell CADs & 3D models</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateFolderOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-450 dark:text-slate-550 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderName.trim()) {
                  onToast('Folder name is required.', 'error');
                  return;
                }
                handleCreateFolder(newFolderName, newFolderModel, newFolderCellId, newFolderColor);
                setIsCreateFolderOpen(false);
              }}
              className="flex-1 flex flex-col overflow-hidden"
            >
              <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
                {/* Name */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">Folder Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Robot Gripper Files"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                {/* 3D Model mock dropdown */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">3D CAD Model File</label>
                  <select
                    value={newFolderModel}
                    onChange={(e) => setNewFolderModel(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer"
                  >
                    <option value="assembly_feed_cell.gltf">assembly_feed_cell.gltf (GLTF Model)</option>
                    <option value="fixture_welding_station.obj">fixture_welding_station.obj (Wavefront Mesh)</option>
                    <option value="conveyor_kuka_joint.step">conveyor_kuka_joint.step (STEP CAD)</option>
                    <option value="gripper_pneumatic_v2.fbx">gripper_pneumatic_v2.fbx (FBX Mesh)</option>
                  </select>
                </div>

                {/* Associated Cell */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500">Cell Mapping</label>
                  <select
                    value={newFolderCellId}
                    onChange={(e) => setNewFolderCellId(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 cursor-pointer"
                  >
                    {cells.map(cell => (
                      <option key={cell.ID} value={cell.ID}>
                        {cell.NAME}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Card visual style color */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500 block">Card Visual Style</label>
                  <div className="flex gap-3 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setNewFolderColor('light')}
                      className={`flex-1 py-3 px-4 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        newFolderColor === 'light'
                          ? 'bg-slate-55 border-purple-500 text-purple-650 dark:text-purple-400 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-205 dark:border-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900'
                      }`}
                    >
                      Light Glassmorphic
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewFolderColor('dark')}
                      className={`flex-1 py-3 px-4 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        newFolderColor === 'dark'
                          ? 'bg-slate-900 border-purple-500 text-white shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-205 dark:border-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900'
                      }`}
                    >
                      Dark Indigo Glassmorphic
                    </button>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCreateFolderOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-650 dark:text-slate-350 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-purple-600 hover:bg-purple-750 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-colors shadow-md shadow-purple-600/10 cursor-pointer"
                >
                  Create Folder
                </button>
              </div>
            </form>
          </motion.div>
        </>
      )}
      </AnimatePresence>

    </div>
  );
}


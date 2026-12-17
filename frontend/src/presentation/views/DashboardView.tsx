import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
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
  Terminal,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  PlayCircle,
  GitMerge,
  MoreVertical,
  RefreshCw,
  Folder,
  FolderPlus,
  Calendar,
  Box,
  TrendingUp,
  Factory,
  Activity,
  ArrowUpRight,
  Phone,
  Users,
  Mail,
  LayoutDashboard,
  LayoutGrid,
  Radio,
  ImageIcon,
  Maximize2,
  Pencil,
  Download,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { LineCell, LineGroup, AssemblyDef, LineOperation, PlantUser, TraceBufferTotals, TraceBufferByStation, JobStepHistoryRecord } from '../../domain/entities';
import EditStationModal from '../components/EditStationModal';
import AssemblyReassignModal from '../components/AssemblyReassignModal';
import KpiCard from '../components/KpiCard';
import ServerCpuKpi from '../components/ServerCpuKpi';
import { useDatabase } from '../context/DatabaseContext';
import { ApiService } from '../../data/datasources/api';
import { getStationsByErrorUseCase, getStationReadyStateUseCase, setStationReadyUseCase } from '../../di';
import { useGroupComponentsViewModel } from '../viewmodels/useGroupComponentsViewModel';
import { useDashboardKpiViewModel } from '../viewmodels/useDashboardKpiViewModel';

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
  userRole: 'admin' | 'viewer';
  dbName?: string;
  mappedGroupIds?: Set<number>;
  onRunParse: (op: LineOperation) => void;
  onViewBufferRecords: () => void;
  onUpdateStationFields: (op: LineOperation, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }) => Promise<void>;
  onUpdateGroupAssembly: (groupId: number, assemblyName: string) => Promise<void>;
  onUpdateGroupAsmFlag: (groupId: number, value: number) => Promise<void>;
}

const MONITOR_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

const HERO_PARTICLES = Array.from({ length: 30 }, (_, i) => ({
  id: i,
  x: (i * 3.4 + Math.sin(i * 0.7) * 15 + 100) % 100,
  size: 1.5 + (i % 4) * 0.8,
  duration: 12 + (i % 7) * 3,
  delay: -(i * 1.1),
  opacity: 0.15 + (i % 5) * 0.06,
  drift: -12 + (i % 6) * 5,
  colorIdx: i % 3 === 0 ? 1 : 0,
}));

function buildStationExportRows(
  ops: LineOperation[],
  groups: LineGroup[],
  cells: LineCell[],
  mappedGroupIds: Set<number>
) {
  return ops.map(op => {
    const group = groups.find(g => g.id === op.id_GROUP);
    const cell = cells.find(c => c.ID === group?.id_CELL);
    return {
      'Structure Node': op.StationName,
      'Cell': cell?.NAME ?? '',
      'Station ID': op.StationID,
      'OP': op.StationOP,
      'Assembly': group?.AssemblyName ?? '',
      'Mapped': mappedGroupIds.has(op.id_GROUP) ? 'Mapped' : '',
      'Status': op.Deleted === 0 ? 'ONLINE' : 'OFFLINE',
      'Safety': op.DoNotMove === 1 ? 'SAFETY' : '',
    };
  });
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
  dbName: propsDbName,
  mappedGroupIds = new Set<number>(),
  onRunParse,
  onViewBufferRecords,
  onUpdateStationFields,
  onUpdateGroupAssembly,
  onUpdateGroupAsmFlag,
}: DashboardProps) {
  const context = useDatabase();
  const cells = context?.cells || propsCells;
  const groups = context?.groups || propsGroups;
  const assemblies = context?.assemblies || propsAssemblies;
  const operations = context?.operations || propsOperations;
  const targetDb = context?.targetDb || propsDbName || 'Juárez Plant 61';
  const { account } = useAuth();
  const currentUserName = (account?.name || account?.username || 'Usuario').split(' ')[0];
  const currentDate = new Date();
  const [searchTerm, setSearchTerm] = useState('');
  const [jobChartRange, setJobChartRange] = useState<60 | 100 | 200>(60);
  const [jobStepHistory, setJobStepHistory] = useState<JobStepHistoryRecord[]>([]);
  const [loadingJobSteps, setLoadingJobSteps] = useState(false);
  const [openDropdownOpId, setOpenDropdownOpId] = useState<number | null>(null);
  const [spHoverIdx, setSpHoverIdx] = useState<number | null>(null);
  const [selectedCellFilter, setSelectedCellFilter] = useState<string>('All');
  const [selectedOp, setSelectedOp] = useState<LineOperation | null>(null);
  const [selectedFromTree, setSelectedFromTree] = useState(false);
  const [mappingHeaders, setMappingHeaders] = useState<string[]>([]);
  const [headersLoading, setHeadersLoading] = useState(false);
  const [headersError, setHeadersError] = useState<string | null>(null);
  const [collapsedCells, setCollapsedCells] = useState<Set<number>>(new Set());
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [editStationModalOpen, setEditStationModalOpen] = useState(false);
  const [assemblyModalOpen, setAssemblyModalOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const toggleCell = (cellId: number) =>
    setCollapsedCells(prev => {
      const next = new Set(prev);
      next.has(cellId) ? next.delete(cellId) : next.add(cellId);
      return next;
    });
  const closeModal = () => {
    setIsTableModalOpen(false);
    setSelectedCellFilter('All');
    setSearchTerm('');
  };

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
      avatars: ['IL', userRole === 'admin' ? 'AD' : 'VW'],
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

  // Plant users
  const [plantUsers, setPlantUsers] = useState<PlantUser[]>([]);
  useEffect(() => {
    ApiService.getUsers().then(setPlantUsers).catch(() => {});
  }, [targetDb]);

  // Buffer + traceability live counters
  const [bufferTotals, setBufferTotals] = useState<TraceBufferTotals | null>(null);
  const [traceabilityCount, setTraceabilityCount] = useState<number | null>(null);
  useEffect(() => {
    ApiService.getTraceBufferTotals().then(setBufferTotals).catch(() => {});
    ApiService.getTraceabilityCount().then(r => setTraceabilityCount(r.count)).catch(() => {});
  }, [targetDb]);

  // Top Stations with Errors
  const [stations, setStations] = useState<TraceBufferByStation[]>([]);
  const [loadingStations, setLoadingStations] = useState(false);
  const loadStations = useCallback(async () => {
    setLoadingStations(true);
    try {
      setStations(await getStationsByErrorUseCase.execute());
    } catch {
      // silent
    } finally {
      setLoadingStations(false);
    }
  }, [targetDb]);
  useEffect(() => {
    loadStations();
  }, [loadStations]);

  // Stations manually flagged "up to date" in X-Trace (feeds the Report area calculation)
  const [readyOperationIds, setReadyOperationIds] = useState<Set<number>>(new Set());
  useEffect(() => {
    getStationReadyStateUseCase.execute(targetDb)
      .then(state => setReadyOperationIds(new Set(state.readyOperationIds)))
      .catch(() => {});
  }, [targetDb]);

  const handleToggleStationReady = useCallback(async (op: LineOperation, ready: boolean) => {
    setReadyOperationIds(prev => {
      const next = new Set(prev);
      if (ready) next.add(op.ID); else next.delete(op.ID);
      return next;
    });
    try {
      const state = await setStationReadyUseCase.execute(targetDb, op.ID, ready);
      setReadyOperationIds(new Set(state.readyOperationIds));
    } catch (err: any) {
      setReadyOperationIds(prev => {
        const next = new Set(prev);
        if (ready) next.delete(op.ID); else next.add(op.ID);
        return next;
      });
      onToast(err.message || 'Error updating X-Trace ready status', 'error');
    }
  }, [targetDb, onToast]);

  useEffect(() => {
    setLoadingJobSteps(true);
    ApiService.getJobStepHistory(200, targetDb)
      .then(setJobStepHistory)
      .catch(() => {})
      .finally(() => setLoadingJobSteps(false));
  }, [targetDb]);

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
  const avgGroupsPerCell = totalCells > 0 ? (totalGroups / totalCells).toFixed(1) : '—';
  const avgStationsPerGroup = totalGroups > 0 ? (totalMachines / totalGroups).toFixed(1) : '—';

  // Unfiltered aggregates for KPI cards / snapshot (must not fluctuate with search/filter)
  const activeCountAll = operations.filter(op => op.Deleted === 0).length;
  const inactiveCountAll = operations.length - activeCountAll;
  const activePctAll = operations.length > 0 ? Math.round((activeCountAll / operations.length) * 100) : 0;

  const mappedMachinesCountAll = operations.filter(op => mappedGroupIds.has(op.id_GROUP)).length;
  const mappedMachinesPctAll = operations.length > 0 ? Math.round((mappedMachinesCountAll / operations.length) * 100) : 0;

  const dashboardReady = !(context?.loading ?? false);
  const { trends } = useDashboardKpiViewModel(
    targetDb,
    {
      cellsCount: totalCells,
      groupsCount: totalGroups,
      machinesCount: totalMachines,
      activePct: activePctAll,
      mappedPct: mappedMachinesPctAll,
    },
    dashboardReady,
  );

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

  const activeCount = filteredOperations.filter(op => op.Deleted === 0).length;
  const inactiveCount = filteredOperations.length - activeCount;
  const activePct = filteredOperations.length > 0 ? Math.round((activeCount / filteredOperations.length) * 100) : 0;

  const mappedMachinesCount = filteredOperations.filter(op => mappedGroupIds.has(op.id_GROUP)).length;
  const mappedMachinesPct = filteredOperations.length > 0 ? Math.round((mappedMachinesCount / filteredOperations.length) * 100) : 0;

  const handleExportCsv = useCallback(() => {
    const rows = buildStationExportRows(filteredOperations, groups, cells, mappedGroupIds);
    if (rows.length === 0) return;
    const columns = Object.keys(rows[0]);
    const header = columns.join(',');
    const body = rows.map(r =>
      columns.map(c => {
        const val = String((r as Record<string, unknown>)[c] ?? '');
        return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
      }).join(',')
    );
    const csv = '﻿' + [header, ...body].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `structure_nodes_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setIsExportMenuOpen(false);
  }, [filteredOperations, groups, cells, mappedGroupIds]);

  const handleExportExcel = useCallback(() => {
    const rows = buildStationExportRows(filteredOperations, groups, cells, mappedGroupIds);
    if (rows.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Structure Nodes');
    XLSX.writeFile(wb, `structure_nodes_${new Date().toISOString().slice(0, 10)}.xlsx`);
    setIsExportMenuOpen(false);
  }, [filteredOperations, groups, cells, mappedGroupIds]);

  return (
    <div className="flex-1 flex flex-col w-full mx-auto bg-neutral-50 dark:bg-neutral-950 min-h-[calc(100vh-5.5rem)] overflow-hidden transition-colors font-sans">


      {/* 1. MAIN PANEL: STATS, FILTERS, HIERARCHICAL GRID */}
      <section className="flex-1 px-4 sm:px-8 lg:px-16 xl:px-24 py-5 overflow-y-auto custom-scrollbar space-y-5">
        
        <div>
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-neutral-900 dark:text-neutral-50">
            Welcome back, {currentUserName}
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <time dateTime={currentDate.toISOString()}>{MONITOR_DATE_FORMAT.format(currentDate)}</time>
            <span aria-hidden="true"> · </span>
            <span>Ciudad Juárez, México</span>
          </p>
        </div>

        {/* Monitor Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <LayoutDashboard className="w-6 h-6 text-sky-600 shrink-0" />
              Monitor
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
              {targetDb} · Active Plant Grid · Hierarchy Configurator
            </p>
          </div>
          <button
            onClick={onStartWizard}
            className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-[13px] font-semibold transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} /> New Machine Wizard
          </button>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 items-stretch gap-3 sm:gap-5 xl:gap-8">
          <KpiCard
            label="Total Cells"
            value={String(totalCells)}
            icon={<LayoutGrid className="w-5 h-5" />}
            accent="sky"
            trend={trends.cells}
            caption={trends.cells?.caption}
          />
          <KpiCard
            label="Op Groups"
            value={String(totalGroups)}
            icon={<Layers className="w-5 h-5" />}
            accent="emerald"
            trend={trends.groups}
            caption={trends.groups?.caption}
          />
          <KpiCard
            label="Active Stations"
            value={`${activePctAll}%`}
            icon={<Radio className="w-5 h-5" />}
            accent="emerald"
            trend={trends.active}
            progress={{ pct: activePctAll, caption: `${activeCountAll} active / ${inactiveCountAll} inactive`, barColorClass: 'bg-emerald-600' }}
          />
          <KpiCard
            label="Machines Mapped"
            value={`${mappedMachinesPctAll}%`}
            icon={<Map className="w-5 h-5" />}
            accent="sky"
            trend={trends.mapped}
            progress={{ pct: mappedMachinesPctAll, caption: `${mappedMachinesCountAll} / ${operations.length} stations`, barColorClass: 'bg-sky-600' }}
          />
          <ServerCpuKpi key={JSON.stringify([context.dbConfig?.host, context.dbConfig?.port, targetDb, context.dbConfig?.user, context.dbConfig?.isSimulation])} />
        </div>

        {/* Search Input */}
        <div className="space-y-3">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search station by ID (e.g. SD802524X02), Name or OP Number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 focus:border-[#1a73e8] focus:ring-2 focus:ring-[#e8f0fe] rounded-xl pl-11 pr-10 py-3 text-[13px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 outline-none transition-all duration-200"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-3 h-3 text-neutral-600 dark:text-neutral-300" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-neutral-400 mr-0.5 uppercase tracking-widest shrink-0">Filter by cell:</span>
            <button
              onClick={() => setSelectedCellFilter('All')}
              className={`px-4 py-2 rounded-full text-[11px] font-bold uppercase tracking-wide transition-all duration-200 cursor-pointer ${selectedCellFilter === 'All' ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border border-neutral-900' : 'bg-white dark:bg-neutral-900 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 hover:border-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
            >All Cells</button>
            {cells.map((cell) => (
              <button
                key={cell.ID}
                onClick={() => setSelectedCellFilter(String(cell.ID))}
                className={`px-4 py-2 rounded-full text-[11px] font-bold uppercase tracking-wide transition-all duration-200 cursor-pointer ${selectedCellFilter === String(cell.ID) ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border border-neutral-900' : 'bg-white dark:bg-neutral-900 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 hover:border-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'}`}
              >{cell.NAME}</button>
            ))}
          </div>
        </div>

        {/* Main grid: Structure Node (izquierda) | Chart + Problemas (derecha) */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-5 items-stretch">

          {/* LEFT: Activity Panel */}
          <div>
            <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 h-full flex flex-col overflow-hidden">
              <div className="flex items-start justify-between gap-3 p-5 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-700 flex items-center justify-center">
                    <Cpu className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">Structure Node</h2>
                    <p className="text-[12px] text-neutral-400 leading-tight">{filteredOperations.length} / {operations.length} stations mapped</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[12px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-neutral-300 transition-colors cursor-pointer">
                    {selectedCellFilter === 'All' ? 'All Cells' : (cells.find(c => String(c.ID) === selectedCellFilter)?.NAME ?? 'All Cells')}
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                  </button>
                  <button
                    onClick={() => setIsTableModalOpen(true)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[12px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
                  >
                    View All <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <div className="relative">
                    <button
                      onClick={() => setIsExportMenuOpen(v => !v)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                      title="Export"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    {isExportMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setIsExportMenuOpen(false)} />
                        <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-lg py-1 z-40">
                          <button
                            onClick={handleExportCsv}
                            className="w-full flex items-center gap-2 px-3 py-2 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-[#1a73e8]" />Export CSV
                          </button>
                          <button
                            onClick={handleExportExcel}
                            className="w-full flex items-center gap-2 px-3 py-2 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-emerald-600" />Export Excel
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Stations table */}
              <div className="overflow-x-auto overflow-y-auto flex-1" style={{ maxHeight: '26rem' }}>
                <StationsTable
                  filteredOperations={filteredOperations}
                  cells={cells}
                  groups={groups}
                  mappedGroupIds={mappedGroupIds}
                  readyOperationIds={readyOperationIds}
                  onToggleReady={handleToggleStationReady}
                  selectedOp={selectedOp}
                  onSelectOp={(op, fromTree) => { setSelectedOp(op); setSelectedFromTree(fromTree); }}
                  collapsedCells={collapsedCells}
                  onToggleCell={toggleCell}
                  openDropdownOpId={openDropdownOpId}
                  onSetDropdownOpId={setOpenDropdownOpId}
                  onRunParse={onRunParse}
                  onStartMapping={onStartMapping}
                  onEditMapping={onEditMapping}
                  showActions={true}
                />
              </div>

              {/* Buffer + Team */}
              <div className="border-t border-neutral-100 dark:border-neutral-800 p-5 shrink-0">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-neutral-400">Next maintenance window</span>
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">2026.08.06 · 22:00</span>
                  </div>
                  <span className="text-[11px] font-semibold text-neutral-400">Team</span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-[17px] font-semibold text-neutral-900 dark:text-neutral-100 leading-snug">Buffer table transit</h3>
                      <button
                        onClick={onViewBufferRecords}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[12px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
                      >
                        View All <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="mt-4">
                      {bufferTotals ? (() => {
                        const total = bufferTotals.total || 1;
                        const noErrPct  = Math.round((bufferTotals.no_error  / total) * 100);
                        const errPct    = Math.round((bufferTotals.with_error / total) * 100);
                        return (
                          <>
                            <div className="flex h-2.5 rounded-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                              <div className="bg-[#34a853] transition-all duration-700" style={{ width: `${noErrPct}%` }} />
                              <div className="bg-rose-500 transition-all duration-700"   style={{ width: `${errPct}%` }} />
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5">
                              <span className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                <span className="w-2 h-2 rounded-full bg-[#34a853]" />
                                No error <span className="font-semibold text-neutral-700 dark:text-neutral-200">{bufferTotals.no_error.toLocaleString()}</span>
                              </span>
                              <span className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                <span className="w-2 h-2 rounded-full bg-rose-500" />
                                With error <span className="font-semibold text-rose-600 dark:text-rose-400">{bufferTotals.with_error.toLocaleString()}</span>
                              </span>
                            </div>
                            <div className="mt-4">
                              <p className="text-[26px] font-semibold text-neutral-900 dark:text-neutral-100 tracking-tight leading-none">{bufferTotals.total.toLocaleString()}</p>
                              <p className="text-[12px] text-neutral-400 dark:text-neutral-500 mt-1.5">Buffer records</p>
                            </div>
                          </>
                        );
                      })() : (
                        <div className="h-2.5 rounded-full bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                      )}
                    </div>
                    <div className="mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                      <p className="text-[22px] font-semibold text-neutral-900 dark:text-neutral-100 tracking-tight leading-none">
                        {traceabilityCount !== null ? traceabilityCount.toLocaleString() : '—'}
                      </p>
                      <p className="text-[12px] text-neutral-400 dark:text-neutral-500 mt-1">Traceability records</p>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {plantUsers.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-5 text-center gap-1">
                        <Users className="w-7 h-7 text-neutral-300 dark:text-neutral-600" />
                        <p className="text-[11px] text-neutral-400">No registered users</p>
                      </div>
                    ) : plantUsers.map((m) => (
                      <div key={m.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors">
                        {m.photo_base64 ? (
                          <img src={m.photo_base64} alt={m.full_name} className="w-9 h-9 rounded-full object-cover shrink-0 border border-neutral-200 dark:border-neutral-700" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-[#e8f0fe] dark:bg-[#1a73e8]/20 flex items-center justify-center shrink-0">
                            <Users className="w-4 h-4 text-[#1a73e8]" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold text-neutral-800 dark:text-neutral-200 truncate leading-tight">{m.full_name}</p>
                          <p className="text-[11px] text-neutral-400 truncate leading-tight">{m.email}</p>
                        </div>
                        <span className="text-[10px] font-semibold text-[#1a73e8] dark:text-[#669df6] bg-[#e8f0fe] dark:bg-[#1a73e8]/10 px-2 py-0.5 rounded-full shrink-0 truncate max-w-20">{m.position}</span>
                        <button
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 transition-colors shrink-0 cursor-pointer"
                          onClick={() => { window.location.href = `mailto:${m.email}`; }}
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Chart + Top Problemas */}
          <div className="flex flex-col gap-5">

          {/* Chart — Duración del Job por SP */}
          {(() => {
            const STEP_PALETTE = [
              { line0: '#22d3ee', line1: '#0d9488', area: '#2dd4bf' },
              { line0: '#0091FF', line1: '#0284C7', area: '#0284C7' },
              { line0: '#FBBF24', line1: '#d97706', area: '#FBBF24' },
            ];
            const stepGroups = jobStepHistory.reduce<Record<string, JobStepHistoryRecord[]>>((acc, r) => {
              (acc[r.step_name] ??= []).push(r);
              return acc;
            }, {});
            const stepSeries = (Object.entries(stepGroups) as [string, JobStepHistoryRecord[]][]).map(([name, records], idx) => ({
              name,
              palette: STEP_PALETTE[idx] ?? STEP_PALETTE[0],
              pts: [...records].reverse().slice(-jobChartRange),
            })).filter(s => s.pts.length > 0);

            const W = 560, H = 210;
            const mL = 42, mB = 36, mT = 10, mR = 10;
            const cW = W - mL - mR, cH = H - mT - mB;
            const refPts = stepSeries[0]?.pts ?? [];
            const allVals = stepSeries.flatMap(s => s.pts.map(p => p.duration_seconds));
            const yMax = Math.max(...(allVals.length ? allVals : [10]), 10);
            const toX = (i: number, len: number) => mL + (i / Math.max(len - 1, 1)) * cW;
            const toY = (v: number) => mT + cH - (v / yMax) * cH;
            const smooth = (ps: { x: number; y: number }[]) => {
              if (ps.length < 2) return '';
              let d = `M ${ps[0].x} ${ps[0].y}`;
              for (let i = 1; i < ps.length; i++) {
                const p0 = ps[i - 2] ?? ps[0];
                const p1 = ps[i - 1];
                const p2 = ps[i];
                const p3 = ps[Math.min(i + 1, ps.length - 1)];
                const cp1x = p1.x + (p2.x - p0.x) / 6;
                const cp1y = p1.y + (p2.y - p0.y) / 6;
                const cp2x = p2.x - (p3.x - p1.x) / 6;
                const cp2y = p2.y - (p3.y - p1.y) / 6;
                d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
              }
              return d;
            };
            const ySteps = 5;
            const yTicks = Array.from({ length: ySteps + 1 }, (_, i) => Math.round((yMax / ySteps) * i));
            const xLabelStep = Math.max(1, Math.ceil(refPts.length / 8));
            const xLabels = refPts.map((p, i) =>
              i % xLabelStep === 0 || i === refPts.length - 1
                ? { i, label: p.run_datetime.slice(11, 16), len: refPts.length }
                : null
            ).filter(Boolean) as { i: number; label: string; len: number }[];

            const fmtDuration = (s: number) => s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
            const lastDur = stepSeries[0]?.pts[stepSeries[0].pts.length - 1]?.duration_seconds ?? 0;
            const avgDur = stepSeries[0]
              ? stepSeries[0].pts.reduce((s, p) => s + p.duration_seconds, 0) / stepSeries[0].pts.length
              : 0;
            const trendPct = avgDur > 0 ? Math.round(((lastDur - avgDur) / avgDur) * 100) : 0;
            const trendDown = trendPct <= 0;

            return (
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl flex flex-col p-6">
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">Job Duration by SP</h3>
                    <p className="text-[12px] text-neutral-400 mt-0.5">{targetDb} — Parse Results</p>
                  </div>
                  <div className="flex items-center gap-1">
                    {([60, 100, 200] as const).map(r => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setJobChartRange(r)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                          jobChartRange === r
                            ? 'bg-sky-600 text-white'
                            : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* KPI */}
                {stepSeries.length > 0 && (
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-[24px] font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums leading-none tracking-tight">{fmtDuration(lastDur)}</span>
                    <span className={`flex items-center gap-0.5 text-[13px] font-semibold mb-1 ${trendDown ? 'text-teal-500' : 'text-rose-500'}`}>
                      <TrendingUp className="w-4 h-4" />
                      {trendDown ? '' : '+'}{trendPct}%
                    </span>
                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">last step</span>
                  </div>
                )}

                {/* Chart */}
                <div className="mt-4" onMouseLeave={() => setSpHoverIdx(null)}>
                  {loadingJobSteps ? (
                    <div className="flex items-center justify-center h-40">
                      <Loader2 className="w-6 h-6 animate-spin text-neutral-300" />
                    </div>
                  ) : stepSeries.length === 0 ? (
                    <div className="flex items-center justify-center h-40 text-[12px] text-neutral-400">No job data</div>
                  ) : (
                    <svg
                      width="100%"
                      viewBox={`0 0 ${W} ${H}`}
                      style={{ cursor: 'crosshair', display: 'block', aspectRatio: `${W}/${H}` }}
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const svgX = ((e.clientX - rect.left) / rect.width) * W;
                        const len = refPts.length;
                        const idx = Math.max(0, Math.min(len - 1, Math.round((svgX - mL) / cW * (len - 1))));
                        setSpHoverIdx(idx);
                      }}
                    >
                      <defs>
                        {stepSeries.map((series, idx) => (
                          <g key={series.name}>
                            <linearGradient id={`dbStepArea${idx}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={series.palette.area} stopOpacity="0.35" />
                              <stop offset="100%" stopColor={series.palette.area} stopOpacity="0.03" />
                            </linearGradient>
                            <linearGradient id={`dbStepLine${idx}`} x1={mL} y1="0" x2={W - mR} y2="0" gradientUnits="userSpaceOnUse">
                              <stop offset="0%" stopColor={series.palette.line0} />
                              <stop offset="100%" stopColor={series.palette.line1} />
                            </linearGradient>
                          </g>
                        ))}
                      </defs>

                      {/* Y grid */}
                      {yTicks.map(t => (
                        <g key={t}>
                          <line x1={mL} y1={toY(t)} x2={W - mR} y2={toY(t)} stroke="#f1f5f9" strokeWidth="1" />
                          <text x={mL - 6} y={toY(t) + 3.5} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="system-ui,sans-serif">{t}</text>
                        </g>
                      ))}

                      {/* X baseline */}
                      <line x1={mL} y1={mT + cH} x2={W - mR} y2={mT + cH} stroke="#e2e8f0" strokeWidth="0.8" />

                      {/* Areas */}
                      {stepSeries.map((series, idx) => {
                        const coords = series.pts.map((p, i) => ({ x: toX(i, series.pts.length), y: toY(p.duration_seconds) }));
                        const lp = smooth(coords);
                        const ap = coords.length > 0
                          ? lp + ` L ${coords[coords.length - 1].x} ${mT + cH} L ${coords[0].x} ${mT + cH} Z`
                          : '';
                        return <path key={`db-area-${series.name}`} d={ap} fill={`url(#dbStepArea${idx})`} />;
                      })}

                      {/* Lines */}
                      {stepSeries.map((series, idx) => {
                        const coords = series.pts.map((p, i) => ({ x: toX(i, series.pts.length), y: toY(p.duration_seconds) }));
                        return (
                          <path
                            key={`db-line-${series.name}`}
                            d={smooth(coords)}
                            fill="none"
                            stroke={`url(#dbStepLine${idx})`}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        );
                      })}

                      {/* Hover */}
                      {spHoverIdx !== null && refPts[spHoverIdx] && (() => {
                        const refX = toX(spHoverIdx, refPts.length);
                        const tw = 140, th = 16 + stepSeries.length * 18;
                        const ttx = Math.max(mL + tw / 2 + 4, Math.min(W - mR - tw / 2 - 4, refX));
                        const tty = mT + 4;
                        return (
                          <g pointerEvents="none">
                            <line x1={refX} y1={mT} x2={refX} y2={mT + cH} stroke="#2dd4bf" strokeWidth="1" strokeDasharray="4 3" opacity="0.55" />
                            {stepSeries.map((series, idx) => {
                              const pt = series.pts[Math.min(spHoverIdx, series.pts.length - 1)];
                              const cy = pt ? toY(pt.duration_seconds) : mT + cH;
                              return <circle key={idx} cx={refX} cy={cy} r="5" fill={series.palette.line1} stroke="white" strokeWidth="2" />;
                            })}
                            <rect x={ttx - tw / 2} y={tty} width={tw} height={th} rx="8" fill="#0f172a" fillOpacity="0.92" />
                            <text x={ttx} y={tty + 13} textAnchor="middle" fontSize="9" fill="#94a3b8" fontFamily="system-ui,sans-serif">{refPts[spHoverIdx]?.run_datetime.slice(11, 16)}</text>
                            {stepSeries.map((series, idx) => {
                              const pt = series.pts[Math.min(spHoverIdx, series.pts.length - 1)];
                              return (
                                <text key={idx} x={ttx} y={tty + 13 + (idx + 1) * 18} textAnchor="middle" fontSize="11" fontWeight="700" fill={series.palette.line0} fontFamily="system-ui,sans-serif">
                                  {series.name}: {pt ? fmtDuration(pt.duration_seconds) : '—'}
                                </text>
                              );
                            })}
                          </g>
                        );
                      })()}

                      {/* X labels */}
                      {xLabels.map(({ i, label, len }) => (
                        <text key={i} x={toX(i, len)} y={mT + cH + 18} textAnchor="middle" fontSize="9" fill="#94a3b8" fontFamily="system-ui,sans-serif">{label}</text>
                      ))}
                      <text x={mL + cW / 2} y={H - 1} textAnchor="middle" fontSize="8" fill="#94a3b8" fontFamily="system-ui,sans-serif">Time</text>
                    </svg>
                  )}
                </div>

                {/* Legend */}
                {stepSeries.length > 0 && (
                  <div className="flex items-center gap-3 mt-2 flex-wrap">
                    {stepSeries.map(series => (
                      <span key={series.name} className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-500 dark:text-neutral-400">
                        <span className="w-3 h-1.5 rounded-full inline-block" style={{ background: `linear-gradient(90deg, ${series.palette.line0}, ${series.palette.line1})` }} />
                        {series.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* RIGHT: Top Stations with Errors */}
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">Top Stations with Errors</h3>
                <p className="text-[12px] text-neutral-400 mt-0.5">
                  {(() => {
                    const affected = stations.filter(s => s.With_Error > 0);
                    return affected.length > 0 ? `${Math.min(affected.length, 8)} affected stations` : 'No stations with errors';
                  })()}
                </p>
              </div>
              <button
                onClick={loadStations}
                disabled={loadingStations}
                className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 cursor-pointer p-0.5 transition-colors disabled:opacity-50"
              >
                {loadingStations ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              </button>
            </div>
            {(() => {
              if (loadingStations) {
                return <div className="mt-5 flex items-center justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-neutral-400" /></div>;
              }
              const affected = stations.filter(s => s.With_Error > 0);
              if (affected.length === 0) {
                return <div className="mt-5 flex items-center justify-center py-8"><p className="text-[12px] text-neutral-400">No stations with errors</p></div>;
              }
              const top = [...affected].sort((a, b) => b.With_Error - a.With_Error).slice(0, 8);
              const maxErr = Math.max(...top.map(s => s.With_Error), 1);
              const TILES = 6;
              const shades = ['bg-[#e8f0fe]','bg-[#d2e3fc]','bg-[#669df6]','bg-[#4285f4]','bg-[#1a73e8]','bg-[#1967d2]'];
              return (
                <div className="mt-5 flex flex-col gap-4">
                  {top.map(s => {
                    const filled = Math.max(s.With_Error > 0 ? 1 : 0, Math.round((s.With_Error / maxErr) * TILES));
                    return (
                      <div
                        key={`${s.StationOP}_${s.StationID}`}
                        className="flex items-center gap-3 cursor-pointer group"
                        onClick={onViewBufferRecords}
                      >
                        <div className="w-24 shrink-0">
                          <p className="text-[12px] font-medium text-neutral-800 dark:text-neutral-200 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">OP {s.StationOP}</p>
                          <p className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 truncate">{s.StationID}</p>
                        </div>
                        <div className="flex gap-0.5 flex-1">
                          {Array.from({ length: TILES }, (_, i) => (
                            <div
                              key={i}
                              className={`h-6 flex-1 rounded-md transition-colors ${
                                i < filled ? shades[i] : 'bg-neutral-100 dark:bg-neutral-800'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-100 tabular-nums shrink-0">{s.With_Error}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
          </div>
        </div>

        {/* VIEW: 3D Model Shared Folders Section */}
        <div className="pt-5 border-t border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Folder className="w-4 h-4 text-neutral-400 animate-pulse" />
                Shared Folders
              </h3>
              <p className="text-[12px] text-neutral-400 font-medium mt-1">
                Manage 3D CAD meshes, layouts, and active tooling files associated with production cells.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCreateFolderOpen(true)}
              className="bg-[#4285f4] hover:bg-[#1a73e8] text-white rounded-xl px-4 py-2 text-xs font-semibold transition-all active:scale-95 shadow-sm flex items-center gap-1.5 cursor-pointer"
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

        {/* TABLE MODAL */}
        <AnimatePresence>
          {isTableModalOpen && (
            <motion.div
              key="table-modal-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
              onClick={closeModal}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                className="w-[95vw] h-[90vh] max-h-[calc(100dvh-2rem)] bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal header */}
                <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-700 flex items-center justify-center shrink-0">
                      <Cpu className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">Structure Nodes</h2>
                      <p className="text-[12px] text-neutral-400 leading-tight">{filteredOperations.length} stations</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 flex-1 justify-end">
                    {/* Cell filter dropdown */}
                    <select
                      value={selectedCellFilter}
                      onChange={(e) => setSelectedCellFilter(e.target.value)}
                      className="rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-semibold px-3 py-2 border-0 outline-none cursor-pointer"
                    >
                      <option value="All">All Cells</option>
                      {cells.map(c => (
                        <option key={c.ID} value={String(c.ID)}>{c.NAME}</option>
                      ))}
                    </select>

                    {/* Search input */}
                    <div className="relative">
                      <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search station, ID or OP..."
                        className="pl-9 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs text-neutral-700 dark:text-neutral-200 placeholder-neutral-400 outline-none w-56"
                      />
                    </div>

                    {/* Close button */}
                    <button
                      onClick={closeModal}
                      aria-label="close modal"
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Modal table body */}
                <div className="overflow-x-auto overflow-y-auto flex-1">
                  <StationsTable
                    filteredOperations={filteredOperations}
                    cells={cells}
                    groups={groups}
                    mappedGroupIds={mappedGroupIds}
                    readyOperationIds={readyOperationIds}
                    onToggleReady={handleToggleStationReady}
                    selectedOp={selectedOp}
                    onSelectOp={(op, fromTree) => { setSelectedOp(op); setSelectedFromTree(fromTree); }}
                    collapsedCells={collapsedCells}
                    onToggleCell={toggleCell}
                    openDropdownOpId={openDropdownOpId}
                    onSetDropdownOpId={setOpenDropdownOpId}
                    onRunParse={onRunParse}
                    onStartMapping={onStartMapping}
                    onEditMapping={onEditMapping}
                    showActions={false}
                  />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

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
            onClick={() => { setSelectedFromTree(false); setEditStationModalOpen(false); }}
            className="fixed inset-0 z-60 bg-black/50 backdrop-blur-sm"
          />

          {/* Modal panel — floating, ~88vh, centered vertically */}
          <motion.div
            key="station-modal"
            initial={{ opacity: 0, x: 40, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed right-5 top-1/2 -translate-y-1/2 h-[88vh] max-h-195 w-full max-w-md z-61 bg-white dark:bg-neutral-950 shadow-2xl rounded-3xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between px-7 pt-7 pb-5 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#e8f0fe] dark:bg-[#1a73e8]/20 flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5 text-[#1a73e8]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-50 leading-tight">
                      {selectedOp.StationName}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditStationModalOpen(true)}
                      aria-label="Edit station"
                      className="text-neutral-400 hover:text-sky-500 dark:hover:text-sky-400 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                    Station specs &amp; configuration
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setSelectedFromTree(false); setEditStationModalOpen(false); }}
                className="text-[11px] font-medium text-neutral-500 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ml-3"
              >
                Close
              </button>
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar px-7 py-6 space-y-5">

              {/* Identity row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-neutral-50 dark:bg-neutral-900 rounded-2xl p-3.5 border border-neutral-100 dark:border-neutral-800">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block mb-1">Station ID</span>
                  <span className="font-mono text-[11px] text-neutral-800 dark:text-neutral-100">{selectedOp.StationID}</span>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-900 rounded-2xl p-3.5 border border-neutral-100 dark:border-neutral-800">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block mb-1">OP Code</span>
                  <span className="font-mono text-[11px] text-neutral-800 dark:text-neutral-100">OP {selectedOp.StationOP}</span>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-900 rounded-2xl p-3.5 border border-neutral-100 dark:border-neutral-800">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block mb-1">Status</span>
                  {selectedOp.Deleted === 0 ? (
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-[#1e8e3e]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#34a853] animate-pulse"></span>Online
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-rose-500">Deleted</span>
                  )}
                </div>
              </div>

              {/* Hierarchy Paths */}
              <div>
                <h3 className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400 mb-3">Relational Hierarchy</h3>
                <div className="space-y-2.5">
                  <div className="flex justify-between items-center py-2.5 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-[11px] text-neutral-500 font-medium">Database container</span>
                    <span className="font-mono text-[10px] text-neutral-700 dark:text-neutral-300">[{targetDb}].[dbo]</span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-[11px] text-neutral-500 font-medium">Operation group</span>
                    <span className="font-mono text-[10px] text-[#1a73e8]">ID {selectedOp.id_GROUP}</span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-[11px] text-neutral-500 font-medium">Assembly def</span>
                    <span className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-neutral-700 dark:text-neutral-300">
                        {groups.find(g => g.id === selectedOp.id_GROUP)?.AssemblyName || 'T_BUSH'}
                      </span>
                      {userRole === 'admin' && (
                        <button
                          type="button"
                          onClick={() => setAssemblyModalOpen(true)}
                          aria-label="Edit assembly"
                          className="text-neutral-400 hover:text-sky-500 dark:hover:text-sky-400 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
                    <span className="text-[11px] text-neutral-500 font-medium">Complex FTQ</span>
                    <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${
                      selectedOp.Complex_FTQ === 1
                        ? 'bg-[#e8f0fe] text-[#1a73e8]'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'
                    }`}>
                      {selectedOp.Complex_FTQ === 1 ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  {selectedOp.DoNotMove === 1 && (
                    <div className="flex items-center gap-2 py-2.5 px-4 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-100 dark:border-amber-900/40">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">Safety Lock — station is locked from movement</span>
                    </div>
                  )}
                </div>
              </div>

              <AssemblyComponentSection selectedOp={selectedOp} groups={groups} assemblies={assemblies} userRole={userRole} onUpdateGroupAsmFlag={onUpdateGroupAsmFlag} onToast={onToast} />

              {/* Mapping Headers */}
              <div>
                <h3 className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400 mb-3 flex items-center gap-2">
                  <List className="w-3.5 h-3.5" />
                  Mapping Headers
                  {mappingHeaders.length > 0 && (
                    <span className="ml-auto text-[10px] bg-neutral-100 dark:bg-neutral-800 text-neutral-500 px-2 py-0.5 rounded-full">
                      {mappingHeaders.length} cols
                    </span>
                  )}
                </h3>
                <div className="bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800 px-4 py-2.5 font-mono text-[10px] text-neutral-500 mb-2">
                  [dbo].[TA_LINE_OPERATION_MAP] — id_GROUP = <span className="text-amber-600 dark:text-amber-400 font-semibold">{selectedOp.id_GROUP}</span>
                </div>
                {headersLoading ? (
                  <div className="flex items-center gap-2 py-2 px-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-neutral-400" />
                    <span className="text-[10px] text-neutral-400 font-medium">Loading…</span>
                  </div>
                ) : headersError ? (
                  <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 rounded-xl p-3">
                    <p className="text-[10px] font-semibold text-rose-500">Error loading headers</p>
                    <p className="text-[10px] text-rose-400 mt-0.5 font-mono break-all">{headersError}</p>
                  </div>
                ) : mappingHeaders.length === 0 ? (
                  <div className="flex items-center gap-2 py-3 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-dashed border-neutral-200 dark:border-neutral-700">
                    <Hash className="w-4 h-4 text-neutral-300 dark:text-neutral-600" />
                    <span className="text-[10px] text-neutral-400 font-medium">Not mapped yet</span>
                  </div>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto custom-scrollbar">
                    {mappingHeaders.map((header, i) => (
                      <div key={i} className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 rounded-xl px-3 py-2">
                        <span className="text-[10px] text-neutral-300 font-mono w-4 text-right shrink-0">{i + 1}</span>
                        <span className="text-[10px] text-neutral-600 dark:text-neutral-300 font-mono truncate">{header}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SQL snippet */}
              <div>
                <h3 className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400 mb-3">SQL Context</h3>
                <div className="bg-[#0B192C] rounded-2xl p-4 font-mono text-[10px] leading-relaxed">
                  <pre className="overflow-x-auto text-neutral-300">
{`SELECT * FROM [${targetDb}].[dbo].[TA_LINE_OPERATION]
WHERE [StationID] = '${selectedOp.StationID}';`}
                  </pre>
                </div>
              </div>

            </div>

            {/* Footer actions */}
            <div className="shrink-0 px-7 py-5 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFromTree(false);
                    onRunParse(selectedOp);
                  }}
                  className="flex-1 bg-[#1a73e8] hover:bg-[#1967d2] text-white rounded-xl px-5 py-2.5 text-xs font-semibold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Terminal className="w-4 h-4" /> Run Parse SP
                </button>
                <button
                  type="button"
                  onClick={() => onEditMapping(selectedOp)}
                  className="flex-1 bg-[#0B192C] hover:bg-neutral-800 text-white rounded-xl px-5 py-2.5 text-xs font-semibold transition-all active:scale-95 shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" /> View Mapping
                </button>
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
                  className="w-full bg-rose-50 dark:bg-rose-950/20 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/40 font-semibold text-xs py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" /> Delete Station from DB
                </button>
              )}
            </div>
          </motion.div>
        </>
      )}
      </AnimatePresence>

      <EditStationModal
        isOpen={editStationModalOpen}
        op={selectedOp}
        onClose={() => setEditStationModalOpen(false)}
        onSave={async (data) => {
          if (!selectedOp) return;
          await onUpdateStationFields(selectedOp, data);
          setEditStationModalOpen(false);
          setSelectedFromTree(false);
          setSelectedOp(null);
        }}
      />

      <AssemblyReassignModal
        isOpen={assemblyModalOpen}
        groupId={selectedOp?.id_GROUP ?? null}
        currentAssemblyName={groups.find(g => g.id === selectedOp?.id_GROUP)?.AssemblyName || ''}
        assemblies={assemblies}
        onClose={() => setAssemblyModalOpen(false)}
        onSave={async (name) => {
          if (!selectedOp) return;
          await onUpdateGroupAssembly(selectedOp.id_GROUP, name);
        }}
      />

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
            className="fixed inset-x-4 bottom-4 md:inset-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 z-70 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-6 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#e8f0fe] dark:bg-[#1a73e8]/20 flex items-center justify-center shrink-0">
                  <Folder className="w-5 h-5 text-[#1a73e8]" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-white leading-tight">Folder Details</h3>
                  <span className="text-[10px] text-neutral-400 font-medium font-mono">ID: {selectedFolder.id}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFolderDetailOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
              {/* Folder Name Input */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Folder Name</label>
                <input
                  type="text"
                  value={selectedFolder.name}
                  onChange={(e) => setSelectedFolder(prev => prev ? { ...prev, name: e.target.value } : null)}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#e8f0fe] focus:border-[#1a73e8]"
                />
              </div>

              {/* 3D Model File Info */}
              <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#e8f0fe] dark:bg-[#1a73e8]/10 flex items-center justify-center shrink-0">
                    <Box className="w-5 h-5 text-[#1a73e8]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block leading-none">Loaded 3D Model</span>
                    <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200 block truncate mt-1.5 font-mono">{selectedFolder.modelFile}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-neutral-100 dark:border-neutral-800 pt-3 text-[10px]">
                  <div>
                    <span className="text-neutral-400 font-medium block">Files Count</span>
                    <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">{selectedFolder.filesCount} files</span>
                  </div>
                  <div>
                    <span className="text-neutral-400 font-medium block">Folder Size</span>
                    <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">{selectedFolder.size}</span>
                  </div>
                </div>
              </div>

              {/* Cell Mapping Selector */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Associated Cell</label>
                <select
                  value={selectedFolder.cellId}
                  onChange={(e) => setSelectedFolder(prev => prev ? { ...prev, cellId: Number(e.target.value) } : null)}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#e8f0fe] focus:border-[#1a73e8] cursor-pointer"
                >
                  {cells.map(cell => (
                    <option key={cell.ID} value={cell.ID}>
                      {cell.NAME}
                    </option>
                  ))}
                </select>
              </div>

              {/* Metadata Info */}
              <div className="flex items-center gap-2 text-[10px] text-neutral-400 font-medium">
                <Calendar className="w-3.5 h-3.5" />
                <span>Last Modified:</span>
                <span className="font-mono text-neutral-500">{selectedFolder.modifyDate}</span>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (confirm('Are you sure you want to delete this folder?')) {
                    handleDeleteFolder(selectedFolder.id);
                    setIsFolderDetailOpen(false);
                  }
                }}
                className="bg-rose-50 dark:bg-rose-950/20 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-semibold text-xs px-4 py-2.5 rounded-xl border border-rose-100 dark:border-rose-900/40 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" /> Delete
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsFolderDetailOpen(false)}
                  className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 font-semibold text-xs px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSaveChanges(selectedFolder);
                    setIsFolderDetailOpen(false);
                  }}
                  className="bg-[#1a73e8] hover:bg-[#1967d2] text-white font-semibold text-xs px-5 py-2.5 rounded-xl transition-colors shadow-md cursor-pointer"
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
            className="fixed inset-x-4 bottom-4 md:inset-auto md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 z-70 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-6 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#e8f0fe] dark:bg-[#1a73e8]/20 flex items-center justify-center shrink-0">
                  <FolderPlus className="w-5 h-5 text-[#1a73e8]" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-white leading-tight">Create Shared Folder</h3>
                  <span className="text-[10px] text-neutral-400 font-medium">Store cell CADs & 3D models</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateFolderOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400 transition-colors cursor-pointer"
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
                  <label className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Folder Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Robot Gripper Files"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#e8f0fe] focus:border-[#1a73e8]"
                  />
                </div>

                {/* 3D Model mock dropdown */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">3D CAD Model File</label>
                  <select
                    value={newFolderModel}
                    onChange={(e) => setNewFolderModel(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#e8f0fe] focus:border-[#1a73e8] cursor-pointer"
                  >
                    <option value="assembly_feed_cell.gltf">assembly_feed_cell.gltf (GLTF Model)</option>
                    <option value="fixture_welding_station.obj">fixture_welding_station.obj (Wavefront Mesh)</option>
                    <option value="conveyor_kuka_joint.step">conveyor_kuka_joint.step (STEP CAD)</option>
                    <option value="gripper_pneumatic_v2.fbx">gripper_pneumatic_v2.fbx (FBX Mesh)</option>
                  </select>
                </div>

                {/* Associated Cell */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400">Cell Mapping</label>
                  <select
                    value={newFolderCellId}
                    onChange={(e) => setNewFolderCellId(Number(e.target.value))}
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#e8f0fe] focus:border-[#1a73e8] cursor-pointer"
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
                  <label className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400 block">Card Visual Style</label>
                  <div className="flex gap-3 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setNewFolderColor('light')}
                      className={`flex-1 py-3 px-4 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        newFolderColor === 'light'
                          ? 'bg-[#e8f0fe] border-[#1a73e8] text-[#1a73e8] shadow-sm'
                          : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                      }`}
                    >
                      Light Glassmorphic
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewFolderColor('dark')}
                      className={`flex-1 py-3 px-4 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        newFolderColor === 'dark'
                          ? 'bg-neutral-900 border-[#1a73e8] text-white shadow-sm'
                          : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                      }`}
                    >
                      Dark Indigo Glassmorphic
                    </button>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-6 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCreateFolderOpen(false)}
                  className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 font-semibold text-xs px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-[#1a73e8] hover:bg-[#1967d2] text-white font-semibold text-xs px-5 py-2.5 rounded-xl transition-colors shadow-md cursor-pointer"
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

interface AssemblyComponentSectionProps {
  selectedOp: LineOperation;
  groups: LineGroup[];
  assemblies: AssemblyDef[];
  userRole: 'admin' | 'viewer';
  onUpdateGroupAsmFlag: (groupId: number, value: number) => Promise<void>;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

function AssemblyComponentSection({ selectedOp, groups, assemblies, userRole, onUpdateGroupAsmFlag, onToast }: AssemblyComponentSectionProps) {
  const parentGroup = groups.find(g => g.id === selectedOp.id_GROUP);
  const activeAssembly = assemblies.find(asm => asm.Name === parentGroup?.AssemblyName);
  const { lotComponents, assembledComponents } = useGroupComponentsViewModel(parentGroup?.id ?? null);
  const [isToggling, setIsToggling] = useState(false);

  const handleToggleAsmFlag = async () => {
    if (!parentGroup || isToggling) return;
    const next = parentGroup.isAsmOP_or_FTC === 1 ? 0 : 1;
    setIsToggling(true);
    try {
      await onUpdateGroupAsmFlag(parentGroup.id, next);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error al actualizar el flag', 'error');
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <div>
      <h3 className="text-[10px] font-semibold uppercase tracking-widest text-neutral-400 mb-3">Assembly Component</h3>
      <div className={`flex items-center gap-2 py-2 px-4 rounded-xl border mb-3 ${
        parentGroup?.isAsmOP_or_FTC === 1
          ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40'
          : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-100 dark:border-neutral-800'
      }`}>
        <span className={`w-2 h-2 rounded-full shrink-0 ${
          parentGroup?.isAsmOP_or_FTC === 1 ? 'bg-emerald-400' : 'bg-neutral-400'
        }`} />
        <span className={`text-[10px] font-bold uppercase tracking-widest ${
          parentGroup?.isAsmOP_or_FTC === 1
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-neutral-500'
        }`}>
          {parentGroup?.isAsmOP_or_FTC === 1 ? 'Assembles component' : 'No component assembly'}
        </span>
        {userRole === 'admin' && (
          <button
            type="button"
            role="switch"
            aria-checked={parentGroup?.isAsmOP_or_FTC === 1}
            onClick={handleToggleAsmFlag}
            disabled={isToggling || !parentGroup}
            className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ml-auto"
            style={{ backgroundColor: parentGroup?.isAsmOP_or_FTC === 1 ? '#34d399' : '#a3a3a3' }}
          >
            {isToggling ? (
              <span className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="w-3 h-3 animate-spin text-white" />
              </span>
            ) : (
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ${parentGroup?.isAsmOP_or_FTC === 1 ? 'translate-x-5' : 'translate-x-1'}`} />
            )}
          </button>
        )}
      </div>
      {activeAssembly ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between py-2.5 px-4 bg-[#e8f0fe] dark:bg-[#1a73e8]/10 rounded-xl border border-[#d2e3fc] dark:border-[#1a73e8]/20">
            <span className="font-mono text-[11px] text-[#1a73e8]">{activeAssembly.Name}</span>
            <span className="text-[10px] text-[#1a73e8]/70 truncate ml-2 max-w-36">{activeAssembly.Description || 'No description'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="py-2.5 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block mb-1">Level</span>
              <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                {activeAssembly.Parent ? `Sub (${activeAssembly.Parent})` : 'Main Assembly'}
              </span>
            </div>
            <div className="py-2.5 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block mb-1">Traceability</span>
              <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                {activeAssembly.MainSerial ? `Serial (${activeAssembly.SerialLength || 'Any'} dg)` : 'Lot/Group'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 py-3 px-4 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-100 dark:border-amber-900/40 text-[11px] text-amber-700 dark:text-amber-400">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          No assembly registered in [TA_ASSEMBLY_DEF] for this station.
        </div>
      )}
      {lotComponents.length > 0 && (
        <div className="space-y-1.5 mt-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block px-1">
            Lot Components ({lotComponents.length})
          </span>
          {lotComponents.map(c => (
            <div key={c.Name} className="flex items-center justify-between py-2 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
              <span className="font-mono text-[10px] text-[#1a73e8]">{c.Name}</span>
              <span className="text-[10px] text-neutral-400 truncate ml-2 max-w-36">{c.Description}</span>
            </div>
          ))}
        </div>
      )}
      {assembledComponents.length > 0 && (
        <div className="space-y-1.5 mt-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 block px-1">
            Assembled Components ({assembledComponents.length})
          </span>
          {assembledComponents.map(c => (
            <div key={c.Name} className="flex items-center justify-between py-2 px-4 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-100 dark:border-neutral-800">
              <span className="font-mono text-[10px] text-[#1a73e8]">{c.Name}</span>
              <span className="text-[10px] text-neutral-400 truncate ml-2 max-w-36">{c.Description}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface StationsTableProps {
  filteredOperations: LineOperation[];
  cells: LineCell[];
  groups: LineGroup[];
  mappedGroupIds: Set<number>;
  readyOperationIds: Set<number>;
  onToggleReady: (op: LineOperation, ready: boolean) => void;
  selectedOp: LineOperation | null;
  onSelectOp: (op: LineOperation, fromTree: boolean) => void;
  collapsedCells: Set<number>;
  onToggleCell: (cellId: number) => void;
  openDropdownOpId: number | null;
  onSetDropdownOpId: (id: number | null) => void;
  onRunParse: (op: LineOperation) => void;
  onStartMapping: (op: LineOperation) => void;
  onEditMapping: (op: LineOperation) => void;
  showActions: boolean;
}

function StationsTable({
  filteredOperations,
  cells,
  groups,
  mappedGroupIds,
  readyOperationIds,
  onToggleReady,
  selectedOp,
  onSelectOp,
  collapsedCells,
  onToggleCell,
  openDropdownOpId,
  onSetDropdownOpId,
  onRunParse,
  onStartMapping,
  onEditMapping,
  showActions,
}: StationsTableProps) {
  return (
    <table className="w-full text-left border-collapse">
      <thead className="sticky top-0 z-10">
        <tr className="bg-neutral-50/95 dark:bg-neutral-900/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-700">
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider min-w-56">Structure Node</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Station ID</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">OP</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Assembly</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Mapped</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider text-center">X-Trace Up to Date</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Status</th>
          {showActions && <th className="px-4 py-3 w-24"></th>}
        </tr>
      </thead>
      <tbody className="text-xs text-neutral-700 dark:text-neutral-300">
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
                <tr
                  onClick={() => onToggleCell(cell.ID)}
                  className="bg-neutral-50 dark:bg-neutral-800/60 cursor-pointer select-none hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  <td colSpan={showActions ? 8 : 7} className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      {isCollapsed
                        ? <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                        : <ChevronDown className="w-3.5 h-3.5 text-[#1a73e8] shrink-0" />
                      }
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">{cell.NAME}</span>
                      <span className="text-[9px] font-semibold text-neutral-400 bg-white dark:bg-neutral-700 px-2 py-0.5 rounded-full border border-neutral-200 dark:border-neutral-600 ml-1">
                        {cellOps.length} station{cellOps.length !== 1 ? 's' : ''}
                      </span>
                    </div>
                  </td>
                </tr>
                {!isCollapsed && cellOps.map((op) => {
                  const parentGroup = groups.find(g => g.id === op.id_GROUP);
                  const isSelected = selectedOp?.ID === op.ID;
                  return (
                    <tr
                      key={op.ID}
                      onClick={() => onSelectOp(op, true)}
                      className={`group cursor-pointer transition-colors border-t border-neutral-100 dark:border-neutral-800 ${isSelected ? 'bg-[#e8f0fe] dark:bg-[#1a73e8]/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'}`}
                    >
                      <td className={`px-4 py-3 transition-all ${isSelected ? 'border-l-[3px] border-l-[#1a73e8] pl-3.5' : 'border-l-[3px] border-l-transparent'}`}>
                        <div className="flex items-center gap-2.5">
                          <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${isSelected ? 'bg-[#e8f0fe] dark:bg-[#1a73e8]/20' : 'bg-neutral-50 dark:bg-neutral-800'}`}>
                            <Cpu className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1a73e8]' : 'text-neutral-300 dark:text-neutral-500'}`} />
                          </div>
                          <div>
                            <span className="font-semibold text-neutral-800 dark:text-neutral-100 block leading-tight">{op.StationName}</span>
                            <span className="text-[11px] text-neutral-400 dark:text-neutral-500">{parentGroup?.Description || 'UNKNOWN GROUP'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[12px] text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded">{op.StationID}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 px-2 py-0.5 rounded font-mono text-[12px]">OP {op.StationOP}</span>
                      </td>
                      <td className="px-4 py-3">
                        {parentGroup?.AssemblyName ? (
                          <span className="text-[11px] font-mono font-medium text-[#1a73e8] dark:text-[#669df6] bg-[#e8f0fe] dark:bg-[#1a73e8]/10 px-2 py-0.5 rounded">{parentGroup.AssemblyName}</span>
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {mappedGroupIds.has(parentGroup?.id ?? -1) ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1e8e3e] dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Mapped
                          </span>
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={readyOperationIds.has(op.ID)}
                          onChange={(e) => onToggleReady(op, e.target.checked)}
                          className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                          title="Mark station as up to date in X-Trace"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {op.Deleted === 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase text-[#1e8e3e] dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#34a853] shrink-0"></span>ONLINE
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase text-neutral-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0"></span>OFFLINE
                            </span>
                          )}
                          {op.DoNotMove === 1 && (
                            <span className="flex items-center gap-1 text-[9px] bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-extrabold">
                              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />SAFETY
                            </span>
                          )}
                        </div>
                      </td>
                      {showActions && (
                        <td className="px-3 py-3">
                          <div className={`flex items-center justify-end transition-opacity ${openDropdownOpId === op.ID ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                            <div className="relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSetDropdownOpId(openDropdownOpId === op.ID ? null : op.ID);
                                }}
                                className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 dark:text-neutral-400 transition-colors cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {openDropdownOpId === op.ID && (
                                <>
                                  <div className="fixed inset-0 z-30" onClick={(e) => { e.stopPropagation(); onSetDropdownOpId(null); }} />
                                  <div className="absolute right-0 mt-1 w-36 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-lg py-1 z-40 animate-in fade-in slide-in-from-top-1 duration-100">
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); onSetDropdownOpId(null); onRunParse(op); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left cursor-pointer"
                                    >
                                      <PlayCircle className="w-3.5 h-3.5 text-[#1a73e8]" />Run Parse
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); onSetDropdownOpId(null); onEditMapping(op); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left cursor-pointer"
                                    >
                                      <GitMerge className="w-3.5 h-3.5 text-neutral-900 dark:text-[#1a73e8]" />
                                      View Mapping
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          });
        })() : (
          <tr>
            <td colSpan={showActions ? 8 : 7} className="py-20 text-center">
              <div className="flex flex-col items-center gap-3 opacity-60">
                <svg width="64" height="64" viewBox="0 0 64 64" fill="none" className="text-neutral-300 dark:text-neutral-700">
                  <rect x="8" y="16" width="48" height="36" rx="6" stroke="currentColor" strokeWidth="2" fill="none"/>
                  <path d="M8 24h48" stroke="currentColor" strokeWidth="2"/>
                  <path d="M20 32h8M20 40h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  <circle cx="48" cy="38" r="8" fill="white" className="dark:fill-neutral-900"/>
                  <path d="M44 38h8M48 34v8" stroke="#bdc1c6" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                <p className="text-sm font-semibold text-neutral-400 dark:text-neutral-500">No matching records</p>
                <p className="text-xs text-neutral-300 dark:text-neutral-600 max-w-50">Try adjusting your search term or cell filter</p>
              </div>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

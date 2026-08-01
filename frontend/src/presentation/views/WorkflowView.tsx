import React, { useState, useCallback, useRef, useEffect, createContext, useContext, useMemo, DragEvent } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  useReactFlow,
  MarkerType,
  Panel,
  type NodeTypes,
  type Node,
  type Edge,
  type Connection,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { motion, AnimatePresence } from 'motion/react';
import {
  GitBranch,
  Plus,
  Trash2,
  Save,
  Layers,
  Cpu,
  Zap,
  Type,
  ChevronRight,
  X,
  FolderOpen,
  Loader2,
  CheckCircle,
  GripVertical,
  ArrowRight,
  Eye,
  Pencil,
  Package,
  Hash,
  Link2,
  AlertCircle,
  ChevronDown,
  MonitorDot,
  StickyNote,
  Database,
  Settings2,
  Activity,
  MoreVertical,
  MapPin,
  List,
} from 'lucide-react';

import {
  LineCell,
  LineGroup,
  LineOperation,
  AssemblyDef,
  WorkflowNode,
  WorkflowEdge,
  WorkflowProject,
} from '../../domain/entities';
import { useWorkflowViewModel } from '../viewmodels/useWorkflowViewModel';
import { ToastType } from '../components/Toast';
import { ApiService } from '../../data/datasources/api';

// ─── View mode type ───────────────────────────────────────────────────────────

type ViewMode = 'edit' | 'view';

// ─── Note colors ──────────────────────────────────────────────────────────────

const NOTE_COLORS = [
  { key: 'yellow', bg: '#FEF9C3', border: '#FDE047', text: '#713F12', accent: '#CA8A04' },
  { key: 'green',  bg: '#DCFCE7', border: '#86EFAC', text: '#14532D', accent: '#16A34A' },
  { key: 'blue',   bg: '#DBEAFE', border: '#93C5FD', text: '#1E3A5F', accent: '#2563EB' },
  { key: 'pink',   bg: '#FCE7F3', border: '#F9A8D4', text: '#831843', accent: '#DB2777' },
  { key: 'purple', bg: '#EDE9FE', border: '#C4B5FD', text: '#3B0764', accent: '#7C3AED' },
  { key: 'orange', bg: '#FFEDD5', border: '#FED7AA', text: '#7C2D12', accent: '#EA580C' },
] as const;

type NoteColorKey = (typeof NOTE_COLORS)[number]['key'];

function getNoteColor(key: string) {
  return NOTE_COLORS.find(c => c.key === key) ?? NOTE_COLORS[0];
}

// ─── Canvas Context ───────────────────────────────────────────────────────────

interface WorkflowCanvasCtx {
  projects: WorkflowProject[];
  assemblies: AssemblyDef[];
  currentProjectId: string | null;
  isEditMode: boolean;
  mappedGroupIds: Set<number>;
  onRequestDefineAssembly: (nodeId: string) => void;
  onNavigateToWorkflow: (workflowId: string) => void;
}

const WorkflowCanvasContext = createContext<WorkflowCanvasCtx>({
  projects: [],
  assemblies: [],
  currentProjectId: null,
  isEditMode: false,
  mappedGroupIds: new Set(),
  onRequestDefineAssembly: () => {},
  onNavigateToWorkflow: () => {},
});

// ─── Props ────────────────────────────────────────────────────────────────────

interface WorkflowViewProps {
  cells: LineCell[];
  groups: LineGroup[];
  operations: LineOperation[];
  assemblies: AssemblyDef[];
  onToast: (message: string, type: ToastType) => void;
}

// ─── Node data for detail panel ───────────────────────────────────────────────

interface SelectedNodeInfo {
  type: 'operationNode' | 'labelNode' | 'noteNode';
  opNumber?: number;
  opDescription?: string;
  assemblyName?: string;
  groupId?: number;
  stationCount?: number;
  stationId?: number;
  stationIdCode?: string;
  text?: string;
  color?: string;
}

// ─── Custom Node: OperationNode ───────────────────────────────────────────────

function OperationNode({ id, data, selected }: NodeProps) {
  const opNumber = data.opNumber as number;
  const opDescription = data.opDescription as string;
  const assemblyName = data.assemblyName as string;
  const stationName = data.stationName as string | undefined;
  const stationIdCode = data.stationIdCode as string | undefined;
  const assemblyWorkflowId = data.assemblyWorkflowId as string | undefined;
  const assemblyWorkflowName = data.assemblyWorkflowName as string | undefined;

  const displayName = stationName || opDescription;

  const { isEditMode, onRequestDefineAssembly, onNavigateToWorkflow, assemblies, mappedGroupIds } = useContext(WorkflowCanvasContext);
  const assembly = assemblies.find(a => a.Name === assemblyName);
  const groupId = data.groupId as number | undefined;
  const isMapped = groupId !== undefined && mappedGroupIds.has(groupId);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof HTMLElement && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [menuOpen]);

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl shadow-lg transition-all min-w-52.5 max-w-67.5 ${
        selected
          ? 'ring-2 ring-sky-500 shadow-sky-200/40'
          : 'border border-slate-200 dark:border-slate-700'
      }`}
    >
      <Handle type="target" position={Position.Left} className="w-3! h-3! bg-sky-500! border-2! border-white! dark:border-slate-900!" />
      <div className="bg-[#0B192C] px-3.5 py-2.5 flex items-center gap-2.5 rounded-t-2xl">
        <div className="w-7 h-7 rounded-xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-900/40">
          <Zap className="w-3.5 h-3.5 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-[8px] font-bold uppercase tracking-widest text-slate-500">Operation</p>
            {isMapped && (
              <span className="flex items-center gap-0.5 bg-emerald-500/20 border border-emerald-500/40 rounded-full px-1.5 py-0.5">
                <CheckCircle className="w-2.5 h-2.5 text-emerald-400" />
                <span className="text-[7px] font-black text-emerald-400 uppercase tracking-wider">Mapped</span>
              </span>
            )}
          </div>
          <h3 className="text-xs font-black text-white leading-tight truncate">{displayName}</h3>
          <p className="text-[9px] font-mono font-bold text-sky-400 mt-0.5">OP{opNumber}</p>
        </div>
        {isEditMode && (
          <div className="relative shrink-0" ref={menuRef}>
            <button
              onMouseDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
              className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 z-50 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl min-w-44 py-1 overflow-hidden">
                <button
                  onMouseDown={e => e.stopPropagation()}
                  onClick={e => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onRequestDefineAssembly(id);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer text-left"
                >
                  <Link2 className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                  Define as assembly station
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="px-3.5 py-2.5 space-y-1.5 overflow-hidden">
        {stationIdCode && (
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3 h-3 text-sky-500 shrink-0" />
            <p className="text-[10px] text-sky-600 dark:text-sky-400 font-mono font-bold truncate">{stationIdCode}</p>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <Layers className="w-3 h-3 text-slate-400 shrink-0" />
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">{assemblyName}</p>
        </div>
        {assemblyWorkflowId && assemblyWorkflowName && (
          <button
            onMouseDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onNavigateToWorkflow(assemblyWorkflowId); }}
            className="mt-0.5 w-full flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 active:scale-95 transition-all text-white rounded-lg px-2.5 py-1 cursor-pointer"
          >
            <Link2 className="w-3 h-3 shrink-0" />
            <span className="text-[9px] font-bold truncate">{assemblyWorkflowName}</span>
          </button>
        )}
      </div>

      {/* Assembly info section */}
      {assembly && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-3.5 py-2.5 bg-indigo-50/60 dark:bg-indigo-950/10 rounded-b-2xl">
          <div className="flex items-center gap-1 mb-1.5">
            <Package className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
            <p className="text-[8px] font-black uppercase tracking-widest text-indigo-400">Assembly</p>
          </div>
          <p className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200 font-mono truncate">{assembly.Name}</p>
          <p className="text-[9px] text-indigo-400 dark:text-indigo-500 leading-snug mt-0.5">
            Details will appear once mapping is complete.
          </p>
        </div>
      )}
      <Handle type="source" position={Position.Right} className="w-3! h-3! bg-sky-500! border-2! border-white! dark:border-slate-900!" />
    </div>
  );
}

// ─── Custom Node: LabelNode ───────────────────────────────────────────────────

function LabelNode({ data, selected }: NodeProps) {
  const text = data.text as string;
  return (
    <div
      className={`rounded-xl px-4 py-3 min-w-35 max-w-75 transition-all ${
        selected
          ? 'bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400'
          : 'bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60'
      }`}
    >
      <Handle type="target" position={Position.Left} className="w-3! h-3! bg-amber-400! border-2! border-white! dark:border-slate-950!" />
      <div className="flex items-start gap-2">
        <Type className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" />
        <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 whitespace-pre-wrap wrap-break-word leading-snug">
          {text || 'Label'}
        </p>
      </div>
      <Handle type="source" position={Position.Right} className="w-3! h-3! bg-amber-400! border-2! border-white! dark:border-slate-950!" />
    </div>
  );
}

// ─── Custom Node: NoteNode ────────────────────────────────────────────────────

function NoteNode({ data, selected }: NodeProps) {
  const text = data.text as string;
  const color = getNoteColor((data.color as string) || 'yellow');

  return (
    <div
      style={{
        backgroundColor: color.bg,
        borderColor: selected ? color.accent : color.border,
        borderWidth: selected ? 2 : 1,
        borderStyle: 'solid',
      }}
      className="rounded-2xl overflow-hidden min-w-44 max-w-72 shadow-md transition-all"
    >
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: color.accent, borderColor: 'white', width: 12, height: 12 }}
        className="border-2!"
      />
      <div style={{ backgroundColor: color.border }} className="px-3 py-1.5 flex items-center gap-1.5">
        <StickyNote style={{ color: color.accent }} className="w-3 h-3 shrink-0" />
        <p style={{ color: color.text }} className="text-[9px] font-black uppercase tracking-widest">Note</p>
      </div>
      <div className="px-3.5 py-2.5">
        <p style={{ color: color.text }} className="text-[11px] font-semibold whitespace-pre-wrap leading-snug">
          {text || 'Double-click to edit…'}
        </p>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: color.accent, borderColor: 'white', width: 12, height: 12 }}
        className="border-2!"
      />
    </div>
  );
}

const NODE_TYPES: NodeTypes = {
  operationNode: OperationNode,
  labelNode: LabelNode,
  noteNode: NoteNode,
};

const DEFAULT_EDGE_OPTIONS = {
  type: 'smoothstep',
  animated: true,
  markerEnd: { type: MarkerType.ArrowClosed, color: '#0284C7' },
  style: { stroke: '#0284C7', strokeWidth: 2 },
};

// ─── View Mode Detail Panel ───────────────────────────────────────────────────

interface ViewDetailPanelProps {
  info: SelectedNodeInfo;
  groups: LineGroup[];
  operations: LineOperation[];
  assemblies: AssemblyDef[];
  onClose: () => void;
}

function ViewDetailPanel({ info, groups, operations, assemblies, onClose }: ViewDetailPanelProps) {
  const [showDeleted, setShowDeleted] = useState(false);
  const [mappingHeaders, setMappingHeaders] = useState<string[]>([]);
  const [headersLoading, setHeadersLoading] = useState(false);
  const [headersError, setHeadersError] = useState<string | null>(null);

  useEffect(() => {
    if (info.type !== 'operationNode') return;
    if (!info.groupId && info.groupId !== 0) return;
    setMappingHeaders([]);
    setHeadersError(null);
    setHeadersLoading(true);
    ApiService.getMappingHeadersForGroup(info.groupId)
      .then(setMappingHeaders)
      .catch((err: Error) => setHeadersError(err?.message ?? 'Unknown error'))
      .finally(() => setHeadersLoading(false));
  }, [info.type, info.groupId]);

  if (info.type === 'noteNode') {
    const color = getNoteColor(info.color || 'yellow');
    return (
      <motion.div
        key="note-panel"
        initial={{ x: '100%', opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: '100%', opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        className="absolute right-0 top-0 bottom-0 w-80 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl z-20 flex flex-col overflow-hidden"
      >
        <div
          style={{ backgroundColor: color.border + '66' }}
          className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <StickyNote style={{ color: color.accent }} className="w-4 h-4" />
            <p style={{ color: color.text }} className="text-xs font-black uppercase tracking-tight">Note</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
        <div className="p-5 flex-1">
          <div
            style={{ backgroundColor: color.bg, borderColor: color.border }}
            className="border rounded-2xl p-4"
          >
            <p style={{ color: color.text }} className="text-sm font-semibold whitespace-pre-wrap leading-relaxed">
              {info.text || '(empty note)'}
            </p>
          </div>
        </div>
      </motion.div>
    );
  }

  if (info.type === 'labelNode') {
    return (
      <motion.div
        key="label-panel"
        initial={{ x: '100%', opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: '100%', opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        className="absolute right-0 top-0 bottom-0 w-80 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl z-20 flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-amber-50/50 dark:bg-amber-950/20">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-amber-500" />
            <p className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-tight">Text Label</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
        <div className="p-5 flex-1">
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-2xl p-4">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-200 whitespace-pre-wrap leading-relaxed">
              {info.text || 'Label'}
            </p>
          </div>
        </div>
      </motion.div>
    );
  }

  const group = groups.find(g => g.id === info.groupId);
  const assembly = assemblies.find(a => a.Name === info.assemblyName);
  const parentAssembly = assembly?.Parent ? assemblies.find(a => a.Name === assembly.Parent) : null;
  const childAssemblies = assemblies.filter(a => a.Parent === info.assemblyName);
  const activeStations = operations.filter(op => op.id_GROUP === info.groupId && op.Deleted === 0);
  const deletedStations = operations.filter(op => op.id_GROUP === info.groupId && op.Deleted === 1);
  const displayTitle = activeStations[0]?.StationName || info.opDescription || `OP${info.opNumber}`;

  const hasFlags = group && (group.isAsmOP_or_FTC === 1 || group.Force_UTT_Check === 1 || group.Force_EmptySerials === 1);

  return (
    <motion.div
      key="op-panel"
      initial={{ x: '100%', opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: '100%', opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      className="absolute right-0 top-0 bottom-0 w-[440px] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl z-20 flex flex-col overflow-hidden"
    >
      {/* ── Header ── */}
      <div className="bg-[#0B192C] px-5 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-900/40">
            <Zap className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-[8px] font-bold uppercase tracking-widest text-slate-500">Operation</p>
            <h3 className="text-sm font-black text-white leading-tight truncate">{displayTitle}</h3>
            <div className="flex items-center gap-2 mt-0.5">
              <p className="text-[10px] font-mono font-bold text-sky-400">OP{info.opNumber}</p>
              {info.stationIdCode && (
                <p className="text-[9px] font-mono font-bold text-slate-400">{info.stationIdCode}</p>
              )}
            </div>
          </div>
        </div>
        <button onClick={onClose} className="p-1.5 hover:bg-slate-700 rounded-xl transition-colors shrink-0 ml-2 cursor-pointer">
          <X className="w-4 h-4 text-slate-400" />
        </button>
      </div>

      {/* ── Scrollable body ── */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">

        {/* 1. Operation Config */}
        {group && (
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 mb-3">
              <Settings2 className="w-3.5 h-3.5 text-slate-400" />
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Operation Config</p>
            </div>

            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug mb-3">{group.Description}</p>

            {hasFlags && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {group.isAsmOP_or_FTC === 1 && (
                  <span className="text-[9px] font-bold bg-indigo-100 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800">
                    Assembly OP / FTC
                  </span>
                )}
                {group.Force_UTT_Check === 1 && (
                  <span className="text-[9px] font-bold bg-amber-100 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                    Force UTT Check
                  </span>
                )}
                {group.Force_EmptySerials === 1 && (
                  <span className="text-[9px] font-bold bg-rose-100 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800">
                    Force Empty Serials
                  </span>
                )}
              </div>
            )}

            {group.PLC_PassValue && (
              <div className="flex items-center gap-2">
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest shrink-0">PLC Pass Value</p>
                <span className="font-mono text-[10px] font-bold bg-sky-50 dark:bg-sky-950/20 text-sky-600 dark:text-sky-400 px-2.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-800">
                  {group.PLC_PassValue}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 2. Mapping Headers */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <List className="w-3.5 h-3.5 text-emerald-500" />
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Mapping Headers</p>
            </div>
            {mappingHeaders.length > 0 && (
              <span className="text-[8px] font-bold bg-emerald-100 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                {mappingHeaders.length} cols
              </span>
            )}
          </div>

          <div className="bg-[#0B192C]/5 dark:bg-[#0B192C]/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 font-mono text-[9px] leading-relaxed mb-3">
            <span className="text-slate-400 dark:text-slate-500">[dbo].</span>
            <span className="text-sky-600 dark:text-sky-400 font-bold">[TA_LINE_OPERATION_MAP]</span>
            <span className="text-slate-400 dark:text-slate-500"> — id_GROUP = </span>
            <span className="text-amber-600 dark:text-amber-400 font-bold">{info.groupId ?? '—'}</span>
          </div>

          {headersLoading ? (
            <div className="flex items-center gap-2 py-3">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
              <p className="text-[10px] text-slate-400 font-semibold">Loading mapping…</p>
            </div>
          ) : headersError ? (
            <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 rounded-xl px-3 py-2.5">
              <p className="text-[9px] font-bold text-rose-600 dark:text-rose-400">Error fetching headers</p>
              <p className="text-[9px] text-rose-500 dark:text-rose-500 mt-0.5 font-mono break-all">{headersError}</p>
            </div>
          ) : mappingHeaders.length === 0 ? (
            <div className="bg-slate-50 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-3 flex items-center gap-2.5">
              <Hash className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
              <div>
                <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500">Not mapped</p>
                <p className="text-[9px] text-slate-400 dark:text-slate-600 mt-0.5">No entries for id_GROUP = {info.groupId}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              {mappingHeaders.map((header, i) => (
                <div key={i} className="flex items-center gap-2.5 bg-emerald-50/60 dark:bg-emerald-950/10 border border-emerald-100 dark:border-emerald-900/30 rounded-xl px-3 py-2">
                  <span className="text-[8px] font-black text-emerald-400 dark:text-emerald-600 font-mono w-4 text-right shrink-0">{i + 1}</span>
                  <p className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 font-mono truncate">{header}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Assembly Component */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 mb-3">
            <Package className="w-3.5 h-3.5 text-indigo-500" />
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Assembly Component</p>
          </div>

          {assembly ? (
            <div className="space-y-2.5">
              <div className="bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-2xl p-3.5">
                <p className="text-xs font-black text-indigo-800 dark:text-indigo-200 font-mono">{assembly.Name}</p>
                <p className="text-[10px] text-indigo-600 dark:text-indigo-400 mt-0.5 leading-snug">{assembly.Description}</p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {assembly.MainSerial === 1 && (
                    <span className="text-[9px] font-bold bg-sky-100 dark:bg-sky-950/30 text-sky-600 dark:text-sky-400 px-2 py-0.5 rounded-full border border-sky-200 dark:border-sky-800">
                      Main Serial
                    </span>
                  )}
                  {assembly.SerialLength && (
                    <span className="text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded-full font-mono">
                      Length: {assembly.SerialLength}
                    </span>
                  )}
                  {assembly.Parent && (
                    <span className="text-[9px] font-bold bg-violet-100 dark:bg-violet-950/30 text-violet-600 dark:text-violet-400 px-2 py-0.5 rounded-full border border-violet-200 dark:border-violet-800">
                      Sub-component
                    </span>
                  )}
                </div>
              </div>

              {parentAssembly && (
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1.5 flex items-center gap-1">
                    <ChevronRight className="w-3 h-3" /> Parent Assembly
                  </p>
                  <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                    <Link2 className="w-3 h-3 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-slate-700 dark:text-slate-200 font-mono truncate">{parentAssembly.Name}</p>
                      <p className="text-[9px] text-slate-400 truncate">{parentAssembly.Description}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-400">
              <AlertCircle className="w-3.5 h-3.5" />
              <p className="text-[10px] font-semibold">Assembly not found: {info.assemblyName}</p>
            </div>
          )}
        </div>

        {/* 4. Sub-Components */}
        {childAssemblies.length > 0 && (
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 mb-3">
              <Layers className="w-3.5 h-3.5 text-violet-500" />
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                Sub-Components ({childAssemblies.length})
              </p>
            </div>
            <div className="space-y-1.5">
              {childAssemblies.map(child => (
                <div key={child.id} className="flex items-center gap-2 bg-violet-50/50 dark:bg-violet-950/10 border border-violet-100 dark:border-violet-900/30 rounded-xl px-3 py-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold text-violet-800 dark:text-violet-300 font-mono truncate">{child.Name}</p>
                    <p className="text-[9px] text-slate-400 truncate">{child.Description}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {child.MainSerial === 1 && (
                      <span className="text-[8px] font-bold text-sky-500 bg-sky-50 dark:bg-sky-950/20 px-1.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-800">SERIAL</span>
                    )}
                    {child.SerialLength && (
                      <span className="text-[8px] font-mono font-bold text-slate-500 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded-full">{child.SerialLength}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. Station Roster */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <MonitorDot className="w-3.5 h-3.5 text-emerald-500" />
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                Active Stations ({activeStations.length})
              </p>
            </div>
            {activeStations.some(s => s.Complex_FTQ === 1) && (
              <span className="text-[8px] font-bold bg-violet-100 dark:bg-violet-950/30 text-violet-600 dark:text-violet-400 px-2 py-0.5 rounded-full border border-violet-200 dark:border-violet-800">
                FTQ Enabled
              </span>
            )}
          </div>

          {activeStations.length === 0 ? (
            <p className="text-[10px] text-slate-400 font-semibold">No active stations registered.</p>
          ) : (
            <div className="space-y-2">
              {activeStations.map(st => (
                <div key={st.ID} className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  {/* Station identity */}
                  <div className="px-3 py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono font-bold text-sky-600 dark:text-sky-400 truncate">{st.StationID}</p>
                      <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-200 mt-0.5 truncate">{st.StationName}</p>
                      <p className="text-[9px] font-mono text-slate-400 mt-0.5">OP{st.StationOP}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[8px] font-bold bg-emerald-100 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">ACTIVE</span>
                      {st.DoNotMove === 1 && (
                        <span className="text-[8px] font-bold bg-amber-100 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">LOCK</span>
                      )}
                      {st.Complex_FTQ === 1 && (
                        <span className="text-[8px] font-bold bg-violet-100 dark:bg-violet-950/30 text-violet-600 dark:text-violet-400 px-1.5 py-0.5 rounded-full border border-violet-200 dark:border-violet-800">FTQ</span>
                      )}
                    </div>
                  </div>

                  {/* FTQ detail row — only for Complex_FTQ stations */}
                  {st.Complex_FTQ === 1 && (
                    <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-700 bg-violet-50/60 dark:bg-violet-950/10 flex items-center gap-4">
                      <Activity className="w-3 h-3 text-violet-400 shrink-0" />
                      <div className="flex items-center gap-1.5">
                        <p className="text-[8px] font-bold text-slate-400 uppercase">FTQ Result</p>
                        {st.FTQ_DATA_Result === 1 ? (
                          <span className="text-[8px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-1.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">PASS</span>
                        ) : st.FTQ_DATA_Result === 0 ? (
                          <span className="text-[8px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/20 px-1.5 py-0.5 rounded-full border border-rose-200 dark:border-rose-800">FAIL</span>
                        ) : (
                          <span className="text-[8px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded-full">—</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <p className="text-[8px] font-bold text-slate-400 uppercase">UTT</p>
                        {st.FTQ_DATA_UTT === 1 ? (
                          <span className="text-[8px] font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/20 px-1.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-800">ON</span>
                        ) : st.FTQ_DATA_UTT === 0 ? (
                          <span className="text-[8px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded-full">OFF</span>
                        ) : (
                          <span className="text-[8px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded-full">—</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Deleted stations — collapsible */}
          {deletedStations.length > 0 && (
            <div className="mt-2">
              <button
                onClick={() => setShowDeleted(v => !v)}
                className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <ChevronDown className={`w-3 h-3 transition-transform ${showDeleted ? 'rotate-180' : ''}`} />
                {deletedStations.length} deleted station{deletedStations.length !== 1 ? 's' : ''}
              </button>
              {showDeleted && (
                <div className="mt-1.5 space-y-1">
                  {deletedStations.map(st => (
                    <div key={st.ID} className="bg-rose-50/50 dark:bg-rose-950/10 border border-rose-100 dark:border-rose-900/30 rounded-xl px-3 py-2 opacity-60">
                      <p className="text-[10px] font-mono font-bold text-rose-500 line-through truncate">{st.StationID}</p>
                      <p className="text-[9px] text-slate-400 truncate">{st.StationName}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 6. Database Context */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 mb-3">
            <Database className="w-3.5 h-3.5 text-slate-400" />
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Database Context</p>
          </div>
          <div className="space-y-2">
            <div className="bg-[#0B192C]/5 dark:bg-[#0B192C]/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-[9px] leading-relaxed">
              <span className="text-slate-400 dark:text-slate-500">[NexTrace].[dbo].</span>
              <span className="text-sky-600 dark:text-sky-400 font-bold">[TA_LINE_OPERATION]</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">id_GROUP</p>
                <p className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">{info.groupId}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">OP Code</p>
                <p className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">OP{info.opNumber}</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">Stations</p>
                <p className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">{activeStations.length}</p>
              </div>
            </div>
            {activeStations.length > 0 && (
              <div className="bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5">
                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Station IDs</p>
                <div className="flex flex-wrap gap-1">
                  {activeStations.map(s => (
                    <span key={s.ID} className="font-mono text-[9px] font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/20 px-2 py-0.5 rounded-full border border-sky-200 dark:border-sky-800">
                      {s.StationID}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

      </div>
    </motion.div>
  );
}

// ─── Assembly Picker Modal ────────────────────────────────────────────────────

interface AssemblyPickerModalProps {
  projects: WorkflowProject[];
  currentProjectId: string | null;
  onSelect: (project: WorkflowProject) => void;
  onClose: () => void;
}

function AssemblyPickerModal({ projects, currentProjectId, onSelect, onClose }: AssemblyPickerModalProps) {
  const available = projects.filter(p => p.id !== currentProjectId);

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onMouseDown={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        onMouseDown={e => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-80 overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-orange-500" />
            <p className="text-xs font-black text-slate-800 dark:text-white">Link to workflow</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
        <div className="p-3 max-h-72 overflow-y-auto">
          {available.length === 0 ? (
            <div className="py-8 text-center">
              <GitBranch className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">No other workflows available</p>
            </div>
          ) : (
            <div className="space-y-1">
              {available.map(p => (
                <button
                  key={p.id}
                  onClick={() => onSelect(p)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-orange-50 dark:hover:bg-orange-950/30 hover:border-orange-200 dark:hover:border-orange-800 border border-transparent transition-all text-left cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-orange-100 dark:bg-orange-900/40 flex items-center justify-center shrink-0">
                    <GitBranch className="w-3.5 h-3.5 text-orange-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-800 dark:text-white truncate group-hover:text-orange-700 dark:group-hover:text-orange-300 transition-colors">{p.name}</p>
                    <p className="text-[10px] text-slate-400 font-mono truncate">{p.cell_name}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ─── Canvas (inside ReactFlowProvider) ───────────────────────────────────────

interface CanvasProps {
  selectedProject: WorkflowProject | null;
  saving: boolean;
  isViewMode: boolean;
  pendingLabelDrop: boolean;
  onPendingLabelDone: () => void;
  pendingNoteColor: string | null;
  onPendingNoteDone: () => void;
  onSave: (nodes: WorkflowNode[], edges: WorkflowEdge[]) => void;
  onToast: (message: string, type: ToastType) => void;
  onUsedStationIdsChange: (ids: Set<number>) => void;
  onNodeSelect: (info: SelectedNodeInfo | null) => void;
  projects: WorkflowProject[];
  assemblies: AssemblyDef[];
  mappedGroupIds: Set<number>;
  onNavigateToWorkflow: (workflowId: string) => void;
}

function Canvas({
  selectedProject,
  saving,
  isViewMode,
  pendingLabelDrop,
  onPendingLabelDone,
  pendingNoteColor,
  onPendingNoteDone,
  onSave,
  onToast,
  onUsedStationIdsChange,
  onNodeSelect,
  projects,
  assemblies,
  mappedGroupIds,
  onNavigateToWorkflow,
}: CanvasProps) {
  const { screenToFlowPosition, getViewport } = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const isInitialLoad = useRef(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [draftColor, setDraftColor] = useState<NoteColorKey>('yellow');
  const [notePickerOpen, setNotePickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [assemblyPickerNodeId, setAssemblyPickerNodeId] = useState<string | null>(null);

  const canvasCtxValue = useMemo<WorkflowCanvasCtx>(() => ({
    projects,
    assemblies,
    currentProjectId: selectedProject?.id ?? null,
    isEditMode: !isViewMode,
    mappedGroupIds,
    onRequestDefineAssembly: (nodeId: string) => setAssemblyPickerNodeId(nodeId),
    onNavigateToWorkflow,
  }), [projects, assemblies, selectedProject?.id, isViewMode, mappedGroupIds, onNavigateToWorkflow]);

  useEffect(() => {
    if (editingNodeId && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [editingNodeId]);

  // Sync on project change
  useEffect(() => {
    isInitialLoad.current = true;
    onNodeSelect(null);
    if (selectedProject) {
      setNodes(selectedProject.nodes as Node[]);
      setEdges(selectedProject.edges as Edge[]);
    } else {
      setNodes([]);
      setEdges([]);
    }
    const t = setTimeout(() => { isInitialLoad.current = false; }, 400);
    return () => clearTimeout(t);
  }, [selectedProject?.id]);

  // Report used station IDs to parent whenever nodes change
  useEffect(() => {
    const ids = new Set<number>(
      nodes
        .filter(n => n.type === 'operationNode')
        .map(n => (n.data as { stationId?: number }).stationId)
        .filter((id): id is number => typeof id === 'number')
    );
    onUsedStationIdsChange(ids);
  }, [nodes]);

  // Auto-save with debounce
  useEffect(() => {
    if (isInitialLoad.current || !selectedProject) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      onSave(nodes as unknown as WorkflowNode[], edges as unknown as WorkflowEdge[]);
    }, 1800);
    return () => clearTimeout(saveTimerRef.current);
  }, [nodes, edges]);

  // Add label from sidebar button
  useEffect(() => {
    if (!pendingLabelDrop || !selectedProject) return;
    const vp = getViewport();
    const cx = (window.innerWidth / 2 - vp.x) / vp.zoom;
    const cy = (window.innerHeight / 2 - vp.y) / vp.zoom;
    const newNode: Node = {
      id: `labelNode-${Date.now()}`,
      type: 'labelNode',
      position: { x: cx - 75, y: cy - 30 },
      data: { text: 'Label' },
    };
    setNodes(prev => [...prev, newNode]);
    onPendingLabelDone();
  }, [pendingLabelDrop]);

  // Add note from sidebar button
  useEffect(() => {
    if (!pendingNoteColor || !selectedProject) return;
    const vp = getViewport();
    const cx = (window.innerWidth / 2 - vp.x) / vp.zoom;
    const cy = (window.innerHeight / 2 - vp.y) / vp.zoom;
    const newNode: Node = {
      id: `noteNode-${Date.now()}`,
      type: 'noteNode',
      position: { x: cx - 88, y: cy - 40 },
      data: { text: 'Note', color: pendingNoteColor },
    };
    setNodes(prev => [...prev, newNode]);
    onPendingNoteDone();
  }, [pendingNoteColor]);

  const onConnect = useCallback((params: Connection) => {
    setEdges(eds =>
      addEdge(
        {
          ...params,
          id: `e-${params.source}-${params.target}-${Date.now()}`,
          type: 'smoothstep',
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed, color: '#0284C7' },
          style: { stroke: '#0284C7', strokeWidth: 2 },
        } as Edge,
        eds
      )
    );
  }, []);

  const onDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData('application/workflow-node');
      if (!raw) return;
      let parsed: { type: string; data: Record<string, unknown> };
      try { parsed = JSON.parse(raw); } catch { return; }
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const newNode: Node = {
        id: `${parsed.type}-${Date.now()}`,
        type: parsed.type,
        position,
        data: parsed.data,
      };
      setNodes(prev => [...prev, newNode]);
    },
    [screenToFlowPosition]
  );

  const onNodeDoubleClick = useCallback((_: React.MouseEvent, node: Node) => {
    if (isViewMode) return;
    if (node.type === 'labelNode') {
      setDraftText((node.data.text as string) || '');
      setEditingNodeId(node.id);
    } else if (node.type === 'noteNode') {
      setDraftText((node.data.text as string) || '');
      setDraftColor(((node.data.color as string) || 'yellow') as NoteColorKey);
      setEditingNodeId(node.id);
    }
  }, [isViewMode]);

  const handleNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    if (!isViewMode) return;
    if (node.type === 'operationNode') {
      onNodeSelect({
        type: 'operationNode',
        opNumber: node.data.opNumber as number,
        opDescription: node.data.opDescription as string,
        assemblyName: node.data.assemblyName as string,
        groupId: node.data.groupId as number,
        stationCount: node.data.stationCount as number,
        stationId: node.data.stationId as number | undefined,
        stationIdCode: node.data.stationIdCode as string | undefined,
      });
    } else if (node.type === 'labelNode') {
      onNodeSelect({ type: 'labelNode', text: node.data.text as string });
    } else if (node.type === 'noteNode') {
      onNodeSelect({
        type: 'noteNode',
        text: node.data.text as string,
        color: node.data.color as string,
      });
    }
  }, [isViewMode, onNodeSelect]);

  const commitEdit = useCallback(() => {
    if (!editingNodeId) return;
    setNodes(prev => prev.map(n => {
      if (n.id !== editingNodeId) return n;
      if (n.type === 'noteNode') return { ...n, data: { ...n.data, text: draftText, color: draftColor } };
      return { ...n, data: { ...n.data, text: draftText } };
    }));
    setEditingNodeId(null);
  }, [editingNodeId, draftText, draftColor]);

  const handleManualSave = useCallback(() => {
    if (!selectedProject) return;
    clearTimeout(saveTimerRef.current);
    onSave(nodes as unknown as WorkflowNode[], edges as unknown as WorkflowEdge[]);
    onToast('Workflow saved.', 'success');
  }, [selectedProject, nodes, edges, onSave, onToast]);

  const addNoteAtCenter = useCallback((color: NoteColorKey) => {
    if (!selectedProject) return;
    const vp = getViewport();
    const cx = (window.innerWidth / 2 - vp.x) / vp.zoom;
    const cy = (window.innerHeight / 2 - vp.y) / vp.zoom;
    const newNode: Node = {
      id: `noteNode-${Date.now()}`,
      type: 'noteNode',
      position: { x: cx - 88, y: cy - 40 },
      data: { text: 'Note', color },
    };
    setNodes(prev => [...prev, newNode]);
  }, [selectedProject, getViewport]);

  // Resolve editing node type for the edit panel
  const editingNodeType = editingNodeId ? nodes.find(n => n.id === editingNodeId)?.type : null;
  const editingNoteColor = editingNodeType === 'noteNode' ? getNoteColor(draftColor) : null;

  if (!selectedProject) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center bg-slate-50 dark:bg-slate-950">
        <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-3xl flex items-center justify-center">
          <GitBranch className="w-8 h-8 text-slate-300 dark:text-slate-600" />
        </div>
        <div>
          <p className="text-sm font-black text-slate-400 dark:text-slate-500 tracking-tight">No workflow selected</p>
          <p className="text-[11px] text-slate-400 dark:text-slate-600 font-semibold mt-1">
            Select or create a project from the sidebar
          </p>
        </div>
      </div>
    );
  }

  return (
    <WorkflowCanvasContext.Provider value={canvasCtxValue}>
    <div
      className="flex-1 relative"
      onDragOver={isViewMode ? undefined : onDragOver}
      onDrop={isViewMode ? undefined : onDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={isViewMode ? undefined : onConnect}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeClick={handleNodeClick}
        nodeTypes={NODE_TYPES}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
        deleteKeyCode={isViewMode ? null : 'Delete'}
        nodesDraggable={!isViewMode}
        nodesConnectable={!isViewMode}
        edgesReconnectable={!isViewMode}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        style={{ width: '100%', height: '100%' }}
      >
        {isViewMode ? (
          <Background
            variant={BackgroundVariant.Dots}
            gap={18}
            size={1.2}
            color="#94A3B8"
            style={{ opacity: 0.14 }}
          />
        ) : (
          <Background
            variant={BackgroundVariant.Lines}
            gap={24}
            color="#94A3B8"
            style={{ opacity: 0.18 }}
          />
        )}
        <Controls showInteractive={false} />
        <MiniMap
          nodeColor={(n) => {
            if (n.type === 'labelNode') return '#FBBF24';
            if (n.type === 'noteNode') return getNoteColor((n.data?.color as string) || 'yellow').accent;
            return '#0284C7';
          }}
          maskColor="rgba(100,116,139,0.06)"
          style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}
        />

        {/* Note + Save buttons (edit mode only) */}
        {!isViewMode && (
          <Panel position="top-right">
            <div className="flex items-center gap-2">
              {/* Note button with color picker */}
              <div className="relative">
                <button
                  onClick={() => setNotePickerOpen(v => !v)}
                  className={`flex items-center gap-1.5 bg-white dark:bg-slate-800 border text-[10px] font-bold px-3 py-1.5 rounded-xl transition-all shadow-sm cursor-pointer ${
                    notePickerOpen
                      ? 'border-amber-400 text-amber-600 dark:border-amber-500 dark:text-amber-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400 hover:text-amber-600 dark:hover:border-amber-500 dark:hover:text-amber-400'
                  }`}
                >
                  <StickyNote className="w-3 h-3" />
                  Note
                </button>

                {/* Color picker popover */}
                <AnimatePresence>
                  {notePickerOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.95 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                      className="absolute top-full right-0 mt-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg px-2.5 py-2 flex items-center gap-1.5 z-50"
                    >
                      {NOTE_COLORS.map(c => (
                        <button
                          key={c.key}
                          onClick={() => { addNoteAtCenter(c.key as NoteColorKey); setNotePickerOpen(false); }}
                          style={{ backgroundColor: c.bg, borderColor: c.border, borderStyle: 'solid', borderWidth: 1 }}
                          className="w-5 h-5 rounded-full hover:scale-125 transition-all cursor-pointer shadow-sm"
                          title={c.key}
                        />
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Save button */}
              <button
                onClick={handleManualSave}
                disabled={saving}
                className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-sky-400 hover:text-sky-600 dark:hover:border-sky-500 dark:hover:text-sky-400 text-slate-600 dark:text-slate-300 px-3 py-1.5 rounded-xl text-[10px] font-bold transition-all shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </Panel>
        )}

        {/* View mode click hint */}
        {isViewMode && (
          <Panel position="bottom-center">
            <div className="bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-full px-4 py-1.5 shadow-sm">
              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                Click an operation to inspect details
              </p>
            </div>
          </Panel>
        )}

        {/* Inline node editor (edit mode) */}
        {!isViewMode && editingNodeId && (
          <Panel position="top-left">
            <div
              style={editingNoteColor ? { borderColor: editingNoteColor.accent } : undefined}
              className={`bg-white dark:bg-slate-800 rounded-2xl shadow-lg p-3 w-64 animate-scale-in border ${
                editingNoteColor ? '' : 'border-amber-300 dark:border-amber-700'
              }`}
            >
              <p
                style={editingNoteColor ? { color: editingNoteColor.accent } : undefined}
                className={`text-[9px] font-black uppercase tracking-widest mb-2 ${editingNoteColor ? '' : 'text-amber-600'}`}
              >
                {editingNoteColor ? 'Edit Note' : 'Edit Label'}
              </p>

              {/* Color swatches (notes only) */}
              {editingNoteColor && (
                <div className="flex items-center gap-1.5 mb-2.5">
                  {NOTE_COLORS.map(c => (
                    <button
                      key={c.key}
                      onClick={() => setDraftColor(c.key as NoteColorKey)}
                      style={{
                        backgroundColor: c.bg,
                        borderColor: draftColor === c.key ? c.accent : c.border,
                        borderWidth: draftColor === c.key ? 2 : 1,
                      }}
                      className={`w-4 h-4 rounded-full transition-all cursor-pointer ${
                        draftColor === c.key ? 'scale-125 shadow-sm' : 'hover:scale-110'
                      }`}
                      title={c.key}
                    />
                  ))}
                </div>
              )}

              <textarea
                ref={textareaRef}
                value={draftText}
                onChange={e => setDraftText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && e.metaKey)) commitEdit(); }}
                style={editingNoteColor ? {
                  backgroundColor: editingNoteColor.bg,
                  borderColor: editingNoteColor.border,
                  color: editingNoteColor.text,
                } : undefined}
                className={`w-full rounded-xl px-3 py-2 text-xs font-semibold resize-none focus:outline-none transition-all border ${
                  editingNoteColor
                    ? ''
                    : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 focus:border-amber-400'
                }`}
                rows={3}
              />
              <div className="flex items-center justify-between mt-2">
                <p className="text-[9px] text-slate-400">Esc or ⌘Enter to confirm</p>
                <button
                  onClick={commitEdit}
                  style={editingNoteColor ? { color: editingNoteColor.accent } : undefined}
                  className={`text-[9px] font-bold transition-colors cursor-pointer ${
                    editingNoteColor ? '' : 'text-amber-600 hover:text-amber-700'
                  }`}
                >
                  Done
                </button>
              </div>
            </div>
          </Panel>
        )}
      </ReactFlow>

      <AnimatePresence>
        {assemblyPickerNodeId && (
          <AssemblyPickerModal
            projects={projects}
            currentProjectId={selectedProject?.id ?? null}
            onSelect={(project) => {
              setNodes(prev => prev.map(n =>
                n.id === assemblyPickerNodeId
                  ? { ...n, data: { ...n.data, assemblyWorkflowId: project.id, assemblyWorkflowName: project.name } }
                  : n
              ));
              setAssemblyPickerNodeId(null);
            }}
            onClose={() => setAssemblyPickerNodeId(null)}
          />
        )}
      </AnimatePresence>
    </div>
    </WorkflowCanvasContext.Provider>
  );
}

// ─── Create Project Modal ─────────────────────────────────────────────────────

interface CreateProjectModalProps {
  cells: LineCell[];
  onClose: () => void;
  onCreate: (name: string, cellId: number, cellName: string) => Promise<void>;
}

function CreateProjectModal({ cells, onClose, onCreate }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [cellId, setCellId] = useState<number | ''>('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || cellId === '') return;
    const cell = cells.find(c => c.ID === Number(cellId));
    if (!cell) return;
    setSubmitting(true);
    try { await onCreate(name.trim(), cell.ID, cell.NAME); } finally { setSubmitting(false); }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/30">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-sky-100 dark:bg-sky-950/50 rounded-xl flex items-center justify-center">
              <GitBranch className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h3 className="text-xs font-black text-slate-800 dark:text-white tracking-tight uppercase">New Workflow</h3>
              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Create workflow project</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Workflow Name</label>
            <input
              type="text" required value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. CD6 Assembly Flow"
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Cell / Line</label>
            <select
              required value={cellId} onChange={e => setCellId(Number(e.target.value))}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="">Select a cell...</option>
              {cells.map(c => <option key={c.ID} value={c.ID}>{c.NAME}</option>)}
            </select>
          </div>
          <div className="pt-2 flex items-center justify-end gap-3">
            <button type="button" onClick={onClose} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-400 text-slate-600 dark:text-slate-300 px-4 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 cursor-pointer">Cancel</button>
            <button type="submit" disabled={submitting || !name.trim() || cellId === ''} className="bg-sky-600 hover:bg-sky-700 text-white px-5 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer">
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Create Workflow
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ─── Sidebar (edit mode only) ─────────────────────────────────────────────────

interface SidebarProps {
  projects: WorkflowProject[];
  selectedProject: WorkflowProject | null;
  groups: LineGroup[];
  operations: LineOperation[];
  usedStationIds: Set<number>;
  mappedGroupIds: Set<number>;
  loading: boolean;
  onSelectProject: (p: WorkflowProject) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
  onAddLabel: () => void;
  onAddNote: (color: string) => void;
}

function Sidebar({
  projects, selectedProject, groups, operations, usedStationIds, mappedGroupIds,
  loading, onSelectProject, onDeleteProject, onNewProject, onAddLabel, onAddNote,
}: SidebarProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedNoteColor, setSelectedNoteColor] = useState<NoteColorKey>('yellow');

  const activeNoteColor = getNoteColor(selectedNoteColor);

  const cellGroupIds = selectedProject
    ? new Set(groups.filter(g => g.id_CELL === selectedProject.cell_id).map(g => g.id))
    : new Set<number>();

  const availableOperations = selectedProject
    ? operations
        .filter(op => cellGroupIds.has(op.id_GROUP) && op.Deleted === 0 && !usedStationIds.has(op.ID))
        .slice()
        .sort((a, b) => a.StationOP - b.StationOP || a.StationName.localeCompare(b.StationName))
    : [];

  const usedOperations = selectedProject
    ? operations
        .filter(op => cellGroupIds.has(op.id_GROUP) && op.Deleted === 0 && usedStationIds.has(op.ID))
        .slice()
        .sort((a, b) => a.StationOP - b.StationOP)
    : [];

  return (
    <aside className="w-72 shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Projects */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Workflow Projects</p>
          <button onClick={onNewProject} className="flex items-center gap-1 text-[10px] font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 transition-colors cursor-pointer">
            <Plus className="w-3 h-3" /> New
          </button>
        </div>
        {loading ? (
          <div className="flex items-center gap-2 py-4"><Loader2 className="w-4 h-4 animate-spin text-slate-400" /><span className="text-xs text-slate-400 font-semibold">Loading…</span></div>
        ) : projects.length === 0 ? (
          <div className="py-4 text-center">
            <FolderOpen className="w-7 h-7 text-slate-200 dark:text-slate-700 mx-auto mb-1.5" />
            <p className="text-[10px] text-slate-400 font-semibold">No projects yet</p>
            <button onClick={onNewProject} className="mt-2 text-[10px] font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 transition-colors cursor-pointer">+ Create first workflow</button>
          </div>
        ) : (
          <div className="space-y-1 max-h-52 overflow-y-auto custom-scrollbar pr-1">
            {projects.map(p => (
              <div
                key={p.id}
                className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition-all ${
                  selectedProject?.id === p.id
                    ? 'bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
                onClick={() => onSelectProject(p)}
              >
                <GitBranch className={`w-3.5 h-3.5 shrink-0 ${selectedProject?.id === p.id ? 'text-sky-500' : 'text-slate-400'}`} />
                <div className="flex-1 min-w-0">
                  <p className={`text-[11px] font-bold truncate ${selectedProject?.id === p.id ? 'text-sky-700 dark:text-sky-300' : 'text-slate-700 dark:text-slate-200'}`}>{p.name}</p>
                  <p className="text-[9px] text-slate-400 font-mono truncate">{p.cell_name}</p>
                </div>
                {selectedProject?.id === p.id && !confirmDeleteId && <ChevronRight className="w-3 h-3 text-sky-500 shrink-0" />}
                {confirmDeleteId === p.id ? (
                  <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                    <button onClick={() => { onDeleteProject(p.id); setConfirmDeleteId(null); }} className="text-[9px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer">Delete</button>
                    <button onClick={() => setConfirmDeleteId(null)} className="text-[9px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer">Cancel</button>
                  </div>
                ) : (
                  <button onClick={e => { e.stopPropagation(); setConfirmDeleteId(p.id); }} className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-rose-500 text-slate-400 transition-all shrink-0 cursor-pointer">
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Node palette */}
      <AnimatePresence>
        {selectedProject && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex-1 flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800">
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-0.5">Active Cell</p>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedProject.cell_name}</p>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-3">
              {/* Available operations */}
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-1 mb-2">
                Available Operations
                {availableOperations.length > 0 && <span className="ml-1.5 text-sky-500">({availableOperations.length})</span>}
              </p>

              {availableOperations.length === 0 && usedOperations.length > 0 ? (
                <div className="py-3 text-center px-2">
                  <CheckCircle className="w-5 h-5 text-emerald-400 mx-auto mb-1.5" />
                  <p className="text-[9px] font-bold text-slate-400">All stations are on the canvas</p>
                </div>
              ) : availableOperations.length === 0 ? (
                <p className="text-[10px] text-slate-400 font-semibold px-1 py-2">No stations for this cell.</p>
              ) : (
                <div className="space-y-1.5 mb-3">
                  {availableOperations.map(op => {
                    const group = groups.find(g => g.id === op.id_GROUP);
                    return (
                      <div
                        key={op.ID}
                        draggable
                        onDragStart={(e: DragEvent<HTMLDivElement>) => {
                          e.dataTransfer.setData('application/workflow-node', JSON.stringify({
                            type: 'operationNode',
                            data: {
                              opNumber: op.StationOP,
                              opDescription: group?.Description ?? '',
                              stationName: op.StationName,
                              assemblyName: group?.AssemblyName ?? '',
                              groupId: op.id_GROUP,
                              stationCount: 1,
                              stationId: op.ID,
                              stationIdCode: op.StationID,
                            },
                          }));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className="group flex items-center gap-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 cursor-grab active:cursor-grabbing hover:border-sky-400 hover:shadow-sm dark:hover:border-sky-600 transition-all select-none"
                      >
                        <GripVertical className="w-3 h-3 text-slate-300 dark:text-slate-600 shrink-0" />
                        <div className="w-6 h-6 rounded-lg bg-sky-600 flex items-center justify-center shrink-0">
                          <Zap className="w-3 h-3 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] font-black text-slate-700 dark:text-slate-200 leading-tight truncate">
                            OP{op.StationOP}: {op.StationName}
                          </p>
                          <p className="text-[9px] font-mono text-slate-400 truncate">{op.StationID}</p>
                        </div>
                        {mappedGroupIds.has(op.id_GROUP) && (
                          <div className="shrink-0" title="Already mapped">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Already on canvas */}
              {usedOperations.length > 0 && (
                <div className="mt-2">
                  <p className="text-[9px] font-black uppercase tracking-widest text-slate-300 dark:text-slate-600 px-1 mb-1.5">On Canvas</p>
                  <div className="space-y-1">
                    {usedOperations.map(op => (
                      <div key={op.ID} className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50/60 dark:bg-slate-800/30 opacity-50 select-none">
                        <CheckCircle className="w-3 h-3 text-emerald-400 shrink-0" />
                        <p className="text-[9px] font-bold text-slate-500 dark:text-slate-400 truncate flex-1">OP{op.StationOP}: {op.StationName}</p>
                        {mappedGroupIds.has(op.id_GROUP) && (
                          <MapPin className="w-3 h-3 text-emerald-500 shrink-0" title="Mapped" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Annotations — always visible, outside scroll */}
            <div className="px-3 py-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-1">Annotations</p>

              <div className="flex gap-2">
                {/* Text Label draggable */}
                <div
                  draggable
                  onDragStart={(e: DragEvent<HTMLDivElement>) => {
                    e.dataTransfer.setData('application/workflow-node', JSON.stringify({ type: 'labelNode', data: { text: 'Label' } }));
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={onAddLabel}
                  className="flex-1 flex items-center gap-1.5 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 rounded-xl px-2.5 py-2 cursor-grab active:cursor-grabbing hover:border-amber-400 hover:shadow-sm transition-all select-none"
                >
                  <Type className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400">Label</p>
                </div>

                {/* Note draggable */}
                <div
                  draggable
                  onDragStart={(e: DragEvent<HTMLDivElement>) => {
                    e.dataTransfer.setData('application/workflow-node', JSON.stringify({
                      type: 'noteNode',
                      data: { text: 'Note', color: selectedNoteColor },
                    }));
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => onAddNote(selectedNoteColor)}
                  style={{ backgroundColor: activeNoteColor.bg, borderColor: activeNoteColor.border }}
                  className="flex-1 flex items-center gap-1.5 border rounded-xl px-2.5 py-2 cursor-grab active:cursor-grabbing hover:shadow-sm transition-all select-none"
                >
                  <StickyNote style={{ color: activeNoteColor.accent }} className="w-3.5 h-3.5 shrink-0" />
                  <p style={{ color: activeNoteColor.text }} className="text-[10px] font-bold">Note</p>
                </div>
              </div>

              {/* Note color picker */}
              <div className="flex items-center gap-1.5 px-1">
                <p className="text-[9px] font-bold text-slate-400">Note color:</p>
                <div className="flex items-center gap-1">
                  {NOTE_COLORS.map(c => (
                    <button
                      key={c.key}
                      onClick={() => setSelectedNoteColor(c.key as NoteColorKey)}
                      style={{
                        backgroundColor: c.bg,
                        borderColor: selectedNoteColor === c.key ? c.accent : c.border,
                        borderWidth: selectedNoteColor === c.key ? 2 : 1,
                      }}
                      title={c.key}
                      className={`w-4 h-4 rounded-full transition-all cursor-pointer ${
                        selectedNoteColor === c.key ? 'scale-125 shadow-sm' : 'hover:scale-110'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Tips */}
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              {[
                'Drag node handles to draw connections',
                'Double-click a label or note to edit',
                'Press Delete to remove selected nodes',
              ].map(tip => (
                <div key={tip} className="flex items-start gap-1.5">
                  <ArrowRight className="w-3 h-3 text-sky-500 mt-0.5 shrink-0" />
                  <p className="text-[9px] text-slate-400 leading-snug">{tip}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

// ─── WorkflowViewInner ────────────────────────────────────────────────────────

function WorkflowViewInner({ cells, groups, operations, assemblies, onToast }: WorkflowViewProps) {
  const vm = useWorkflowViewModel({ showToast: onToast });
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [pendingLabelDrop, setPendingLabelDrop] = useState(false);
  const [pendingNoteColor, setPendingNoteColor] = useState<string | null>(null);
  const [usedStationIds, setUsedStationIds] = useState<Set<number>>(new Set());
  const [selectedNodeInfo, setSelectedNodeInfo] = useState<SelectedNodeInfo | null>(null);
  const [mappedGroupIds, setMappedGroupIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    ApiService.getMappedGroupIds()
      .then(ids => setMappedGroupIds(new Set(ids)))
      .catch(() => {});
  }, []);

  // When switching to edit mode, clear detail panel
  const handleSetViewMode = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    if (mode === 'edit') setSelectedNodeInfo(null);
  }, []);

  const handleNavigateToWorkflow = useCallback((workflowId: string) => {
    const project = vm.projects.find(p => p.id === workflowId);
    if (project) vm.selectProject(project);
  }, [vm.projects, vm.selectProject]);

  // When project changes, reset mode to edit and clear selection
  useEffect(() => {
    setViewMode('edit');
    setSelectedNodeInfo(null);
    setUsedStationIds(new Set());
  }, [vm.selectedProject?.id]);

  const isViewMode = viewMode === 'view';

  return (
    <div className="flex-1 flex overflow-hidden h-full bg-slate-100 dark:bg-slate-950">
      {/* Sidebar — only in edit mode */}
      <AnimatePresence>
        {!isViewMode && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 288, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="overflow-hidden shrink-0"
          >
            <Sidebar
              projects={vm.projects}
              selectedProject={vm.selectedProject}
              groups={groups}
              operations={operations}
              usedStationIds={usedStationIds}
              mappedGroupIds={mappedGroupIds}
              loading={vm.loading}
              onSelectProject={vm.selectProject}
              onDeleteProject={vm.deleteProject}
              onNewProject={() => vm.setShowCreateModal(true)}
              onAddLabel={() => setPendingLabelDrop(true)}
              onAddNote={(color) => setPendingNoteColor(color)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Canvas column */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Header bar */}
        <div className="h-10 shrink-0 flex items-center px-4 gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          {vm.selectedProject ? (
            <>
              <GitBranch className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{vm.selectedProject.name}</span>
              <span className="text-[9px] text-slate-400 font-mono px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-full shrink-0">
                {vm.selectedProject.cell_name}
              </span>

              {/* Mode toggle */}
              <div className="ml-auto flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5 border border-slate-200 dark:border-slate-700 shrink-0">
                <button
                  onClick={() => handleSetViewMode('edit')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    !isViewMode
                      ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
                <button
                  onClick={() => handleSetViewMode('view')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    isViewMode
                      ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  <Eye className="w-3 h-3" /> View
                </button>
              </div>

              {/* Auto-save status */}
              <div className="flex items-center gap-1 shrink-0">
                {vm.saving ? (
                  <span className="flex items-center gap-1 text-[9px] font-bold text-slate-400">
                    <Loader2 className="w-3 h-3 animate-spin" /> Saving…
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-500">
                    <CheckCircle className="w-3 h-3" /> Saved
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-400 font-semibold">Select a workflow project to begin editing</span>
            </>
          )}
        </div>

        {/* Canvas + detail panel overlay */}
        <div className="flex-1 relative overflow-hidden flex">
          <Canvas
            selectedProject={vm.selectedProject}
            saving={vm.saving}
            isViewMode={isViewMode}
            pendingLabelDrop={pendingLabelDrop}
            onPendingLabelDone={() => setPendingLabelDrop(false)}
            pendingNoteColor={pendingNoteColor}
            onPendingNoteDone={() => setPendingNoteColor(null)}
            onSave={vm.saveProject}
            onToast={onToast}
            onUsedStationIdsChange={setUsedStationIds}
            onNodeSelect={setSelectedNodeInfo}
            projects={vm.projects}
            assemblies={assemblies}
            mappedGroupIds={mappedGroupIds}
            onNavigateToWorkflow={handleNavigateToWorkflow}
          />

          {/* Detail panel (view mode, node selected) */}
          <AnimatePresence>
            {isViewMode && selectedNodeInfo && (
              <ViewDetailPanel
                info={selectedNodeInfo}
                groups={groups}
                operations={operations}
                assemblies={assemblies}
                onClose={() => setSelectedNodeInfo(null)}
              />
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Create project modal */}
      <AnimatePresence>
        {vm.showCreateModal && (
          <CreateProjectModal
            cells={cells}
            onClose={() => vm.setShowCreateModal(false)}
            onCreate={vm.createProject}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Public export ────────────────────────────────────────────────────────────

export default function WorkflowView({ cells, groups, operations, assemblies, onToast }: WorkflowViewProps) {
  return (
    <ReactFlowProvider>
      <WorkflowViewInner cells={cells} groups={groups} operations={operations} assemblies={assemblies} onToast={onToast} />
    </ReactFlowProvider>
  );
}

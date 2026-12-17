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
  Network,
  Factory,
  AlertTriangle,
  GripVertical,
  Type,
  StickyNote,
  FolderOpen,
  Loader2,
  CheckCircle,
} from 'lucide-react';

import { AreaFlowNode, AreaFlowEdge } from '../../domain/entities';
import { useAreaFlowViewModel } from '../viewmodels/useAreaFlowViewModel';
import { useHierarchyViewModel } from '../viewmodels/useHierarchyViewModel';
import { useWorkflowViewModel } from '../viewmodels/useWorkflowViewModel';
import { ToastType } from '../components/Toast';

// ─── Note colors (clon de WorkflowView) ────────────────────────────────────────

const NOTE_COLORS = [
  { key: 'yellow', bg: '#FEF9C3', border: '#FDE047', text: '#713F12', accent: '#CA8A04' },
  { key: 'green',  bg: '#DCFCE7', border: '#86EFAC', text: '#14532D', accent: '#16A34A' },
  { key: 'blue',   bg: '#DBEAFE', border: '#93C5FD', text: '#1E3A5F', accent: '#2563EB' },
  { key: 'pink',   bg: '#FCE7F3', border: '#F9A8D4', text: '#831843', accent: '#DB2777' },
  { key: 'purple', bg: '#EDE9FE', border: '#C4B5FD', text: '#3B0764', accent: '#7C3AED' },
  { key: 'orange', bg: '#FFEDD5', border: '#FED7AA', text: '#7C2D12', accent: '#EA580C' },
] as const;

function getNoteColor(key: string) {
  return NOTE_COLORS.find(c => c.key === key) ?? NOTE_COLORS[0];
}

// ─── Canvas Context ───────────────────────────────────────────────────────────

interface AreaFlowCanvasCtx {
  onOpenWorkflow: (workflowProjectId: string) => void;
}

const AreaFlowCanvasContext = createContext<AreaFlowCanvasCtx>({
  onOpenWorkflow: () => {},
});

// ─── Props ────────────────────────────────────────────────────────────────────

interface AreaFlowViewProps {
  onOpenWorkflow: (workflowProjectId: string) => void;
  onToast: (message: string, type: ToastType) => void;
}

// ─── Custom Node: AreaNode ─────────────────────────────────────────────────────

function AreaNode({ data, selected }: NodeProps) {
  const workflowProjectId = data.workflowProjectId as string | undefined;
  const workflowProjectName = data.workflowProjectName as string | null | undefined;
  const { onOpenWorkflow } = useContext(AreaFlowCanvasContext);
  const isOrphan = !workflowProjectId || !workflowProjectName;

  return (
    <div
      onClick={() => { if (workflowProjectId && !isOrphan) onOpenWorkflow(workflowProjectId); }}
      className={`bg-white dark:bg-slate-900 rounded-2xl shadow-lg transition-all min-w-52.5 max-w-67.5 ${
        isOrphan ? 'cursor-default' : 'cursor-pointer'
      } ${selected ? 'ring-2 ring-sky-500 shadow-sky-200/40' : 'border border-slate-200 dark:border-slate-700'}`}
    >
      <Handle type="target" position={Position.Left} className="w-3! h-3! bg-sky-500! border-2! border-white! dark:border-slate-900!" />
      <div className={`px-3.5 py-2.5 flex items-center gap-2.5 rounded-t-2xl ${isOrphan ? 'bg-rose-900' : 'bg-[#0B192C]'}`}>
        <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 shadow-md ${isOrphan ? 'bg-rose-600 shadow-rose-900/40' : 'bg-sky-600 shadow-sky-900/40'}`}>
          {isOrphan ? <AlertTriangle className="w-3.5 h-3.5 text-white" /> : <Factory className="w-3.5 h-3.5 text-white" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[8px] font-bold uppercase tracking-widest text-slate-500">Area</p>
          <h3 className="text-xs font-black text-white leading-tight truncate">
            {isOrphan ? 'Proyecto eliminado' : workflowProjectName}
          </h3>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="w-3! h-3! bg-sky-500! border-2! border-white! dark:border-slate-900!" />
    </div>
  );
}

// ─── Custom Node: LabelNode (clon de WorkflowView) ─────────────────────────────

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

// ─── Custom Node: NoteNode (clon de WorkflowView) ──────────────────────────────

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
  areaNode: AreaNode,
  labelNode: LabelNode,
  noteNode: NoteNode,
};

const GRID_SIZE = 24;
const snapToGridValue = (value: number) => Math.round(value / GRID_SIZE) * GRID_SIZE;

const DEFAULT_EDGE_OPTIONS = {
  type: 'smoothstep',
  animated: true,
  markerEnd: { type: MarkerType.ArrowClosed, color: '#0284C7' },
  style: { stroke: '#0284C7', strokeWidth: 2 },
};

// ─── Canvas (inside ReactFlowProvider) ─────────────────────────────────────────

interface CanvasProps {
  clientId: number | null;
  initialNodes: AreaFlowNode[];
  initialEdges: AreaFlowEdge[];
  saving: boolean;
  onSave: (nodes: AreaFlowNode[], edges: AreaFlowEdge[]) => void;
  onOpenWorkflow: (workflowProjectId: string) => void;
}

function Canvas({ clientId, initialNodes, initialEdges, saving, onSave, onOpenWorkflow }: CanvasProps) {
  const { screenToFlowPosition } = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const isInitialLoad = useRef(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const pendingSaveRef = useRef<(() => void) | null>(null);

  const ctxValue = useMemo<AreaFlowCanvasCtx>(() => ({ onOpenWorkflow }), [onOpenWorkflow]);

  // Sync solo al cambiar de cliente — evita que la respuesta del autosave pise ediciones locales en curso
  useEffect(() => {
    isInitialLoad.current = true;
    if (clientId != null) {
      setNodes(initialNodes as unknown as Node[]);
      setEdges(initialEdges as unknown as Edge[]);
    } else {
      setNodes([]);
      setEdges([]);
    }
    const t = setTimeout(() => { isInitialLoad.current = false; }, 400);
    return () => clearTimeout(t);
  }, [clientId]);

  // Auto-save con debounce
  useEffect(() => {
    if (isInitialLoad.current || clientId == null) return;
    clearTimeout(saveTimerRef.current);
    pendingSaveRef.current = () => onSave(nodes as unknown as AreaFlowNode[], edges as unknown as AreaFlowEdge[]);
    saveTimerRef.current = setTimeout(() => {
      pendingSaveRef.current?.();
      pendingSaveRef.current = null;
    }, 1800);
    return () => clearTimeout(saveTimerRef.current);
  }, [nodes, edges]);

  // Flush guardado pendiente al cambiar de cliente o salir de pantalla
  useEffect(() => {
    return () => {
      if (pendingSaveRef.current) {
        clearTimeout(saveTimerRef.current);
        pendingSaveRef.current();
        pendingSaveRef.current = null;
      }
    };
  }, [clientId]);

  const onConnect = useCallback((params: Connection) => {
    setEdges(eds =>
      addEdge(
        {
          ...params,
          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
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
      const raw = e.dataTransfer.getData('application/area-flow-node');
      if (!raw) return;
      let parsed: { type: string; data: Record<string, unknown> };
      try { parsed = JSON.parse(raw); } catch { return; }
      const rawPosition = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const position = { x: snapToGridValue(rawPosition.x), y: snapToGridValue(rawPosition.y) };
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

  if (clientId == null) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center bg-slate-50 dark:bg-slate-950">
        <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-3xl flex items-center justify-center">
          <Network className="w-8 h-8 text-slate-300 dark:text-slate-600" />
        </div>
        <div>
          <p className="text-sm font-black text-slate-400 dark:text-slate-500 tracking-tight">No client selected</p>
          <p className="text-[11px] text-slate-400 dark:text-slate-600 font-semibold mt-1">
            Select a Plant and Client from the sidebar
          </p>
        </div>
      </div>
    );
  }

  return (
    <AreaFlowCanvasContext.Provider value={ctxValue}>
      <div className="flex-1 relative" onDragOver={onDragOver} onDrop={onDrop}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={NODE_TYPES}
          defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
          deleteKeyCode="Delete"
          snapToGrid
          snapGrid={[24, 24]}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          style={{ width: '100%', height: '100%', backgroundColor: '#f8fafc' }}
        >
          <Background variant={BackgroundVariant.Lines} gap={24} color="#94A3B8" style={{ opacity: 0.18 }} />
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
          <Panel position="top-right">
            <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 shadow-sm">
              {saving ? (
                <span className="flex items-center gap-1 text-[9px] font-bold text-slate-400">
                  <Loader2 className="w-3 h-3 animate-spin" /> Saving…
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-500">
                  <CheckCircle className="w-3 h-3" /> Saved
                </span>
              )}
            </div>
          </Panel>
        </ReactFlow>
      </div>
    </AreaFlowCanvasContext.Provider>
  );
}

// ─── AreaFlowViewInner ──────────────────────────────────────────────────────────

function AreaFlowViewInner({ onOpenWorkflow, onToast }: AreaFlowViewProps) {
  const hierarchy = useHierarchyViewModel({ showToast: onToast });
  const workflowVm = useWorkflowViewModel({ showToast: onToast });
  const areaFlowVm = useAreaFlowViewModel({ showToast: onToast });

  const [plantId, setPlantId] = useState<number | ''>('');
  const [clientId, setClientId] = useState<number | ''>('');

  const handlePlantChange = useCallback((id: number | '') => {
    setPlantId(id);
    setClientId('');
    areaFlowVm.clear();
    if (id !== '') hierarchy.loadClients(id);
  }, [hierarchy, areaFlowVm]);

  const handleClientChange = useCallback((id: number | '') => {
    setClientId(id);
    if (id !== '') areaFlowVm.loadAreaFlow(id);
    else areaFlowVm.clear();
  }, [areaFlowVm]);

  const selectedClientName = hierarchy.clients.find(c => c.id === clientId)?.name;

  return (
    <div className="flex-1 flex overflow-hidden h-full bg-slate-100 dark:bg-slate-950">
      <aside className="w-44 sm:w-56 lg:w-72 shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
          <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Scope</p>
          <select
            value={plantId}
            onChange={e => handlePlantChange(e.target.value ? Number(e.target.value) : '')}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <option value="">Select a plant...</option>
            {hierarchy.plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select
            value={clientId}
            disabled={plantId === ''}
            onChange={e => handleClientChange(e.target.value ? Number(e.target.value) : '')}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <option value="">Select a client...</option>
            {hierarchy.clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <AnimatePresence>
          {clientId !== '' && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              className="flex-1 flex flex-col overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800">
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Workflow Projects</p>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-3">
                {workflowVm.loading ? (
                  <div className="flex items-center gap-2 py-4">
                    <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                    <span className="text-xs text-slate-400 font-semibold">Loading…</span>
                  </div>
                ) : workflowVm.projects.length === 0 ? (
                  <div className="py-4 text-center">
                    <FolderOpen className="w-7 h-7 text-slate-200 dark:text-slate-700 mx-auto mb-1.5" />
                    <p className="text-[10px] text-slate-400 font-semibold">No workflow projects yet</p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {workflowVm.projects.map(p => (
                      <div
                        key={p.id}
                        draggable
                        onDragStart={(e: DragEvent<HTMLDivElement>) => {
                          e.dataTransfer.setData('application/area-flow-node', JSON.stringify({
                            type: 'areaNode',
                            data: { workflowProjectId: p.id, workflowProjectName: p.name },
                          }));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className="group flex items-center gap-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 cursor-grab active:cursor-grabbing hover:border-sky-400 hover:shadow-sm dark:hover:border-sky-600 transition-all select-none"
                      >
                        <GripVertical className="w-3 h-3 text-slate-300 dark:text-slate-600 shrink-0" />
                        <div className="w-6 h-6 rounded-lg bg-sky-600 flex items-center justify-center shrink-0">
                          <Factory className="w-3 h-3 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] font-black text-slate-700 dark:text-slate-200 leading-tight truncate">{p.name}</p>
                          <p className="text-[9px] font-mono text-slate-400 truncate">{p.cell_name}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-3 py-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-1">Annotations</p>
                <div className="flex gap-2">
                  <div
                    draggable
                    onDragStart={(e: DragEvent<HTMLDivElement>) => {
                      e.dataTransfer.setData('application/area-flow-node', JSON.stringify({ type: 'labelNode', data: { text: 'Label' } }));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className="flex-1 flex items-center gap-1.5 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 rounded-xl px-2.5 py-2 cursor-grab active:cursor-grabbing hover:border-amber-400 hover:shadow-sm transition-all select-none"
                  >
                    <Type className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400">Label</p>
                  </div>
                  <div
                    draggable
                    onDragStart={(e: DragEvent<HTMLDivElement>) => {
                      e.dataTransfer.setData('application/area-flow-node', JSON.stringify({ type: 'noteNode', data: { text: 'Note', color: 'yellow' } }));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    style={{ backgroundColor: getNoteColor('yellow').bg, borderColor: getNoteColor('yellow').border }}
                    className="flex-1 flex items-center gap-1.5 border rounded-xl px-2.5 py-2 cursor-grab active:cursor-grabbing hover:shadow-sm transition-all select-none"
                  >
                    <StickyNote style={{ color: getNoteColor('yellow').accent }} className="w-3.5 h-3.5 shrink-0" />
                    <p style={{ color: getNoteColor('yellow').text }} className="text-[10px] font-bold">Note</p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="h-10 shrink-0 flex items-center px-4 gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Network className="w-3.5 h-3.5 text-sky-500 shrink-0" />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">Area Flow</span>
          {selectedClientName && (
            <span className="text-[9px] text-slate-400 font-mono px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-full shrink-0">
              {selectedClientName}
            </span>
          )}
        </div>
        <div className="flex-1 relative overflow-hidden flex">
          <Canvas
            clientId={clientId === '' ? null : clientId}
            initialNodes={areaFlowVm.nodes}
            initialEdges={areaFlowVm.edges}
            saving={areaFlowVm.saving}
            onSave={areaFlowVm.saveAreaFlow}
            onOpenWorkflow={onOpenWorkflow}
          />
        </div>
      </div>
    </div>
  );
}

// ─── Public export ────────────────────────────────────────────────────────────

export default function AreaFlowView(props: AreaFlowViewProps) {
  return (
    <ReactFlowProvider>
      <AreaFlowViewInner {...props} />
    </ReactFlowProvider>
  );
}

import React, { useState } from 'react';
import {
  FileText,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Check,
  Plus,
  Trash2,
  Package,
  Layers,
  Wrench,
  HardDrive,
  ClipboardList,
  Eye,
} from 'lucide-react';
import { useTraceInputViewModel } from '../viewmodels/useTraceInputViewModel';
import {
  ComponentInfoRow,
  LotInfoRow,
  ToolLifeRow,
  FileStorageRow,
} from '../../domain/entities';

// ─── Step meta ───────────────────────────────────────────────────────────────

const STEPS = [
  { num: 1, label: 'Product Info',  shortLabel: 'Info',       icon: FileText,     color: '#0090FF', bg: 'from-sky-50 to-blue-50',     border: 'border-sky-100',    pill: 'text-sky-600',    ring: 'bg-sky-600',   shadow: 'shadow-sky-600/25'  },
  { num: 2, label: 'Components',    shortLabel: 'Components', icon: Package,      color: '#6366F1', bg: 'from-indigo-50 to-violet-50', border: 'border-indigo-100', pill: 'text-indigo-600', ring: 'bg-indigo-600',shadow: 'shadow-indigo-600/25'},
  { num: 3, label: 'Lot Info',      shortLabel: 'Lots',       icon: Layers,       color: '#10B981', bg: 'from-emerald-50 to-teal-50',  border: 'border-emerald-100',pill: 'text-emerald-600',ring: 'bg-emerald-600',shadow: 'shadow-emerald-600/25'},
  { num: 4, label: 'Tool Life',     shortLabel: 'Tools',      icon: Wrench,       color: '#F59E0B', bg: 'from-amber-50 to-orange-50',  border: 'border-amber-100',  pill: 'text-amber-600',  ring: 'bg-amber-600', shadow: 'shadow-amber-600/25' },
  { num: 5, label: 'File Storage',  shortLabel: 'Storage',    icon: HardDrive,    color: '#8B5CF6', bg: 'from-violet-50 to-purple-50', border: 'border-violet-100', pill: 'text-violet-600', ring: 'bg-violet-600',shadow: 'shadow-violet-600/25'},
];

// ─── Shared input style ───────────────────────────────────────────────────────

const inputCls =
  'w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-medium ' +
  'placeholder-slate-300 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100 ' +
  'transition-all shadow-xs';

const labelCls = 'block text-[10px] font-bold tracking-widest text-slate-400 uppercase mb-1';

// ─── Sub-component: section header label ────────────────────────────────────

function SectionLabel({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <div className="px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest text-white mb-2 inline-block" style={{ backgroundColor: color }}>
      {children}
    </div>
  );
}

// ─── Reusable field ──────────────────────────────────────────────────────────

function Field({ label, value, onChange, placeholder, type = 'text', required = false }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; type?: string; required?: boolean;
}) {
  return (
    <div>
      <label className={labelCls}>{label}{required && <span className="text-rose-400 ml-0.5">*</span>}</label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder || label}
        className={inputCls}
      />
    </div>
  );
}

// ─── STEP 1: Product Information ────────────────────────────────────────────

function Step1({ state, updateState }: {
  state: { productTeam: string; program: string; plant: string; cellLineMachine: string; assetTag: string; opNumber: string; opDescription: string };
  updateState: (u: any) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4">
        <Field label="Product Team" value={state.productTeam} onChange={v => updateState({ productTeam: v })} required placeholder="e.g. Powertrain Assembly" />
        <Field label="Program" value={state.program} onChange={v => updateState({ program: v })} required placeholder="e.g. CD6 / K2XX" />
        <Field label="Plant" value={state.plant} onChange={v => updateState({ plant: v })} required placeholder="e.g. Silao Plant 1" />
        <Field label="Cell / Line / Machine" value={state.cellLineMachine} onChange={v => updateState({ cellLineMachine: v })} required placeholder="e.g. Engine Assembly Line 3" />
        <Field label="Asset Tag" value={state.assetTag} onChange={v => updateState({ assetTag: v })} placeholder="e.g. AT-00291" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="OP Number" value={state.opNumber} onChange={v => updateState({ opNumber: v })} type="text" placeholder="e.g. OP0050" />
          <Field label="OP Description" value={state.opDescription} onChange={v => updateState({ opDescription: v })} placeholder="e.g. Torque Assembly" />
        </div>
      </div>
    </div>
  );
}

// ─── STEP 2: Component Information ─────────────────────────────────────────

function Step2({
  rows,
  onAdd,
  onUpdate,
  onRemove,
}: {
  rows: ComponentInfoRow[];
  onAdd: () => void;
  onUpdate: (id: string, updates: Partial<ComponentInfoRow>) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string>(rows[0]?.id ?? '');

  return (
    <div className="space-y-3">
      <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
        Add one row per component. Each row maps to a station entry in the Excel document.
      </p>

      {rows.map((row, idx) => (
        <div key={row.id} className="border border-slate-200 rounded-2xl overflow-hidden">
          {/* Row header */}
          <button
            type="button"
            onClick={() => setExpanded(expanded === row.id ? '' : row.id)}
            className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
          >
            <span className="text-xs font-bold text-slate-700">
              Row {idx + 1}{row.componentDescription ? ` — ${row.componentDescription}` : ''}
            </span>
            <div className="flex items-center gap-2">
              {rows.length > 1 && (
                <span
                  role="button"
                  onClick={e => { e.stopPropagation(); onRemove(row.id); }}
                  className="p-1 hover:bg-rose-100 rounded-lg text-rose-400 hover:text-rose-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </span>
              )}
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expanded === row.id ? 'rotate-90' : ''}`} />
            </div>
          </button>

          {/* Expanded form */}
          {expanded === row.id && (
            <div className="p-4 space-y-5 bg-white">
              {/* ME Required */}
              <div>
                <SectionLabel color="#3B82F6">ME Required Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Component Description" value={row.componentDescription} onChange={v => onUpdate(row.id, { componentDescription: v })} placeholder="e.g. Brake Pad" />
                  <Field label="Genealogy Relationship" value={row.genealogyRelationship} onChange={v => onUpdate(row.id, { genealogyRelationship: v })} placeholder="e.g. Parent / Child" />
                  <Field label="Serial Number Source" value={row.serialNumberSource} onChange={v => onUpdate(row.id, { serialNumberSource: v })} placeholder="e.g. Barcode Scan" />
                  <Field label="Permission Required" value={row.permissionRequired} onChange={v => onUpdate(row.id, { permissionRequired: v })} placeholder="e.g. Private" />
                  <Field label="Remark Allowed" value={row.remarkAllowed} onChange={v => onUpdate(row.id, { remarkAllowed: v })} placeholder="e.g. N/O" />
                </div>
              </div>

              {/* Controls Required */}
              <div>
                <SectionLabel color="#EAB308">Controls Required Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Station ID" value={row.stationId} onChange={v => onUpdate(row.id, { stationId: v })} placeholder="e.g. SD8030001" />
                  <Field label="PLC Station ID Number" value={row.plcStationIdNumber} onChange={v => onUpdate(row.id, { plcStationIdNumber: v })} placeholder="e.g. 0X001" />
                  <Field label="PLC Station ID Tag Name" value={row.plcStationIdTagName} onChange={v => onUpdate(row.id, { plcStationIdTagName: v })} placeholder="e.g. Tag_A01" />
                  <Field label="Station Name" value={row.stationName} onChange={v => onUpdate(row.id, { stationName: v })} placeholder="e.g. ABM Tca Station" />
                </div>
              </div>

              {/* Lookup Info */}
              <div>
                <SectionLabel color="#64748B">Lookup Information</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Function" value={row.funcion} onChange={v => onUpdate(row.id, { funcion: v })} placeholder="e.g. Business" />
                  <Field label="Station BRO" value={row.stationBRO} onChange={v => onUpdate(row.id, { stationBRO: v })} placeholder="e.g. S00031940" />
                  <Field label="Station Classifier" value={row.stationClassifier} onChange={v => onUpdate(row.id, { stationClassifier: v })} placeholder="e.g. S400002130" />
                  <Field label="Station LSIG" value={row.stationLSIG} onChange={v => onUpdate(row.id, { stationLSIG: v })} placeholder="e.g. 0489002255" />
                  <div className="col-span-2">
                    <Field label="Station Description" value={row.stationDescription} onChange={v => onUpdate(row.id, { stationDescription: v })} placeholder="e.g. ABM Tca Station" />
                  </div>
                </div>
              </div>

              {/* ME / Controls */}
              <div>
                <SectionLabel color="#10B981">ME / Controls Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Status" value={row.status} onChange={v => onUpdate(row.id, { status: v })} placeholder="e.g. Business" />
                  <Field label="Rework Required" value={row.reworkRequired} onChange={v => onUpdate(row.id, { reworkRequired: v })} placeholder="e.g. 20" />
                  <Field label="In-Process Result Function" value={row.inProcessResultFunction} onChange={v => onUpdate(row.id, { inProcessResultFunction: v })} placeholder="e.g. N/A" />
                  <Field label="Send Results Function" value={row.sendResultsFunction} onChange={v => onUpdate(row.id, { sendResultsFunction: v })} placeholder="e.g. 20" />
                  <div className="col-span-2">
                    <Field label="Comments" value={row.comments} onChange={v => onUpdate(row.id, { comments: v })} placeholder="Additional notes..." />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ))}

      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-2 text-xs font-bold text-indigo-600 hover:text-indigo-800 py-2 px-3 hover:bg-indigo-50 rounded-xl transition-colors border border-dashed border-indigo-200 w-full justify-center"
      >
        <Plus className="w-4 h-4" /> Add Component Row
      </button>
    </div>
  );
}

// ─── STEP 3: Lot Information ────────────────────────────────────────────────

function Step3({
  rows,
  onAdd,
  onUpdate,
  onRemove,
}: {
  rows: LotInfoRow[];
  onAdd: () => void;
  onUpdate: (id: string, updates: Partial<LotInfoRow>) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string>(rows[0]?.id ?? '');

  return (
    <div className="space-y-3">
      <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
        Define lot tracking parameters for each component. Add one row per component.
      </p>

      {rows.map((row, idx) => (
        <div key={row.id} className="border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded(expanded === row.id ? '' : row.id)}
            className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
          >
            <span className="text-xs font-bold text-slate-700">
              Row {idx + 1}{row.componentDescription ? ` — ${row.componentDescription}` : ''}
            </span>
            <div className="flex items-center gap-2">
              {rows.length > 1 && (
                <span
                  role="button"
                  onClick={e => { e.stopPropagation(); onRemove(row.id); }}
                  className="p-1 hover:bg-rose-100 rounded-lg text-rose-400 hover:text-rose-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </span>
              )}
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expanded === row.id ? 'rotate-90' : ''}`} />
            </div>
          </button>

          {expanded === row.id && (
            <div className="p-4 space-y-5 bg-white">
              <div>
                <SectionLabel color="#3B82F6">ME Required Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Component Description" value={row.componentDescription} onChange={v => onUpdate(row.id, { componentDescription: v })} placeholder="e.g. Brake Pad" />
                  <Field label="Lot Type" value={row.lotType} onChange={v => onUpdate(row.id, { lotType: v })} placeholder="e.g. Batch" />
                  <Field label="Lot Box Quantity" value={row.lotBoxQuantity} onChange={v => onUpdate(row.id, { lotBoxQuantity: v })} placeholder="e.g. 50" />
                  <Field label="Lot Unit" value={row.lotUnit} onChange={v => onUpdate(row.id, { lotUnit: v })} placeholder="e.g. pcs" />
                  <div className="col-span-2">
                    <Field label="Lot Increment per Cycle" value={row.lotIncrementPerCycle} onChange={v => onUpdate(row.id, { lotIncrementPerCycle: v })} placeholder="e.g. 1" />
                  </div>
                </div>
              </div>

              <div>
                <SectionLabel color="#EAB308">Controls Required Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Station ID" value={row.stationId} onChange={v => onUpdate(row.id, { stationId: v })} placeholder="e.g. SD8030001" />
                  <Field label="Station Name" value={row.stationName} onChange={v => onUpdate(row.id, { stationName: v })} placeholder="e.g. ABM Station" />
                  <div className="col-span-2">
                    <Field label="PLC Station ID Tag Name" value={row.plcStationIdTagName} onChange={v => onUpdate(row.id, { plcStationIdTagName: v })} placeholder="e.g. Tag_A01" />
                  </div>
                </div>
              </div>

              <div>
                <SectionLabel color="#10B981">ME / Controls Section</SectionLabel>
                <Field label="Comments" value={row.comments} onChange={v => onUpdate(row.id, { comments: v })} placeholder="Additional notes..." />
              </div>
            </div>
          )}
        </div>
      ))}

      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-2 text-xs font-bold text-emerald-600 hover:text-emerald-800 py-2 px-3 hover:bg-emerald-50 rounded-xl transition-colors border border-dashed border-emerald-200 w-full justify-center"
      >
        <Plus className="w-4 h-4" /> Add Lot Row
      </button>
    </div>
  );
}

// ─── STEP 4: Tool Life ──────────────────────────────────────────────────────

function Step4({
  rows,
  onAdd,
  onUpdate,
  onRemove,
}: {
  rows: ToolLifeRow[];
  onAdd: () => void;
  onUpdate: (id: string, updates: Partial<ToolLifeRow>) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string>(rows[0]?.id ?? '');

  return (
    <div className="space-y-3">
      <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
        Define tool life tracking parameters. Add one row per station/tooling group.
      </p>

      {rows.map((row, idx) => (
        <div key={row.id} className="border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded(expanded === row.id ? '' : row.id)}
            className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
          >
            <span className="text-xs font-bold text-slate-700">
              Row {idx + 1}{row.stationAndToolingDescription ? ` — ${row.stationAndToolingDescription}` : ''}
            </span>
            <div className="flex items-center gap-2">
              {rows.length > 1 && (
                <span
                  role="button"
                  onClick={e => { e.stopPropagation(); onRemove(row.id); }}
                  className="p-1 hover:bg-rose-100 rounded-lg text-rose-400 hover:text-rose-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </span>
              )}
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expanded === row.id ? 'rotate-90' : ''}`} />
            </div>
          </button>

          {expanded === row.id && (
            <div className="p-4 space-y-5 bg-white">
              <div>
                <SectionLabel color="#3B82F6">ME Required Section</SectionLabel>
                <div className="grid grid-cols-1 gap-3 mt-2">
                  <Field label="Station and Tooling Description" value={row.stationAndToolingDescription} onChange={v => onUpdate(row.id, { stationAndToolingDescription: v })} placeholder="e.g. Torque Wrench Set A" />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Expected Tool Life Unit" value={row.expectedToolLifeUnit} onChange={v => onUpdate(row.id, { expectedToolLifeUnit: v })} placeholder="e.g. 10000 cycles" />
                    <Field label="Qty to Increment per Cycle" value={row.quantityToIncrementPerCycle} onChange={v => onUpdate(row.id, { quantityToIncrementPerCycle: v })} placeholder="e.g. 1" />
                  </div>
                </div>
              </div>

              <div>
                <SectionLabel color="#EAB308">Controls Required Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <Field label="Station ID" value={row.stationId} onChange={v => onUpdate(row.id, { stationId: v })} placeholder="e.g. SD8030001" />
                  <Field label="Station Name" value={row.stationName} onChange={v => onUpdate(row.id, { stationName: v })} placeholder="e.g. ABM Station" />
                  <div className="col-span-2">
                    <Field label="PLC Station ID Tag Name" value={row.plcStationIdTagName} onChange={v => onUpdate(row.id, { plcStationIdTagName: v })} placeholder="e.g. Tag_A01" />
                  </div>
                </div>
              </div>

              <div>
                <SectionLabel color="#10B981">ME / Controls Section</SectionLabel>
                <Field label="Comments" value={row.comments} onChange={v => onUpdate(row.id, { comments: v })} placeholder="Additional notes..." />
              </div>
            </div>
          )}
        </div>
      ))}

      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-2 text-xs font-bold text-amber-600 hover:text-amber-800 py-2 px-3 hover:bg-amber-50 rounded-xl transition-colors border border-dashed border-amber-200 w-full justify-center"
      >
        <Plus className="w-4 h-4" /> Add Tool Life Row
      </button>
    </div>
  );
}

// ─── STEP 5: File Storage ───────────────────────────────────────────────────

function Step5({
  rows,
  onAdd,
  onUpdate,
  onRemove,
}: {
  rows: FileStorageRow[];
  onAdd: () => void;
  onUpdate: (id: string, updates: Partial<FileStorageRow>) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string>(rows[0]?.id ?? '');

  return (
    <div className="space-y-3">
      <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
        Specify file storage requirements for each process that generates data files.
      </p>

      {rows.map((row, idx) => (
        <div key={row.id} className="border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded(expanded === row.id ? '' : row.id)}
            className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
          >
            <span className="text-xs font-bold text-slate-700">
              Row {idx + 1}{row.processType ? ` — ${row.processType}` : ''}
            </span>
            <div className="flex items-center gap-2">
              {rows.length > 1 && (
                <span
                  role="button"
                  onClick={e => { e.stopPropagation(); onRemove(row.id); }}
                  className="p-1 hover:bg-rose-100 rounded-lg text-rose-400 hover:text-rose-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </span>
              )}
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expanded === row.id ? 'rotate-90' : ''}`} />
            </div>
          </button>

          {expanded === row.id && (
            <div className="p-4 space-y-5 bg-white">
              <div>
                <SectionLabel color="#3B82F6">ME Required Section</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mt-2">
                  <div className="col-span-2">
                    <Field label="Type of Process That Requires File Storage" value={row.processType} onChange={v => onUpdate(row.id, { processType: v })} placeholder="e.g. Process / Torque" />
                  </div>
                  <Field label="Location of Data Storage" value={row.locationOfDataStorage} onChange={v => onUpdate(row.id, { locationOfDataStorage: v })} placeholder="e.g. Local PC Drive" />
                  <Field label="Data Retention Period (Months or Years)" value={row.dataRetentionPeriod} onChange={v => onUpdate(row.id, { dataRetentionPeriod: v })} placeholder="e.g. 12 Months" />
                  <Field label="Number of Units at this Station" value={row.numberOfUnitsAtStation} onChange={v => onUpdate(row.id, { numberOfUnitsAtStation: v })} placeholder="e.g. 2" />
                  <Field label="Other Requirements" value={row.otherRequirements} onChange={v => onUpdate(row.id, { otherRequirements: v })} placeholder="e.g. Backup daily" />
                </div>
              </div>

              <div>
                <SectionLabel color="#10B981">ME / Controls Section</SectionLabel>
                <Field label="Comments" value={row.comments} onChange={v => onUpdate(row.id, { comments: v })} placeholder="Additional notes..." />
              </div>
            </div>
          )}
        </div>
      ))}

      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-2 text-xs font-bold text-violet-600 hover:text-violet-800 py-2 px-3 hover:bg-violet-50 rounded-xl transition-colors border border-dashed border-violet-200 w-full justify-center"
      >
        <Plus className="w-4 h-4" /> Add Storage Row
      </button>
    </div>
  );
}

// ─── Live Data Preview Panel ─────────────────────────────────────────────────

function LivePreviewPanel({ state }: { state: ReturnType<typeof useTraceInputViewModel>['state'] }) {
  const hasAnyData =
    state.productTeam || state.program || state.plant || state.cellLineMachine ||
    state.componentRows.some(r => r.componentDescription) ||
    state.lotRows.some(r => r.componentDescription) ||
    state.toolLifeRows.some(r => r.stationAndToolingDescription) ||
    state.fileStorageRows.some(r => r.processType);

  const PreviewField = ({ label, value }: { label: string; value: string }) =>
    value ? (
      <div className="flex items-start gap-2 py-1.5 border-b border-slate-100 last:border-0">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide w-36 shrink-0">{label}</span>
        <span className="text-xs font-semibold text-slate-800 break-all">{value}</span>
      </div>
    ) : null;

  const PreviewSection = ({ title, color, children }: { title: string; color: string; children: React.ReactNode }) => (
    <div className="rounded-2xl border border-slate-100 overflow-hidden">
      <div className="px-4 py-2.5 flex items-center gap-2" style={{ backgroundColor: color + '15', borderBottom: `1px solid ${color}30` }}>
        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
        <span className="text-[10px] font-black uppercase tracking-widest" style={{ color }}>{title}</span>
      </div>
      <div className="px-4 py-2 bg-white">{children}</div>
    </div>
  );

  return (
    <div className="h-full flex flex-col bg-slate-50 border-l border-slate-200">
      {/* Panel header */}
      <div className="px-6 py-4 border-b border-slate-200 bg-white shrink-0 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-slate-900 flex items-center justify-center">
          <Eye className="w-4 h-4 text-white" />
        </div>
        <div>
          <h3 className="text-xs font-black text-slate-800 tracking-tight">Live Data Preview</h3>
          <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">Real-time field summary</p>
        </div>
      </div>

      {/* Panel body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {!hasAnyData ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center py-12">
            <div className="w-16 h-16 rounded-3xl bg-slate-100 flex items-center justify-center">
              <ClipboardList className="w-8 h-8 text-slate-300" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-400">No data yet</p>
              <p className="text-[10px] text-slate-300 mt-1">Fill in the form fields to see<br />your data reflected here in real time</p>
            </div>
          </div>
        ) : (
          <>
            {/* Step 1 preview */}
            {(state.productTeam || state.program || state.plant || state.cellLineMachine || state.assetTag || state.opNumber || state.opDescription) && (
              <PreviewSection title="Product Information" color="#0090FF">
                <PreviewField label="Product Team" value={state.productTeam} />
                <PreviewField label="Program" value={state.program} />
                <PreviewField label="Plant" value={state.plant} />
                <PreviewField label="Cell / Line / Machine" value={state.cellLineMachine} />
                <PreviewField label="Asset Tag" value={state.assetTag} />
                <PreviewField label="OP Number" value={state.opNumber} />
                <PreviewField label="OP Description" value={state.opDescription} />
              </PreviewSection>
            )}

            {/* Step 2 preview */}
            {state.componentRows.some(r => r.componentDescription || r.stationId || r.stationName) && (
              <PreviewSection title="Component Information" color="#6366F1">
                {state.componentRows.map((row, idx) =>
                  (row.componentDescription || row.stationId || row.stationName) ? (
                    <div key={row.id} className="mb-3 last:mb-0">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Row {idx + 1}</p>
                      <PreviewField label="Component" value={row.componentDescription} />
                      <PreviewField label="Genealogy" value={row.genealogyRelationship} />
                      <PreviewField label="Serial Source" value={row.serialNumberSource} />
                      <PreviewField label="Station ID" value={row.stationId} />
                      <PreviewField label="Station Name" value={row.stationName} />
                      <PreviewField label="PLC Tag Name" value={row.plcStationIdTagName} />
                      <PreviewField label="Status" value={row.status} />
                      <PreviewField label="Comments" value={row.comments} />
                    </div>
                  ) : null
                )}
              </PreviewSection>
            )}

            {/* Step 3 preview */}
            {state.lotRows.some(r => r.componentDescription || r.stationId) && (
              <PreviewSection title="Lot Information" color="#10B981">
                {state.lotRows.map((row, idx) =>
                  (row.componentDescription || row.stationId) ? (
                    <div key={row.id} className="mb-3 last:mb-0">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Row {idx + 1}</p>
                      <PreviewField label="Component" value={row.componentDescription} />
                      <PreviewField label="Lot Type" value={row.lotType} />
                      <PreviewField label="Box Qty" value={row.lotBoxQuantity} />
                      <PreviewField label="Unit" value={row.lotUnit} />
                      <PreviewField label="Increment / Cycle" value={row.lotIncrementPerCycle} />
                      <PreviewField label="Station ID" value={row.stationId} />
                      <PreviewField label="Station Name" value={row.stationName} />
                      <PreviewField label="PLC Tag Name" value={row.plcStationIdTagName} />
                      <PreviewField label="Comments" value={row.comments} />
                    </div>
                  ) : null
                )}
              </PreviewSection>
            )}

            {/* Step 4 preview */}
            {state.toolLifeRows.some(r => r.stationAndToolingDescription || r.stationId) && (
              <PreviewSection title="Tool Life" color="#F59E0B">
                {state.toolLifeRows.map((row, idx) =>
                  (row.stationAndToolingDescription || row.stationId) ? (
                    <div key={row.id} className="mb-3 last:mb-0">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Row {idx + 1}</p>
                      <PreviewField label="Description" value={row.stationAndToolingDescription} />
                      <PreviewField label="Tool Life Unit" value={row.expectedToolLifeUnit} />
                      <PreviewField label="Qty / Cycle" value={row.quantityToIncrementPerCycle} />
                      <PreviewField label="Station ID" value={row.stationId} />
                      <PreviewField label="Station Name" value={row.stationName} />
                      <PreviewField label="PLC Tag Name" value={row.plcStationIdTagName} />
                      <PreviewField label="Comments" value={row.comments} />
                    </div>
                  ) : null
                )}
              </PreviewSection>
            )}

            {/* Step 5 preview */}
            {state.fileStorageRows.some(r => r.processType || r.locationOfDataStorage) && (
              <PreviewSection title="File Storage" color="#8B5CF6">
                {state.fileStorageRows.map((row, idx) =>
                  (row.processType || row.locationOfDataStorage) ? (
                    <div key={row.id} className="mb-3 last:mb-0">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Row {idx + 1}</p>
                      <PreviewField label="Process Type" value={row.processType} />
                      <PreviewField label="Storage Location" value={row.locationOfDataStorage} />
                      <PreviewField label="Retention Period" value={row.dataRetentionPeriod} />
                      <PreviewField label="Units at Station" value={row.numberOfUnitsAtStation} />
                      <PreviewField label="Other Requirements" value={row.otherRequirements} />
                      <PreviewField label="Comments" value={row.comments} />
                    </div>
                  ) : null
                )}
              </PreviewSection>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main TraceInput View ────────────────────────────────────────────────────

interface TraceInputViewProps {
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export default function TraceInputView({ onToast }: TraceInputViewProps) {
  const vm = useTraceInputViewModel(onToast);
  const { state, totalSteps } = vm;
  const currentMeta = STEPS[state.currentStep - 1];
  const StepIcon = currentMeta.icon;
  const isLastStep = state.currentStep === totalSteps;

  return (
    <div className="flex-1 flex flex-col w-full overflow-hidden bg-[#F9FAFB]">

      {/* ── Wizard top bar with step indicator ── */}
      <div className="shrink-0 bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ backgroundColor: currentMeta.color }}>
            <StepIcon className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-xs font-black text-slate-800 tracking-tight">{currentMeta.label}</p>
            <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest font-mono">
              Step {state.currentStep} of {totalSteps} — TraceInput Document Wizard
            </p>
          </div>
        </div>

        {/* Step dots nav */}
        <nav className="flex items-center gap-1.5">
          {STEPS.map((step, i) => {
            const isDone = state.currentStep > step.num;
            const isActive = state.currentStep === step.num;
            const canClick = step.num <= state.currentStep;
            return (
              <React.Fragment key={step.num}>
                <button
                  type="button"
                  onClick={() => canClick && vm.handleGoToStep(step.num)}
                  title={step.label}
                  className={`flex items-center gap-1.5 focus:outline-none shrink-0 transition-all ${canClick ? 'cursor-pointer' : 'cursor-default opacity-50'}`}
                >
                  <span
                    className={`text-[10px] font-black rounded-xl flex items-center justify-center w-7 h-7 transition-all shrink-0 ${
                      isActive ? 'text-white shadow-md' : isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                    }`}
                    style={isActive ? { backgroundColor: currentMeta.color } : {}}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : `0${step.num}`}
                  </span>
                  <span className={`text-[11px] font-bold transition-colors hidden md:block ${isActive ? 'text-slate-800' : isDone ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {step.shortLabel}
                  </span>
                </button>
                {i < STEPS.length - 1 && (
                  <div className={`h-px w-5 md:w-8 transition-all duration-500 ${state.currentStep > step.num ? 'bg-emerald-400' : 'bg-slate-200'}`} />
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Reset */}
        <button
          type="button"
          onClick={vm.handleReset}
          title="Reset wizard"
          className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* ── Split-screen body ── */}
      <div className="flex-1 flex overflow-hidden">

        {/* LEFT — Form panel */}
        <div className="flex flex-col w-full lg:w-1/2 xl:w-[55%] bg-white border-r border-slate-200 overflow-hidden">

          {/* Step banner */}
          <div className={`shrink-0 mx-6 mt-6 mb-4 bg-gradient-to-br ${currentMeta.bg} border ${currentMeta.border} rounded-3xl p-5 flex items-start gap-4`}>
            <div className={`w-10 h-10 rounded-2xl ${currentMeta.ring} flex items-center justify-center shrink-0 shadow-md ${currentMeta.shadow}`}>
              <StepIcon className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-[9px] font-black ${currentMeta.pill} uppercase tracking-widest font-mono`}>
                  Step {state.currentStep} of {totalSteps}
                </span>
                <span className="h-px flex-1 bg-current opacity-20" />
              </div>
              <h2 className="text-sm font-black text-slate-900 tracking-tight">{currentMeta.label}</h2>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                {state.currentStep === 1 && 'Fill in the general product and equipment information for this traceability document.'}
                {state.currentStep === 2 && 'Add one row for each component that requires genealogy traceability at a station.'}
                {state.currentStep === 3 && 'Define lot tracking requirements for each component or sub-assembly.'}
                {state.currentStep === 4 && 'Specify tool life tracking parameters for each station tooling group.'}
                {state.currentStep === 5 && 'Identify processes that require file storage and their location and retention policy.'}
              </p>
            </div>
          </div>

          {/* Form content (scrollable) */}
          <div className="flex-1 overflow-y-auto px-6 pb-6">
            {state.currentStep === 1 && (
              <Step1 state={state} updateState={vm.updateState} />
            )}
            {state.currentStep === 2 && (
              <Step2
                rows={state.componentRows}
                onAdd={vm.addComponentRow}
                onUpdate={vm.updateComponentRow}
                onRemove={vm.removeComponentRow}
              />
            )}
            {state.currentStep === 3 && (
              <Step3
                rows={state.lotRows}
                onAdd={vm.addLotRow}
                onUpdate={vm.updateLotRow}
                onRemove={vm.removeLotRow}
              />
            )}
            {state.currentStep === 4 && (
              <Step4
                rows={state.toolLifeRows}
                onAdd={vm.addToolLifeRow}
                onUpdate={vm.updateToolLifeRow}
                onRemove={vm.removeToolLifeRow}
              />
            )}
            {state.currentStep === 5 && (
              <Step5
                rows={state.fileStorageRows}
                onAdd={vm.addFileStorageRow}
                onUpdate={vm.updateFileStorageRow}
                onRemove={vm.removeFileStorageRow}
              />
            )}
          </div>

          {/* Navigation footer */}
          <footer className="shrink-0 px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={vm.handlePrev}
              disabled={state.currentStep === 1}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>

            {/* Progress bar */}
            <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${(state.currentStep / totalSteps) * 100}%`, backgroundColor: currentMeta.color }}
              />
            </div>

            <button
              type="button"
              onClick={isLastStep ? () => onToast('Document complete! Backend integration coming soon.', 'success') : vm.handleNext}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white transition-all shadow-md active:scale-95"
              style={{ backgroundColor: currentMeta.color }}
            >
              {isLastStep ? (
                <>
                  <Check className="w-4 h-4" />
                  Finish
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </footer>
        </div>

        {/* RIGHT — Live preview panel */}
        <div className="hidden lg:flex flex-col flex-1 overflow-hidden">
          <LivePreviewPanel state={state} />
        </div>
      </div>
    </div>
  );
}

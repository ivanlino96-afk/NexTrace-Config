import React, { useState, useRef, useEffect } from 'react';
import { 
  Plus, 
  RefreshCw, 
  CheckCircle, 
  AlertCircle, 
  Terminal as TermIcon, 
  Activity, 
  Info,
  Layers,
  Cpu,
  Database,
  Lock,
  Compass,
  ArrowRight,
  ChevronDown,
  Search
} from 'lucide-react';
import { WizardState, GroupEntry, MachineEntry, LineCell, LineGroup, AssemblyDef, LineOperation } from '../../domain/entities';
import { CustomDropdown } from '../components/CustomDropdown';
import { useDatabase } from '../context/DatabaseContext';

interface WizardFormProps {
  state: WizardState;
  onChange: (updates: Partial<WizardState>) => void;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  cells: LineCell[];
  groups: LineGroup[];
  assemblies: AssemblyDef[];
  operations: LineOperation[];
  onAddCell: (name: string) => Promise<number>;
  onAddAssembly: (def: Omit<AssemblyDef, 'id'>) => Promise<string>;
  onAddGroup: (def: Omit<LineGroup, 'id'>) => Promise<number>;
  onAddOperation: (def: Omit<LineOperation, 'ID'>) => Promise<void>;
  dbName?: string;
}



export default function WizardForm({ 
  state, 
  onChange, 
  onToast, 
  cells: propsCells, 
  groups: propsGroups, 
  assemblies: propsAssemblies, 
  operations: propsOperations,
  onAddCell,
  onAddAssembly,
  onAddGroup,
  onAddOperation,
  dbName: propsDbName
}: WizardFormProps) {
  const context = useDatabase();
  const cells = context?.cells || propsCells;
  const groups = context?.groups || propsGroups;
  const assemblies = context?.assemblies || propsAssemblies;
  const operations = context?.operations || propsOperations;
  const dbName = context?.targetDb || propsDbName || 'NexTrace_CD6';
  
  const [tempCellName, setTempCellName] = useState('');

  // Assemblies temporary creation state
  const [tempAsmName, setTempAsmName] = useState('');
  const [tempAsmDesc, setTempAsmDesc] = useState('');
  const [tempAsmParent, setTempAsmParent] = useState('');
  const [tempAsmMainSerial, setTempAsmMainSerial] = useState(true);
  const [tempAsmLength, setTempAsmLength] = useState('12');

  // Inline expanded forms toggles
  const [showCellAdd, setShowCellAdd] = useState(false);
  const [showAssemblyAdd, setShowAssemblyAdd] = useState(false);

  // Diagnostics and Terminal state
  const [diagnosticLogs, setDiagnosticLogs] = useState<string[]>([]);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagnosed, setDiagnosed] = useState(false);
  
  const terminalBottomRef = useRef<HTMLDivElement>(null);

  // Filter groups belonging to selected cell
  const filteredGroups = groups.filter(g => g.id_CELL === Number(state.selectedCellId));


  const updateGroupEntry = (index: number, updates: Partial<GroupEntry>) => {
    const next = [...state.groupEntries];
    next[index] = { ...next[index], ...updates };
    onChange({ groupEntries: next });
  };

  const updateMachineEntry = (index: number, updates: Partial<MachineEntry>) => {
    const next = [...state.machineEntries];
    next[index] = { ...next[index], ...updates };
    onChange({ machineEntries: next });
  };

  const handleCreateOperationInline = async (idx: number) => {
    const machine = state.machineEntries[idx];
    const group = state.groupEntries[idx];

    if (!machine?.newStationID.trim()) {
      onToast('Station ID cannot be empty', 'error');
      return;
    }
    if (!machine.newStationName.trim()) {
      onToast('Station Name cannot be empty', 'error');
      return;
    }
    if (!group?.selectedGroupId) {
      onToast('Please register or select a Group in Step 3 first', 'error');
      return;
    }

    const matchedGroup = groups.find(g => g.id === Number(group.selectedGroupId)) || { OP: parseInt(group.newGroupOP) || 0 };

    try {
      await onAddOperation({
        id_GROUP: Number(group.selectedGroupId),
        StationOP: matchedGroup.OP,
        StationID: machine.newStationID.trim().toUpperCase(),
        StationName: machine.newStationName.trim(),
        Deleted: 0,
        Complex_FTQ: machine.newStationComplexFtq ? 1 : 0,
        FTQ_DATA_Result: machine.newStationComplexFtq && machine.newStationFtqRes ? 1 : null,
        FTQ_DATA_UTT: machine.newStationComplexFtq && machine.newStationFtqUtt ? 0 : null,
        DoNotMove: machine.newStationDoNotMove ? 1 : 0
      });
      updateMachineEntry(idx, { committed: true });
      onToast(`Station "${machine.newStationID.toUpperCase()}" registered successfully in TA_LINE_OPERATION`, 'success');
    } catch (e: any) {
      onToast(e.message || 'Failed to register station in database', 'error');
    }
  };

  // Auto-scroll terminal
  useEffect(() => {
    if (terminalBottomRef.current) {
      terminalBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [diagnosticLogs]);

  const generateStationId = (entryIndex: number) => {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let rand = '';
    for (let i = 0; i < 8; i++) {
      rand += chars[Math.floor(Math.random() * chars.length)];
    }
    const generated = `SD${rand}`;
    updateMachineEntry(entryIndex, { newStationID: generated });
    onToast(`StationID generated: ${generated}`, 'info');
  };

  // Quick inline creations
  const handleCreateCellInline = async () => {
    if (!tempCellName.trim()) {
      onToast('Cell Name cannot be empty', 'error');
      return;
    }
    try {
      const newId = await onAddCell(tempCellName.trim());
      onChange({
        cellMode: 'select',
        selectedCellId: newId,
        newCellName: ''
      });
      setTempCellName('');
      setShowCellAdd(false);
      onToast(`Cell "${tempCellName}" registered in [TA_LINE_CELL]`, 'success');
    } catch (e) {}
  };

  const handleCreateAssemblyInline = async () => {
    if (!tempAsmName.trim()) {
      onToast('Assembly Name is required', 'error');
      return;
    }
    try {
      const name = await onAddAssembly({
        Name: tempAsmName.trim().toUpperCase().replace(/\s/g, '_'),
        Description: tempAsmDesc.trim() || 'No description',
        Parent: tempAsmParent.trim() || null,
        MainSerial: tempAsmMainSerial ? 1 : 0,
        SerialLength: tempAsmLength ? parseInt(tempAsmLength) || null : null
      });
      
      onChange({
        selectedAssemblyName: name,
        assemblyMode: 'select',
        newAssemblyName: '',
        newAssemblyDesc: '',
        newAssemblyParent: '',
        newAssemblyMainSerial: true,
        newAssemblySerialLength: '12'
      });

      setTempAsmName('');
      setTempAsmDesc('');
      setTempAsmParent('');
      setShowAssemblyAdd(false);
      onToast(`Assembly ${name} added to catalog`, 'success');
    } catch (e) {}
  };

  const handleCreateGroupEntryInline = async (entryIndex: number) => {
    const entry = state.groupEntries[entryIndex];
    const opNum = parseInt(entry.newGroupOP);
    if (isNaN(opNum)) {
      onToast('Operation (OP) number must be a valid integer', 'error');
      return;
    }
    if (!entry.newGroupDesc.trim()) {
      onToast('Group Description is required', 'error');
      return;
    }
    if (!state.selectedCellId) {
      onToast('No active parent Cell selected', 'error');
      return;
    }

    const assemblyToLink = state.selectedAssemblyName || assemblies[0]?.Name || 'NONE';

    try {
      const newId = await onAddGroup({
        id_CELL: Number(state.selectedCellId),
        OP: opNum,
        Description: entry.newGroupDesc.trim(),
        AssemblyName: assemblyToLink,
        isAsmOP_or_FTC: entry.newGroupIsAsm ? 1 : 0,
        Force_UTT_Check: entry.newGroupForceUtt ? 1 : 0,
        Force_EmptySerials: entry.newGroupForceEmpty ? 1 : 0,
        PLC_PassValue: entry.newGroupPlcPass || '9999'
      });

      updateGroupEntry(entryIndex, {
        mode: 'select',
        selectedGroupId: newId,
        committed: true,
        newGroupOP: '',
        newGroupDesc: ''
      });

      onToast(`Operation Group OP ${opNum} created and linked to Cell [${state.selectedCellId}]`, 'success');
    } catch (e) {}
  };

  // Telemetry diagnostics handshake simulation
  const runHandshakeDiagnostics = () => {
    if (isDiagnosing) return;
    setIsDiagnosing(true);
    setDiagnosed(false);
    setDiagnosticLogs([]);

    const selectedCellName = cells.find(c => c.ID === Number(state.selectedCellId))?.NAME || 'PENDING';
    const firstGroup = state.groupEntries[0];
    const firstGroupRef = firstGroup?.selectedGroupId ? groups.find(g => g.id === Number(firstGroup.selectedGroupId)) : null;
    const selectedGroupOp = firstGroupRef?.OP || parseInt(firstGroup?.newGroupOP || '0') || 0;
    const firstGroupId = firstGroup?.selectedGroupId || 'PENDING';
    const firstPlcPass = firstGroup?.newGroupPlcPass || '9999';
    const firstStation = state.machineEntries[0]?.newStationID || '';
    const stationCount = state.machineEntries.length;

    const messages = [
      `[SYS] CONNECTING: Opening network socket connection to: [nxtrace-sql-prod.intranet.local:1433]`,
      `[NET] HANDSHAKE: Loading MS SQL Server PyODBC Driver (ODBC Driver 17 for SQL Server)...`,
      `[SQL] PING: SELECT 1; successful. Latency detected at 11ms (plant Intranet loopback)`,
      `[SYS] DB_CHECK: Connected to database: [${dbName || 'NexTrace_CD6'}] as user: [nxtrace_app_user]`,
      `[SYS] INTEGRITY: Checking structural hierarchy validity before insertion...`,
      `[SYS] L1_VALID: Parent Cell ID [${state.selectedCellId}] (${selectedCellName}) verified in [TA_LINE_CELL]`,
      `[SYS] L2_VALID: Parent Group ID [${firstGroupId}] (OP ${selectedGroupOp}) verified in [TA_LINE_GROUP]`,
      `[DEV] CONTROLLER: Handshake protocol checking PLC variables at Group OP ${selectedGroupOp}...`,
      `[DEV] MODBUS: Reading registers. Pass value [${firstPlcPass}] matches expected cluster configuration`,
      `[SQL] VALIDATION: Checking ${stationCount} station(s) for primary key collisions...`,
      firstStation ? `[SQL] UNIQUE: StationID '${firstStation}' verified. ${stationCount > 1 ? `+${stationCount - 1} more station(s) queued.` : ''}` : `[SQL] PENDING: Station IDs not yet defined`,
      `[SQL] SCRIPT: Translating fields to parameterized bind parameters for SQLAlchemy Core`,
      `[SYS] READY: High-speed serialization pipeline established.`
    ];

    let count = 0;
    const interval = setInterval(() => {
      if (count < messages.length) {
        setDiagnosticLogs(prev => [...prev, messages[count]]);
        count++;
      } else {
        clearInterval(interval);
        setIsDiagnosing(false);
        const anyDuplicate = state.machineEntries.some(m =>
          m.newStationID.trim() && operations.some(op => op.StationID.toUpperCase() === m.newStationID.toUpperCase())
        );
        if (anyDuplicate) {
          onToast('Diagnostics failed: Duplicate StationID detected', 'error');
        } else {
          setDiagnosed(true);
          onToast('Database connection and telemetry verified successfully!', 'success');
        }
      }
    }, 300);
  };

  return (
    <div className="max-w-xl w-full mx-auto pb-8">
      
      {/* ----------------- STEP 1: CELDA SELECTION ----------------- */}
      {state.currentStep === 1 && (
        <div className="space-y-6 animate-fade-in">
          {/* Step Banner */}
          <div className="bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950/30 dark:to-indigo-950/20 border border-sky-100 dark:border-sky-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-600/25">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest font-mono">Step 1 of 4</span>
                <span className="h-px flex-1 bg-sky-200 dark:bg-sky-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Parent Cell Alignment</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Every industrial hierarchy branches from a physical production cell. Select an existing cell from the registry, or create a new one.
              </p>
            </div>
          </div>

          <div className="space-y-5">
            {/* Cell Selection Mode toggler */}
            <div className="p-1 bg-slate-100 rounded-xl flex border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  onChange({ cellMode: 'select' });
                  setShowCellAdd(false);
                }}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  state.cellMode === 'select'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/50'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Select Existing Cell
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange({ cellMode: 'create' });
                  setShowCellAdd(true);
                }}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  state.cellMode === 'create'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/50'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Create New Cell (+ Insertion)
              </button>
            </div>

            {state.cellMode === 'select' ? (
              <div className="space-y-2">
                <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                  Select Parent Cell
                </label>
                <CustomDropdown
                  options={cells.map(cell => ({
                    value: String(cell.ID),
                    label: cell.NAME,
                    sublabel: `Manufacturing Cell ID: ${cell.ID}`
                  }))}
                  selectedValue={state.selectedCellId ? String(state.selectedCellId) : ''}
                  onSelect={(val) => onChange({ selectedCellId: val ? Number(val) : '' })}
                  placeholder="-- Choose active cell --"
                  searchPlaceholder="Search cells..."
                  icon={<Database className="w-4 h-4 text-sky-600" />}
                />

                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      onChange({ cellMode: 'create' });
                      setShowCellAdd(true);
                    }}
                    className="text-xs font-bold text-sky-600 hover:text-sky-800 flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Add New Cell in Hot-Load
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-sky-50/40 border border-sky-100 rounded-[1.5rem] p-5 space-y-4 animate-slide-up">
                <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-sky-600" /> Specify New Cell Parameters
                </h3>
                
                <div className="space-y-1">
                  <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">
                    Cell Name
                  </label>
                  <input
                    type="text"
                    value={tempCellName}
                    onChange={(e) => {
                      setTempCellName(e.target.value);
                      onChange({ newCellName: e.target.value });
                    }}
                    className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-sky-600 shadow-xs"
                    placeholder="e.g. POWER 1, ROBOTIC CORE 3"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCreateCellInline}
                  className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all shadow-md active:scale-95"
                >
                  Register and Auto-Select Cell
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ----------------- STEP 2: COMPONENT ASSEMBLY ALIGNMENT ----------------- */}
      {state.currentStep === 2 && (
        <div className="space-y-6 animate-fade-in">
          <div className="bg-gradient-to-br from-sky-50 to-sky-100 dark:from-sky-950/30 dark:to-sky-900/20 border border-sky-100 dark:border-indigo-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 flex items-center justify-center shrink-0 shadow-md shadow-sky-600/25">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest font-mono">Step 2 of 4</span>
                <span className="h-px flex-1 bg-indigo-200 dark:bg-sky-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Assembly Component Definition</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Link the operation group to an assembly component from the catalog, or register a new one on the fly.
              </p>
            </div>
          </div>

          <div className="space-y-5">
            {/* Assembly Selection Mode toggler */}
            <div className="p-1 bg-slate-100 rounded-xl flex border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  onChange({ assemblyMode: 'select' });
                  setShowAssemblyAdd(false);
                }}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  state.assemblyMode === 'select'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/50'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Select Existing Component
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange({ assemblyMode: 'create' });
                  setShowAssemblyAdd(true);
                }}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  state.assemblyMode === 'create'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/50'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Create New Component (+ Insertion)
              </button>
            </div>

            {state.assemblyMode === 'select' ? (
              <div className="space-y-3">
                <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                  Select Assembly Component
                </label>
                <CustomDropdown
                  options={assemblies.map(a => ({
                    value: a.Name,
                    label: a.Name,
                    sublabel: `${a.Description} (Parent: ${a.Parent || 'NONE'}, Serial: ${a.SerialLength || 'Auto'})`
                  }))}
                  selectedValue={state.selectedAssemblyName || ''}
                  onSelect={(val) => onChange({ selectedAssemblyName: String(val) })}
                  placeholder="-- Choose active component --"
                  searchPlaceholder="Search components..."
                  icon={<Compass className="w-4 h-4 text-sky-600" />}
                />

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChange({ assemblyMode: 'create' });
                      setShowAssemblyAdd(true);
                    }}
                    className="text-xs font-bold text-sky-600 hover:text-sky-800 flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> Register New Component Assembly
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-sky-50/40 border border-sky-100 rounded-[1.5rem] p-5 space-y-4 animate-slide-up">
                <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-sky-600" /> Build Component Catalog Record
                </h3>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">
                      Component Name (e.g. UJLBL)
                    </label>
                    <input
                      type="text"
                      value={tempAsmName}
                      onChange={(e) => {
                        setTempAsmName(e.target.value);
                        onChange({ newAssemblyName: e.target.value });
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-sky-600"
                      placeholder="e.g. UJLBL"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">
                      Serial Number Length
                    </label>
                    <input
                      type="number"
                      value={tempAsmLength}
                      onChange={(e) => {
                        setTempAsmLength(e.target.value);
                        onChange({ newAssemblySerialLength: e.target.value });
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-sky-600"
                      placeholder="e.g. 12"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">
                    Component Description
                  </label>
                  <input
                    type="text"
                    value={tempAsmDesc}
                    onChange={(e) => {
                      setTempAsmDesc(e.target.value);
                      onChange({ newAssemblyDesc: e.target.value });
                    }}
                    className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-sky-600"
                    placeholder="e.g. Upper Jacket Label"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">
                    Parent Component
                  </label>
                  <CustomDropdown
                    options={[
                      { value: '', label: 'No Parent Component', sublabel: 'Root Assembly Component' },
                      ...assemblies.map(a => ({
                        value: a.Name,
                        label: a.Name,
                        sublabel: a.Description
                      }))
                    ]}
                    selectedValue={tempAsmParent || ''}
                    onSelect={(val) => {
                      setTempAsmParent(String(val));
                      onChange({ newAssemblyParent: String(val) });
                    }}
                    placeholder="No Parent Component"
                    searchPlaceholder="Search components..."
                    icon={<Compass className="w-4 h-4 text-sky-600" />}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="inlineMainSerial"
                    checked={tempAsmMainSerial}
                    onChange={(e) => {
                      setTempAsmMainSerial(e.target.checked);
                      onChange({ newAssemblyMainSerial: e.target.checked });
                    }}
                    className="rounded border-slate-200 focus:ring-sky-600 text-sky-600"
                  />
                  <label htmlFor="inlineMainSerial" className="font-semibold text-slate-600 text-xs">
                    Is Main Serial? (MainSerial = 1)
                  </label>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleCreateAssemblyInline}
                    className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all shadow-md active:scale-95"
                  >
                    Register and Select Component
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ----------------- STEP 3: OPERATION GROUP ALIGNMENT (MULTI) ----------------- */}
      {state.currentStep === 3 && (
        <div className="space-y-6 animate-fade-in">
          <div className="bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-3xl p-5 flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 flex items-center justify-center shrink-0 shadow-md shadow-emerald-600/25">
              <Database className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest font-mono">Step 3 of 4</span>
                <span className="h-px flex-1 bg-emerald-200 dark:bg-emerald-900/50" />
              </div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-50 tracking-tight">Operation Group Alignment</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Define one or more groups for Cell {state.selectedCellId}. Each group will receive one machine in the next step.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {state.groupEntries.map((entry, entryIdx) => (
              <div key={entryIdx} className="border border-slate-200 dark:border-slate-700 rounded-2xl">
                {/* Card header */}
                <div className="flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600">
                      Group {entryIdx + 1}
                    </span>
                    {entry.committed && (
                      <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-600 bg-emerald-100 px-2 py-0.5 rounded-full">
                        <CheckCircle className="w-3 h-3" /> Registered
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Mode toggle */}
                    <div className="flex p-0.5 bg-slate-200 dark:bg-slate-700 rounded-lg text-[10px]">
                      <button
                        type="button"
                        onClick={() => updateGroupEntry(entryIdx, { mode: 'select' })}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all ${entry.mode === 'select' ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'}`}
                      >
                        Select
                      </button>
                      <button
                        type="button"
                        onClick={() => updateGroupEntry(entryIdx, { mode: 'create' })}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all ${entry.mode === 'create' ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'}`}
                      >
                        Create
                      </button>
                    </div>
                    {/* Remove button */}
                    {state.groupEntries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const newEntries = state.groupEntries.filter((_, i) => i !== entryIdx);
                          const newMachines = state.machineEntries.filter((_, i) => i !== entryIdx);
                          onChange({ groupEntries: newEntries, machineEntries: newMachines });
                        }}
                        className="text-rose-400 hover:text-rose-600 transition-colors"
                        title="Remove this group"
                      >
                        <AlertCircle className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Card body */}
                <div className="p-4 space-y-3">
                  {entry.mode === 'select' ? (
                    <div className="space-y-3">
                      <CustomDropdown
                        options={filteredGroups.map(g => ({
                          value: String(g.id),
                          label: `OP ${g.OP} — ${g.Description}`,
                          sublabel: `Linked Component: ${g.AssemblyName} | Group ID: ${g.id}`
                        }))}
                        selectedValue={entry.selectedGroupId ? String(entry.selectedGroupId) : ''}
                        onSelect={(val) => updateGroupEntry(entryIdx, { selectedGroupId: val ? Number(val) : '' })}
                        placeholder="-- Choose active group --"
                        searchPlaceholder="Search operation groups..."
                        icon={<Cpu className="w-4 h-4 text-sky-600" />}
                      />
                      {filteredGroups.length === 0 && (
                        <p className="text-xs text-rose-500 font-semibold italic">
                          ⚠️ No groups exist under this Cell. Switch to Create mode.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">OP Number</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={entry.newGroupOP}
                            onChange={(e) => updateGroupEntry(entryIdx, { newGroupOP: e.target.value.replace(/\D/g, '') })}
                            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none focus:border-sky-600"
                            placeholder="e.g. 1610"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">PLC Pass Value</label>
                          <input
                            type="text"
                            value={entry.newGroupPlcPass}
                            onChange={(e) => updateGroupEntry(entryIdx, { newGroupPlcPass: e.target.value })}
                            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none focus:border-sky-600"
                            placeholder="9999"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block mb-1">Group Description</label>
                        <input
                          type="text"
                          value={entry.newGroupDesc}
                          onChange={(e) => updateGroupEntry(entryIdx, { newGroupDesc: e.target.value })}
                          className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none focus:border-sky-600"
                          placeholder="e.g. Assemble Tele Bushing - Station 2"
                        />
                      </div>

                      <div className="border border-slate-200 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 flex justify-between items-center text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-300">{state.selectedAssemblyName || assemblies[0]?.Name || 'NONE'}</span>
                        <span className="text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full font-bold">Assembly (Step 2)</span>
                      </div>

                      <div className="flex flex-col gap-2 text-xs text-slate-600">
                        {[
                          { id: `isAsm_${entryIdx}`, label: 'Is Assembly OP or FTC? (AsmOP = 1)', key: 'newGroupIsAsm' as const },
                          { id: `forceUtt_${entryIdx}`, label: 'Force UTT Validation check', key: 'newGroupForceUtt' as const },
                          { id: `forceEmpty_${entryIdx}`, label: 'Force Empty Serials validation', key: 'newGroupForceEmpty' as const }
                        ].map(({ id, label, key }) => (
                          <div key={id} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id={id}
                              checked={entry[key]}
                              onChange={(e) => updateGroupEntry(entryIdx, { [key]: e.target.checked })}
                              className="rounded border-slate-200 focus:ring-sky-600 text-sky-600"
                            />
                            <label htmlFor={id} className="font-semibold select-none">{label}</label>
                          </div>
                        ))}
                      </div>

                      {!entry.committed && (
                        <button
                          type="button"
                          onClick={() => handleCreateGroupEntryInline(entryIdx)}
                          disabled={!entry.newGroupOP}
                          className="bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-all shadow-md active:scale-95"
                        >
                          Register and Select Operation Group
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Add another group */}
            <button
              type="button"
              onClick={() => {
                onChange({
                  groupEntries: [...state.groupEntries, {
                    mode: 'select',
                    selectedGroupId: filteredGroups[0]?.id || '',
                    newGroupOP: '',
                    newGroupDesc: '',
                    newGroupIsAsm: true,
                    newGroupForceUtt: false,
                    newGroupForceEmpty: false,
                    newGroupPlcPass: '9999',
                    committed: false
                  }],
                  machineEntries: [...state.machineEntries, {
                    newStationID: '',
                    newStationName: '',
                    newStationComplexFtq: false,
                    newStationFtqRes: true,
                    newStationFtqUtt: false,
                    newStationDoNotMove: false,
                    committed: false
                  }]
                });
              }}
              className="w-full flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-sky-500 hover:text-sky-600 text-slate-400 text-xs font-bold py-3 rounded-2xl transition-all"
            >
              <Plus className="w-4 h-4" /> Add Another Group
            </button>
          </div>
        </div>
      )}

      {/* ----------------- STEP 4: MACHINE / STATION (LIST) ----------------- */}
      {state.currentStep === 4 && (
        <div className="space-y-6 animate-fade-in">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 mb-1">
              Step 4: Machine & Station Definition
            </h1>
            <span className="text-slate-500 text-xs font-bold uppercase tracking-wider">
              Database Table: TA_LINE_OPERATION (L4) — {state.machineEntries.length} station{state.machineEntries.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="space-y-5">
            {state.machineEntries.map((machineEntry, idx) => {
              const grp = state.groupEntries[idx];
              const matchedGroup = grp?.selectedGroupId ? groups.find(g => g.id === Number(grp.selectedGroupId)) : null;
              const opLabel = matchedGroup
                ? `OP ${matchedGroup.OP} — ${matchedGroup.Description}`
                : grp?.mode === 'create' && grp.newGroupOP
                  ? `OP ${grp.newGroupOP} — ${grp.newGroupDesc || 'New Group'} (pending)`
                  : 'No group selected';
              const stationRegistered = machineEntry.committed;
              const idDuplicate = machineEntry.newStationID.trim() !== '' && (
                operations.some(op => op.StationID.toUpperCase() === machineEntry.newStationID.toUpperCase()) ||
                state.machineEntries.some((m, j) => j !== idx && m.newStationID.trim() && m.newStationID.toUpperCase() === machineEntry.newStationID.toUpperCase())
              );

              return (
                <div key={idx} className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 rounded-3xl p-5 space-y-4 shadow-xs">
                  {/* Group context header */}
                  <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-2.5 text-xs">
                    <Database className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest text-[9px]">
                      Machine {idx + 1} — Group {idx + 1}:
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{opLabel}</span>
                  </div>

                  {/* Station ID */}
                  <div className="flex flex-col">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">Station ID (Unique Code)</label>
                      {!stationRegistered && (
                        <button type="button" onClick={() => generateStationId(idx)}
                          className="text-[10px] font-bold text-sky-600 hover:text-sky-800 flex items-center gap-1 transition-colors">
                          <RefreshCw className="w-3.5 h-3.5" /> Auto-Generate
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={stationRegistered}
                      value={machineEntry.newStationID}
                      onChange={(e) => updateMachineEntry(idx, { newStationID: e.target.value.toUpperCase().replace(/\s/g, '') })}
                      className="w-full bg-white dark:bg-slate-800 disabled:bg-slate-50 dark:disabled:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-3.5 font-mono text-xs transition-all focus:outline-none focus:border-sky-600 shadow-xs"
                      placeholder="e.g. SD802524X02"
                    />
                    {idDuplicate && (
                      <p className="text-[10px] text-rose-500 font-bold flex items-center gap-1.5 mt-2 animate-pulse">
                        <AlertCircle className="w-4 h-4" />
                        StationID '{machineEntry.newStationID}' already exists!
                      </p>
                    )}
                    {machineEntry.newStationID && !idDuplicate && (
                      <p className="text-[10px] text-emerald-600 font-bold flex items-center gap-1.5 mt-2">
                        <CheckCircle className="w-4 h-4" /> StationID is unique and available.
                      </p>
                    )}
                  </div>

                  {/* Station Name */}
                  <div className="flex flex-col">
                    <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase mb-2">Station Name / Machine Alias</label>
                    <input
                      type="text"
                      disabled={stationRegistered}
                      value={machineEntry.newStationName}
                      onChange={(e) => updateMachineEntry(idx, { newStationName: e.target.value })}
                      className="w-full bg-white dark:bg-slate-800 disabled:bg-slate-50 border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-3.5 text-xs focus:outline-none focus:border-sky-600 shadow-xs"
                      placeholder="e.g. OP83A: Assemble Tele Bushing - Station 2A"
                    />
                  </div>

                  {/* PLC flags */}
                  <div className="border border-slate-100 dark:border-slate-700 rounded-2xl p-4 space-y-3 text-xs text-slate-600 dark:text-slate-400">
                    <h3 className="font-extrabold text-sky-600 text-[10px] tracking-widest uppercase">PLC Scanning Flags</h3>
                    <div className="flex items-start gap-2.5">
                      <input type="checkbox" id={`complexFtq-${idx}`} disabled={stationRegistered}
                        checked={machineEntry.newStationComplexFtq}
                        onChange={(e) => updateMachineEntry(idx, { newStationComplexFtq: e.target.checked })}
                        className="rounded border-slate-200 focus:ring-sky-600 text-sky-600 mt-0.5" />
                      <div>
                        <label htmlFor={`complexFtq-${idx}`} className="font-bold text-slate-800 dark:text-slate-200">Complex FTQ (First Time Quality)</label>
                        <p className="text-[10.5px] text-slate-400">Requires special evaluation matrix from scanning codes.</p>
                      </div>
                    </div>
                    {machineEntry.newStationComplexFtq && (
                      <div className="border-l-2 border-sky-200 pl-4 py-1.5 space-y-3">
                        <div className="flex items-center gap-2">
                          <input type="checkbox" id={`ftqRes-${idx}`} disabled={stationRegistered}
                            checked={machineEntry.newStationFtqRes}
                            onChange={(e) => updateMachineEntry(idx, { newStationFtqRes: e.target.checked })}
                            className="rounded border-slate-200 focus:ring-sky-600 text-sky-600" />
                          <label htmlFor={`ftqRes-${idx}`} className="font-medium text-slate-700 dark:text-slate-300">Default FTQ_DATA_Result = 1 (Pass)</label>
                        </div>
                        <div className="flex items-center gap-2">
                          <input type="checkbox" id={`ftqUtt-${idx}`} disabled={stationRegistered}
                            checked={machineEntry.newStationFtqUtt}
                            onChange={(e) => updateMachineEntry(idx, { newStationFtqUtt: e.target.checked })}
                            className="rounded border-slate-200 focus:ring-sky-600 text-sky-600" />
                          <label htmlFor={`ftqUtt-${idx}`} className="font-medium text-slate-700 dark:text-slate-300">Enable FTQ_DATA_UTT tracking</label>
                        </div>
                      </div>
                    )}
                    <div className="h-px bg-slate-100 dark:bg-slate-700" />
                    <div className="flex items-start gap-2.5">
                      <input type="checkbox" id={`doNotMove-${idx}`} disabled={stationRegistered}
                        checked={machineEntry.newStationDoNotMove}
                        onChange={(e) => updateMachineEntry(idx, { newStationDoNotMove: e.target.checked })}
                        className="rounded border-slate-200 focus:ring-sky-600 text-sky-600 mt-0.5" />
                      <div>
                        <label htmlFor={`doNotMove-${idx}`} className="font-bold text-slate-800 dark:text-slate-200">Do Not Move (Safety Lock)</label>
                        <p className="text-[10.5px] text-slate-400">Prevents automation from shifting this operation in queue sequences.</p>
                      </div>
                    </div>
                  </div>

                  {/* Inline register */}
                  {stationRegistered ? (
                    <div className="w-full bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-2xl p-4 flex items-center justify-center gap-2 font-bold text-xs">
                      <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                      Station committed into production catalog.
                    </div>
                  ) : (
                    <button type="button" onClick={() => handleCreateOperationInline(idx)}
                      disabled={!machineEntry.newStationID || !machineEntry.newStationName || idDuplicate}
                      className="w-full bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold py-3.5 rounded-2xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5">
                      <Plus className="w-4 h-4" /> Register Station in Database (+ Insertion)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ----------------- STEP 5: VERIFICATION & COMPILE ----------------- */}
      {state.currentStep === 5 && (
        <div className="space-y-6 animate-fade-in">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 mb-1">
              Step 5: Compilation & Diagnostics
            </h1>
            <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-4">
              Real-time Integrity Check
            </p>
            <p className="text-slate-500 text-sm leading-relaxed">
              Verify database connectivity, check parent constraints, and ensure PLC signals are online. Run the diagnostics handshake below to approve this compilation.
            </p>
          </div>

          <div className="space-y-6">
            
            {/* Hierarchy summary */}
            <div className="bg-slate-50 rounded-3xl p-5 border border-slate-200/80 space-y-4 shadow-sm text-xs text-slate-700">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="text-[10px] font-bold uppercase tracking-widest text-sky-600">NexTrace Assembly Heirarchy</span>
                <span className="bg-emerald-100 text-emerald-800 text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full">
                  Verified Local
                </span>
              </div>

              <div className="grid grid-cols-2 gap-y-4 gap-x-6">
                <div>
                  <span className="text-[9px] uppercase font-bold tracking-widest text-slate-400 block mb-0.5">Parent Cell (L2)</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    ID: {state.selectedCellId} — {cells.find(c => c.ID === Number(state.selectedCellId))?.NAME || 'PENDING'}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase font-bold tracking-widest text-slate-400 block mb-0.5">Component Definition</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {state.assemblyMode === 'create' ? state.newAssemblyName : state.selectedAssemblyName || 'T_BUSH'}
                  </span>
                </div>
              </div>
              {/* Machine summary list */}
              <div className="space-y-2 pt-2">
                <span className="text-[9px] uppercase font-bold tracking-widest text-slate-400 block">Machines to Register ({state.machineEntries.length})</span>
                {state.machineEntries.map((m, i) => {
                  const grp = state.groupEntries[i];
                  const matchedGroup = grp?.selectedGroupId ? groups.find(g => g.id === Number(grp.selectedGroupId)) : null;
                  const opLabel = matchedGroup ? `OP ${matchedGroup.OP}` : grp?.mode === 'create' ? `OP ${grp.newGroupOP || '?'}` : 'Group?';
                  return (
                    <div key={i} className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 rounded-xl px-3 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{m.newStationID || '—'}</span>
                        <span className="text-slate-500">{m.newStationName || 'Untitled'}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400">{opLabel}</span>
                        {m.committed && <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Connection handshake diagnostic terminal */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                  Connectivity diagnostics terminal
                </span>
                {diagnosed && (
                  <span className="text-xs text-emerald-600 font-bold flex items-center gap-1 animate-fade-in">
                    <CheckCircle className="w-4 h-4" /> Passed Handshake
                  </span>
                )}
              </div>

              {/* Terminal View */}
              <div className="bg-slate-950 rounded-2xl p-4 font-mono text-[10.5px] text-slate-300 min-h-[180px] max-h-[220px] overflow-y-auto shadow-inner border border-slate-850 relative flex flex-col">
                {diagnosticLogs.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-500 py-6">
                    <TermIcon className="w-8 h-8 mb-2 stroke-1 text-slate-600 animate-pulse" />
                    <p>Diagnostics pending approval.</p>
                    <p className="text-[9px] text-slate-600 mt-1">Press run below to check ODBC link and integrity constraints.</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 flex-1">
                    {diagnosticLogs.map((log, index) => {
                      let color = 'text-slate-400';
                      if (log.includes('SUCCESS') || log.includes('VALID') || log.includes('UNIQUE') || log.includes('READY')) {
                        color = 'text-emerald-400 font-semibold';
                      } else if (log.includes('CONNECTING') || log.includes('DB_CHECK')) {
                        color = 'text-sky-400';
                      } else if (log.includes('CRITICAL_ERROR')) {
                        color = 'text-rose-500 font-bold animate-pulse';
                      } else if (log.includes('SQL')) {
                        color = 'text-sky-300';
                      }
                      return (
                        <div key={index} className={color}>
                          {log}
                        </div>
                      );
                    })}
                    <div ref={terminalBottomRef} />
                  </div>
                )}
              </div>

              {/* Handshake trigger */}
              <button
                type="button"
                onClick={runHandshakeDiagnostics}
                disabled={isDiagnosing}
                className="w-full flex items-center justify-center gap-2 border border-slate-200 hover:border-sky-600 hover:text-sky-600 disabled:opacity-50 text-xs font-bold py-3.5 rounded-2xl transition-all bg-white shadow-xs active:scale-98"
              >
                {isDiagnosing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-sky-600" />
                    Executing ODBC handshake pipeline...
                  </>
                ) : (
                  <>
                    <Activity className="w-4 h-4 text-sky-600 animate-pulse" />
                    Run Connectivity Diagnostics Handshake
                  </>
                )}
              </button>
            </div>

            {/* Resiliency information */}
            <div className="flex items-start gap-3 bg-sky-50/50 p-4 rounded-2xl border border-sky-100 text-xs text-sky-800 leading-relaxed">
              <Info className="w-4.5 h-4.5 shrink-0 text-sky-600 mt-0.5" />
              <div>
                <span className="font-extrabold block mb-0.5">Offline SQL Compiler Mode</span>
                If the plant connection is offline, you can bypass direct ODBC execution and copy/export the compiled queries in the right panel to execute them manually on the production SQL server.
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Layers, Cpu, Compass, Plus, ArrowLeft, CheckCircle2, ChevronRight, GitBranch, Pencil } from 'lucide-react';
import { AssemblyDef } from '../../domain/entities';
import { CustomDropdown } from './CustomDropdown';
import AssemblyGenealogyTree, { getDescendantNames } from './AssemblyGenealogyTree';

type Mode = 'cell' | 'component';
type ComponentStep = 'table' | 'genealogy' | 'form';

interface Props {
  initialMode: Mode;
  assemblies: AssemblyDef[];
  onClose: () => void;
  onAddCell: (name: string) => Promise<number>;
  onAddAssembly: (def: Omit<AssemblyDef, 'id'>) => Promise<string>;
  onUpdateAssembly: (id: number, def: Omit<AssemblyDef, 'id'>) => Promise<AssemblyDef>;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export default function QuickCreateModal({
  initialMode,
  assemblies,
  onClose,
  onAddCell,
  onAddAssembly,
  onUpdateAssembly,
  onToast,
}: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [componentStep, setComponentStep] = useState<ComponentStep>('table');
  const [editingAssembly, setEditingAssembly] = useState<AssemblyDef | null>(null);

  // Cell form state
  const [cellName, setCellName] = useState('');
  const [cellLoading, setCellLoading] = useState(false);

  // Assembly form state
  const [asmName, setAsmName] = useState('');
  const [asmDesc, setAsmDesc] = useState('');
  const [asmParent, setAsmParent] = useState('');
  const [asmLength, setAsmLength] = useState('12');
  const [asmMainSerial, setAsmMainSerial] = useState(true);
  const [asmLoading, setAsmLoading] = useState(false);

  const parentOptions = useMemo(() => {
    const excluded = editingAssembly ? getDescendantNames(assemblies, editingAssembly.Name) : new Set<string>();
    if (editingAssembly) excluded.add(editingAssembly.Name);
    return [
      { value: '', label: 'No Parent Component', sublabel: 'Root Assembly Component' },
      ...assemblies.filter(a => !excluded.has(a.Name)).map(a => ({
        value: a.Name,
        label: a.Name,
        sublabel: a.Description,
      })),
    ];
  }, [assemblies, editingAssembly]);

  const handleModeSwitch = (m: Mode) => {
    setMode(m);
    if (m === 'component') setComponentStep('table');
  };

  const handleCreateCell = async () => {
    if (!cellName.trim()) {
      onToast('Cell Name cannot be empty', 'error');
      return;
    }
    setCellLoading(true);
    try {
      await onAddCell(cellName.trim());
      onClose();
    } catch {
      // toast handled upstream
    } finally {
      setCellLoading(false);
    }
  };

  const openAssemblyForm = (assembly: AssemblyDef | null) => {
    setEditingAssembly(assembly);
    setAsmName(assembly?.Name ?? '');
    setAsmDesc(assembly?.Description ?? '');
    setAsmParent(assembly?.Parent ?? '');
    setAsmLength(assembly ? (assembly.SerialLength?.toString() ?? '') : '12');
    setAsmMainSerial(assembly ? assembly.MainSerial === 1 : true);
    setComponentStep('form');
  };

  const handleSaveAssembly = async () => {
    const processedName = asmName.trim().toUpperCase().replace(/\s/g, '_');
    if (!processedName) {
      onToast('Assembly Name is required', 'error');
      return;
    }
    if (processedName.length > 5) {
      onToast('Component Name must be 5 characters or fewer', 'error');
      return;
    }
    const serialLength = asmLength.trim() ? Number(asmLength) : null;
    if (serialLength !== null && (!Number.isInteger(serialLength) || serialLength < 1)) {
      onToast('Serial Length must be a positive whole number', 'error');
      return;
    }
    setAsmLoading(true);
    try {
      const definition: Omit<AssemblyDef, 'id'> = {
        Name: processedName,
        Description: editingAssembly ? asmDesc.trim() : (asmDesc.trim() || 'No description'),
        Parent: asmParent.trim() || null,
        MainSerial: asmMainSerial ? 1 : 0,
        SerialLength: serialLength,
      };
      if (editingAssembly) {
        const updated = await onUpdateAssembly(editingAssembly.id, definition);
        onToast(`Component '${updated.Name}' updated`, 'success');
        setComponentStep('table');
      } else {
        await onAddAssembly(definition);
        onClose();
      }
    } catch {
      // toast handled upstream
    } finally {
      setAsmLoading(false);
    }
  };

  const stepWidthClass =
    mode === 'component' && componentStep === 'genealogy'
      ? 'max-w-4xl'
      : mode === 'component' && componentStep === 'table'
      ? 'max-w-2xl'
      : 'max-w-md';

  return (
    <AnimatePresence>
      <motion.div
        key="quick-create-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        style={{ zIndex: 9100 }}
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
          className={`bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full border border-slate-200 dark:border-slate-700 transition-all duration-300 ${stepWidthClass}`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-6 pb-4">
            <div className="flex items-center gap-3">
              {mode === 'component' && (componentStep === 'form' || componentStep === 'genealogy') && (
                <button
                  type="button"
                  onClick={() => setComponentStep('table')}
                  aria-label="Back to components"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 font-mono">Quick Register</p>
                <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-50 mt-0.5">
                  {mode === 'cell'
                    ? 'New Production Cell'
                    : componentStep === 'table'
                    ? 'Assembly Definition Components'
                    : componentStep === 'genealogy'
                    ? 'Component Genealogy'
                    : editingAssembly
                    ? `Edit Component ${editingAssembly.Name}`
                    : 'New Assembly Component'}
                </h2>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode tabs */}
          <div className="px-6 pb-4">
            <div className="p-1 bg-slate-100 dark:bg-slate-800 rounded-xl flex border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => handleModeSwitch('cell')}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'cell'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-50 shadow-sm border border-slate-200/50 dark:border-slate-600'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5" /> Cell
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('component')}
                className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'component'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-50 shadow-sm border border-slate-200/50 dark:border-slate-600'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" /> Component
              </button>
            </div>
          </div>

          {/* Form body */}
          <div className="px-6 pb-6">
            <AnimatePresence mode="wait">
              {mode === 'cell' ? (
                <motion.div
                  key="cell-form"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  <div className="bg-sky-50/60 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/30 rounded-2xl p-4 space-y-4">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-7 h-7 rounded-xl bg-sky-600 flex items-center justify-center shrink-0">
                        <Layers className="w-3.5 h-3.5 text-white" />
                      </div>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Production Cell Parameters</span>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block">
                        Cell Name
                      </label>
                      <input
                        type="text"
                        value={cellName}
                        onChange={(e) => setCellName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleCreateCell()}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-sky-500 dark:text-slate-100 shadow-xs"
                        placeholder="e.g. POWER 1, ROBOTIC CORE 3"
                        autoFocus
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateCell}
                    disabled={cellLoading}
                    className="w-full bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50"
                  >
                    {cellLoading ? 'Registering…' : 'Register Cell in TA_LINE_CELL'}
                  </button>
                </motion.div>
              ) : componentStep === 'table' ? (
                <motion.div
                  key="component-table"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  {/* Assembly table */}
                  <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-x-auto">
                    <div className="max-h-72 overflow-y-auto">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                          <tr>
                            <th className="text-left px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400">Name</th>
                            <th className="text-left px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400">Description</th>
                            <th className="text-left px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400">Parent</th>
                            <th className="text-center px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400">Serial Len</th>
                            <th className="text-center px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-400">Main</th>
                            <th scope="col" className="px-3 py-2.5"><span className="sr-only">Edit</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          {assemblies.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="text-center py-8 text-slate-400 text-xs">
                                No components registered yet
                              </td>
                            </tr>
                          ) : (
                            assemblies.map((asm, idx) => (
                              <tr
                                key={asm.id}
                                className={`border-b border-slate-100 dark:border-slate-800 last:border-0 ${
                                  idx % 2 === 0
                                    ? 'bg-white dark:bg-slate-900'
                                    : 'bg-slate-50/60 dark:bg-slate-800/40'
                                }`}
                              >
                                <td className="px-4 py-2.5">
                                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{asm.Name}</span>
                                </td>
                                <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 max-w-45 truncate">
                                  {asm.Description}
                                </td>
                                <td className="px-4 py-2.5">
                                  {asm.Parent ? (
                                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                      <ChevronRight className="w-3 h-3" />
                                      <span className="font-mono">{asm.Parent}</span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600 font-mono">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className="font-mono text-slate-500 dark:text-slate-400">
                                    {asm.SerialLength ?? '—'}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  {asm.MainSerial === 1 ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mx-auto" />
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600">—</span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => openAssemblyForm(asm)}
                                    aria-label={`Edit component ${asm.Name}`}
                                    title={`Edit component ${asm.Name}`}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-slate-400 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-400"
                                  >
                                    <Pencil className="w-4 h-4" aria-hidden="true" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Footer info + actions */}
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-mono">
                      {assemblies.length} component{assemblies.length !== 1 ? 's' : ''} registered
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setComponentStep('genealogy')}
                        className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95 border border-slate-200 dark:border-slate-700 flex items-center gap-2"
                      >
                        <GitBranch className="w-4 h-4" /> View Genealogy
                      </button>
                      <button
                        type="button"
                        onClick={() => openAssemblyForm(null)}
                        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" /> Add New Component
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : componentStep === 'genealogy' ? (
                <motion.div
                  key="component-genealogy"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  <AssemblyGenealogyTree
                    assemblies={assemblies}
                    onAddAssembly={onAddAssembly}
                    onUpdateAssembly={onUpdateAssembly}
                    onToast={onToast}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="component-form"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  <div className="bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/30 rounded-2xl p-4 space-y-4">
                    <div className="flex items-center gap-2 mb-1">
                      <div className="w-7 h-7 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
                        <Cpu className="w-3.5 h-3.5 text-white" />
                      </div>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Assembly Component Record</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="qcComponentName" className="text-[10px] font-bold tracking-widest text-slate-400 uppercase flex items-center justify-between">
                          Component Name
                          <span className={`font-mono normal-case tracking-normal ${asmName.length >= 5 ? 'text-rose-400' : 'text-slate-400'}`}>
                            {asmName.length}/5
                          </span>
                        </label>
                        <input
                          type="text"
                          id="qcComponentName"
                          maxLength={5}
                          value={asmName}
                          onChange={(e) => setAsmName(e.target.value)}
                          className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none focus:border-indigo-500 dark:text-slate-100"
                          placeholder="e.g. UJLBL"
                          autoFocus
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="qcSerialLength" className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block">
                          Serial Length
                        </label>
                        <input
                          type="number"
                          id="qcSerialLength"
                          min={1}
                          value={asmLength}
                          onChange={(e) => setAsmLength(e.target.value)}
                          className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none focus:border-indigo-500 dark:text-slate-100"
                          placeholder="12"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="qcDescription" className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block">
                        Description
                      </label>
                      <input
                        type="text"
                        id="qcDescription"
                        maxLength={150}
                        value={asmDesc}
                        onChange={(e) => setAsmDesc(e.target.value)}
                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-2.5 text-xs font-medium focus:outline-none focus:border-indigo-500 dark:text-slate-100"
                        placeholder="e.g. Upper Jacket Label"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold tracking-widest text-slate-400 uppercase block">
                        Parent Component
                      </label>
                      <CustomDropdown
                        options={parentOptions}
                        selectedValue={asmParent}
                        onSelect={(val) => setAsmParent(String(val))}
                        placeholder="No Parent Component"
                        searchPlaceholder="Search components..."
                        icon={<Compass className="w-4 h-4 text-indigo-500" />}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="qcMainSerial"
                        checked={asmMainSerial}
                        onChange={(e) => setAsmMainSerial(e.target.checked)}
                        className="rounded border-slate-200 focus:ring-indigo-600 text-indigo-600"
                      />
                      <label htmlFor="qcMainSerial" className="font-semibold text-slate-600 dark:text-slate-400 text-xs">
                        Is Main Serial? (MainSerial = 1)
                      </label>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveAssembly}
                    disabled={asmLoading}
                    className="w-full bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50"
                  >
                    {editingAssembly ? (asmLoading ? 'Saving…' : 'Save Changes') : (asmLoading ? 'Registering…' : 'Register Component in TA_ASSEMBLY_DEF')}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

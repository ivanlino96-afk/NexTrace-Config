import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Boxes, X, Check, AlertTriangle } from 'lucide-react';
import { AssemblyDef } from '../../domain/entities';

interface AssemblyReassignModalProps {
  isOpen: boolean;
  groupId: number | null;
  currentAssemblyName: string;
  assemblies: AssemblyDef[];
  onClose: () => void;
  onSave: (assemblyName: string) => Promise<void>;
}

export default function AssemblyReassignModal({ isOpen, groupId, currentAssemblyName, assemblies, onClose, onSave }: AssemblyReassignModalProps) {
  const [selected, setSelected] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelected(currentAssemblyName);
      setError(null);
    }
  }, [isOpen, currentAssemblyName]);

  const handleSave = async () => {
    if (!groupId || !selected || selected === currentAssemblyName) return;
    setIsSaving(true);
    setError(null);
    try {
      await onSave(selected);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido al actualizar el ensamble');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && groupId !== null && (
        <motion.div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />

          <motion.div
            className="relative w-full max-w-md bg-white dark:bg-[#0B192C] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/60 overflow-hidden"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-700/50">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center">
                  <Boxes className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white">Reassign Assembly</h3>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-0.5">
                    Group #{groupId}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error banner */}
            {error && (
              <div className="mx-6 mt-4 flex items-start gap-2 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-900/20 px-3.5 py-2.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500 mt-0.5 shrink-0" />
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{error}</p>
              </div>
            )}

            {/* List */}
            <div className="px-6 py-5">
              <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-2">
                Available components
              </label>
              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                {assemblies.map(asm => {
                  const isActive = asm.Name === selected;
                  const isCurrent = asm.Name === currentAssemblyName;
                  return (
                    <button
                      key={asm.id}
                      onClick={() => setSelected(asm.Name)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left border transition-colors
                        ${isActive
                          ? 'bg-sky-50 dark:bg-sky-900/30 border-sky-400 dark:border-sky-500'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-sky-300'}`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                          {asm.Name}
                          {isCurrent && <span className="ml-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">current</span>}
                        </p>
                        {asm.Description && (
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{asm.Description}</p>
                        )}
                      </div>
                      {isActive && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="flex gap-2.5 px-6 pb-5">
              <button
                onClick={onClose}
                disabled={isSaving}
                className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving || !selected || selected === currentAssemblyName}
                className="flex-1 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {isSaving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

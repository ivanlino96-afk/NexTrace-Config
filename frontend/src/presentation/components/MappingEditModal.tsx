import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ListTree, X, Pencil, Trash2, Check, RotateCcw, AlertTriangle } from 'lucide-react';
import { TraceMappingRow } from '../../domain/entities';

interface MappingEditModalProps {
  isOpen: boolean;
  groupId: number | null;
  stationLabel: string;
  rows: TraceMappingRow[];
  loading: boolean;
  editingAll: boolean;
  editingRowId: number | null;
  drafts: Record<number, string>;
  onClose: () => void;
  onStartEditRow: (id: number) => void;
  onStartEditAll: () => void;
  onCancelEdit: () => void;
  onSetDraft: (id: number, value: string) => void;
  onSaveRow: (id: number) => Promise<void>;
  onSaveAll: () => Promise<void>;
  onDeleteRow: (id: number) => Promise<void>;
  onRecreateFromScratch: () => void;
}

export default function MappingEditModal({
  isOpen,
  groupId,
  stationLabel,
  rows,
  loading,
  editingAll,
  editingRowId,
  drafts,
  onClose,
  onStartEditRow,
  onStartEditAll,
  onCancelEdit,
  onSetDraft,
  onSaveRow,
  onSaveAll,
  onDeleteRow,
  onRecreateFromScratch,
}: MappingEditModalProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isEditing = editingAll || editingRowId !== null;

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      if (editingAll) {
        await onSaveAll();
      } else if (editingRowId !== null) {
        await onSaveRow(editingRowId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el mapeo');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this mapping row? This cannot be undone.')) return;
    setDeletingId(id);
    setError(null);
    try {
      await onDeleteRow(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar la fila');
    } finally {
      setDeletingId(null);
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
            className="relative w-full max-w-4xl max-h-[85vh] flex flex-col bg-white dark:bg-[#0B192C] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/60 overflow-hidden"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-700/50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center">
                  <ListTree className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white">Current Mapping</h3>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-0.5">
                    {stationLabel}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                disabled={isSaving || deletingId !== null}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error banner */}
            {error && (
              <div className="mx-6 mt-4 flex items-start gap-2 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-900/20 px-3.5 py-2.5 shrink-0">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500 mt-0.5 shrink-0" />
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{error}</p>
              </div>
            )}

            {/* Toolbar */}
            <div className="flex items-center justify-between px-6 pt-4 pb-2 shrink-0">
              <label className="flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={editingAll}
                  disabled={editingRowId !== null}
                  onChange={() => (editingAll ? onCancelEdit() : onStartEditAll())}
                  className="w-3.5 h-3.5 rounded accent-sky-600"
                />
                Select all to edit
              </label>
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                {rows.length} header{rows.length !== 1 ? 's' : ''}
              </span>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-1.5">
              {loading ? (
                <p className="text-xs font-semibold text-slate-400 py-8 text-center">Loading mapping…</p>
              ) : rows.length === 0 ? (
                <p className="text-xs font-semibold text-slate-400 py-8 text-center">No mapping rows for this group.</p>
              ) : (
                rows.map(row => {
                  const rowEditing = editingAll || editingRowId === row.ID;
                  return (
                    <div
                      key={row.ID}
                      className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 truncate">
                          {row.NAME_IN_HEADER}
                        </p>
                        {rowEditing ? (
                          <input
                            autoFocus={editingRowId === row.ID}
                            type="text"
                            value={drafts[row.ID] ?? ''}
                            onChange={e => onSetDraft(row.ID, e.target.value)}
                            className="mt-0.5 w-full bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-500 rounded-lg px-2 py-1 text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
                          />
                        ) : (
                          <p className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                            {row.DISPLAY_NAME || <span className="text-slate-400 italic">(empty)</span>}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!editingAll && (
                          <button
                            onClick={() => (editingRowId === row.ID ? onCancelEdit() : onStartEditRow(row.ID))}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-900/30 transition-colors"
                            aria-label="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(row.ID)}
                          disabled={deletingId !== null || isEditing}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors disabled:opacity-30"
                          aria-label="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="flex gap-2.5 px-6 pb-5 shrink-0">
              {isEditing ? (
                <>
                  <button
                    onClick={onCancelEdit}
                    disabled={isSaving}
                    className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="flex-1 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-60 flex items-center justify-center gap-1.5"
                  >
                    {isSaving ? 'Saving…' : <><Check className="w-3.5 h-3.5" /> {editingAll ? 'Save all' : 'Save'}</>}
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={onRecreateFromScratch}
                    className="flex-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Recreate from scratch
                  </button>
                  <button
                    onClick={onClose}
                    className="flex-1 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                  >
                    Close
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

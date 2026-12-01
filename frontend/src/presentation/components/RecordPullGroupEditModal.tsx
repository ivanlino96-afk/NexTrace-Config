import React from 'react';
import { motion } from 'motion/react';
import { X, Pencil, Loader2 } from 'lucide-react';
import { RecordPullGroup } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';

interface Props {
  group: RecordPullGroup;
  onClose: () => void;
  onToast: (msg: string, type: ToastType) => void;
  onSaved: () => void;
}

export default function RecordPullGroupEditModal({ group, onClose, onToast, onSaved }: Props) {
  const [enabled, setEnabled]         = React.useState(group.Enabled);
  const [freqSec, setFreqSec]         = React.useState(String(group.FreqSec));
  const [useModel, setUseModel]       = React.useState(group.useModel);
  const [numRecsPull, setNumRecsPull] = React.useState(group.NumRecsPull);
  const [saving, setSaving]           = React.useState(false);

  const inputClass =
    'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all disabled:opacity-50';

  async function handleSave() {
    setSaving(true);
    try {
      await ApiService.updateRecordPullGroup(group.ID, {
        enabled,
        freq_sec: parseInt(freqSec) || 0,
        use_model: useModel,
        num_recs_pull: numRecsPull,
      });
      onToast(`Group "${group.Description}" updated`, 'success');
      onSaved();
      onClose();
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Error updating group', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9300] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && !saving && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-black flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Record Pull Group
              </p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
                {group.Description}
              </h2>
            </div>
          </div>
          <button
            onClick={!saving ? onClose : undefined}
            disabled={saving}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {/* Enabled */}
          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Enabled
            </label>
            <div className="flex gap-2">
              {([true, false] as const).map(val => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setEnabled(val)}
                  disabled={saving}
                  className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    enabled === val
                      ? val
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400'
                        : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400'
                      : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  {val ? 'Enabled' : 'Disabled'}
                </button>
              ))}
            </div>
          </div>

          {/* Frequency */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Frequency (sec)
            </label>
            <input
              type="number"
              min={1}
              value={freqSec}
              onChange={e => setFreqSec(e.target.value)}
              disabled={saving}
              className={inputClass}
            />
          </div>

          {/* Use Model */}
          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Use Model
            </label>
            <div className="flex gap-2">
              {([true, false] as const).map(val => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setUseModel(val)}
                  disabled={saving}
                  className={`flex-1 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    useModel === val
                      ? 'bg-sky-50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800/40 text-sky-700 dark:text-sky-400'
                      : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  {val ? 'Yes' : 'No'}
                </button>
              ))}
            </div>
          </div>

          {/* Records to pull */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Records to pull
            </label>
            <input
              type="text"
              value={numRecsPull}
              onChange={e => setNumRecsPull(e.target.value)}
              disabled={saving}
              className={inputClass}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-black hover:bg-neutral-900 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

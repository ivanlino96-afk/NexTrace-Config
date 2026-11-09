import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Pencil, X, Hash, Tag, Layers } from 'lucide-react';
import { LineOperation } from '../../domain/entities';

interface StationFieldsData {
  station_name: string;
  station_id: string;
  op: number;
  id_group: number;
  current_op: number;
}

interface EditStationModalProps {
  isOpen: boolean;
  op: LineOperation | null;
  onClose: () => void;
  onSave: (data: StationFieldsData) => Promise<void>;
}

export default function EditStationModal({ isOpen, op, onClose, onSave }: EditStationModalProps) {
  const [stationName, setStationName] = useState('');
  const [stationId, setStationId] = useState('');
  const [opValue, setOpValue] = useState('');
  const [errors, setErrors] = useState<{ name?: string; id?: string; op?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (op && isOpen) {
      setStationName(op.StationName);
      setStationId(op.StationID);
      setOpValue(String(op.StationOP));
      setErrors({});
    }
  }, [op, isOpen]);

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!stationName.trim()) next.name = 'Name is required';
    if (!stationId.trim()) next.id = 'Identifier is required';
    const parsed = parseInt(opValue, 10);
    if (isNaN(parsed) || parsed <= 0) {
      next.op = 'OP must be a positive number';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!op || !validate()) return;
    setIsSaving(true);
    try {
      await onSave({
        station_name: stationName.trim(),
        station_id: stationId.trim().toUpperCase(),
        op: parseInt(opValue, 10),
        id_group: op.id_GROUP,
        current_op: op.StationOP,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSave();
    if (e.key === 'Escape') onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && op && (
        <motion.div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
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
            onKeyDown={handleKeyDown}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-700/50">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-900/40 flex items-center justify-center">
                  <Pencil className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white">Edit Station</h3>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-0.5">
                    ID #{op.ID} · Group {op.id_GROUP}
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

            {/* Fields */}
            <div className="px-6 py-5 space-y-4">
              {/* Station Name */}
              <div>
                <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-1.5">
                  <Tag className="w-3 h-3" />
                  Station Name
                </label>
                <input
                  type="text"
                  value={stationName}
                  onChange={e => setStationName(e.target.value)}
                  placeholder="Station name"
                  autoFocus
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/60 border transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500/40 text-slate-900 dark:text-white placeholder-slate-400
                    ${errors.name ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700 focus:border-sky-400'}`}
                />
                {errors.name && <p className="mt-1 text-[10px] font-semibold text-rose-500">{errors.name}</p>}
              </div>

              {/* Station ID */}
              <div>
                <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-1.5">
                  <Hash className="w-3 h-3" />
                  Station ID
                </label>
                <input
                  type="text"
                  value={stationId}
                  onChange={e => setStationId(e.target.value.toUpperCase())}
                  placeholder="SD802524X02"
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold font-mono bg-slate-50 dark:bg-slate-800/60 border transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500/40 text-slate-900 dark:text-white placeholder-slate-400
                    ${errors.id ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700 focus:border-sky-400'}`}
                />
                {errors.id && <p className="mt-1 text-[10px] font-semibold text-rose-500">{errors.id}</p>}
              </div>

              {/* OP Code */}
              <div>
                <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-1.5">
                  <Layers className="w-3 h-3" />
                  OP Code
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-500 dark:text-slate-400">
                    Affects the entire group
                  </span>
                </label>
                <input
                  type="number"
                  value={opValue}
                  onChange={e => setOpValue(e.target.value)}
                  step={5}
                  min={5}
                  placeholder="10"
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold font-mono bg-slate-50 dark:bg-slate-800/60 border transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500/40 text-slate-900 dark:text-white placeholder-slate-400
                    ${errors.op ? 'border-rose-400 dark:border-rose-500' : 'border-slate-200 dark:border-slate-700 focus:border-sky-400'}`}
                />
                {errors.op && <p className="mt-1 text-[10px] font-semibold text-rose-500">{errors.op}</p>}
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
                disabled={isSaving}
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

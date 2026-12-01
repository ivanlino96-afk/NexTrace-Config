import { motion, AnimatePresence } from 'motion/react';
import { X, Pencil, History, Trash2 } from 'lucide-react';

export type FieldType = 'id' | 'text' | 'boolean' | 'timestamp' | 'badge';

export interface FieldDef {
  label: string;
  value: unknown;
  type?: FieldType;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fields: FieldDef[];
  onEdit?: () => void;
  onViewHistory?: () => void;
  onDelete?: () => void;
}

function renderValue(field: FieldDef) {
  const { value, type = 'text' } = field;

  if (type === 'id') {
    return (
      <span className="text-[12px] font-mono font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
        {value == null ? '—' : String(value)}
      </span>
    );
  }

  if (type === 'boolean') {
    if (value === true)
      return (
        <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border" style={{ color: '#059669', backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }}>
          Active
        </span>
      );
    if (value === false)
      return (
        <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border" style={{ color: '#94A3B8', backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }}>
          Inactive
        </span>
      );
    return (
      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border" style={{ color: '#92400E', backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
        Null
      </span>
    );
  }

  if (type === 'timestamp') {
    if (value == null) return <span className="text-[13px] font-semibold text-slate-400 dark:text-slate-500">—</span>;
    try {
      const formatted = new Date(value as string).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
      return <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 font-mono">{formatted}</span>;
    } catch {
      return <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{String(value)}</span>;
    }
  }

  if (type === 'badge') {
    if (value == null) return <span className="text-[13px] font-semibold text-slate-400 dark:text-slate-500">—</span>;
    return (
      <span className="text-[10px] font-bold text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 rounded-full border border-sky-100 dark:border-sky-900/40">
        {String(value)}
      </span>
    );
  }

  if (value == null || value === '') return <span className="text-[13px] font-semibold text-slate-400 dark:text-slate-500">—</span>;
  return <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{String(value)}</span>;
}

export default function RecordPullDetailModal({ isOpen, onClose, title, subtitle, fields, onEdit, onViewHistory, onDelete }: Props) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[9200] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            onClick={e => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-lg mx-4 flex flex-col overflow-hidden max-h-[82vh]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-8 py-5 border-b border-slate-100 dark:border-neutral-800 shrink-0">
              <div>
                {subtitle && (
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-neutral-500 font-mono mb-0.5">
                    {subtitle}
                  </p>
                )}
                <p className="text-[15px] font-black tracking-tight text-slate-800 dark:text-neutral-100">
                  {title}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onViewHistory && (
                  <button
                    onClick={onViewHistory}
                    title="Job history"
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                  >
                    <History className="w-4 h-4" />
                  </button>
                )}
                {onEdit && (
                  <button
                    onClick={onEdit}
                    title="Edit"
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                )}
                {onDelete && (
                  <button
                    onClick={onDelete}
                    title="Delete"
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 flex items-center justify-center text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-8 py-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
                {fields.map((field, i) => (
                  <div key={i}>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1.5">
                      {field.label}
                    </p>
                    <div>{renderValue(field)}</div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

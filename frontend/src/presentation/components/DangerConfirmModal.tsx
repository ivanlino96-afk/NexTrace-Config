import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, X, Trash2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  itemLabel: string;
  consequence: string;
  confirmWord?: string;
  onConfirm: () => Promise<void>;
}

export default function DangerConfirmModal({ isOpen, onClose, title, itemLabel, consequence, confirmWord = 'DELETE', onConfirm }: Props) {
  const [step, setStep] = React.useState<1 | 2>(1);
  const [typedWord, setTypedWord] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setStep(1);
      setTypedWord('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const handleConfirm = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e: any) {
      setError(e?.message ?? 'Error executing delete.');
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[9300] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm"
          onClick={() => !isSubmitting && onClose()}
        >
          <motion.div
            onClick={e => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-md mx-4 flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-5 border-b border-rose-100 dark:border-rose-900/30 bg-rose-50/60 dark:bg-rose-950/20">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-rose-100 dark:bg-rose-950/50 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 tracking-wide uppercase">
                  {title}
                </h3>
              </div>
              <button
                onClick={() => !isSubmitting && onClose()}
                className="w-8 h-8 rounded-full bg-white dark:bg-neutral-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-6 space-y-4">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mono truncate">
                {itemLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {consequence}
              </p>
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                This action cannot be undone.
              </p>

              {step === 2 && (
                <div className="space-y-2 pt-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Type <span className="text-rose-600 dark:text-rose-400">{confirmWord}</span> to confirm
                  </label>
                  <input
                    type="text"
                    value={typedWord}
                    onChange={e => setTypedWord(e.target.value)}
                    disabled={isSubmitting}
                    autoFocus
                    className="w-full px-3 py-2.5 text-xs font-mono font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-400"
                    placeholder={confirmWord}
                  />
                </div>
              )}

              {error && (
                <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl p-3">
                  {error}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => !isSubmitting && onClose()}
                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-400 text-slate-600 dark:text-slate-300 px-4 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-xs cursor-pointer"
              >
                Cancel
              </button>
              {step === 1 ? (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md cursor-pointer"
                >
                  Continue
                </button>
              ) : (
                <button
                  type="button"
                  disabled={typedWord !== confirmWord || isSubmitting}
                  onClick={handleConfirm}
                  className="bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2.5 text-xs font-bold rounded-xl transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isSubmitting ? 'Deleting…' : 'Delete permanently'}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

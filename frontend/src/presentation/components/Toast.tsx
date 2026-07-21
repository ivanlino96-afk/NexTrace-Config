import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

interface ToastProps {
  message: string;
  type: ToastType;
  isVisible: boolean;
  onClose: () => void;
}

const CONFIG = {
  success: {
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
    borderColor: 'border-l-emerald-500',
    bgAccent: 'bg-emerald-500/10',
    label: 'Success',
    labelColor: 'text-emerald-400',
    progressColor: 'bg-emerald-500',
  },
  error: {
    icon: AlertCircle,
    iconColor: 'text-rose-400',
    borderColor: 'border-l-rose-500',
    bgAccent: 'bg-rose-500/10',
    label: 'Error',
    labelColor: 'text-rose-400',
    progressColor: 'bg-rose-500',
  },
  info: {
    icon: Info,
    iconColor: 'text-sky-400',
    borderColor: 'border-l-sky-500',
    bgAccent: 'bg-sky-500/10',
    label: 'Info',
    labelColor: 'text-sky-400',
    progressColor: 'bg-sky-500',
  },
};

export default function Toast({ message, type, isVisible, onClose }: ToastProps) {
  const cfg = CONFIG[type];
  const Icon = cfg.icon;

  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(() => {
        onClose();
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [isVisible, onClose]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="toast-container"
          initial={{ opacity: 0, y: 60, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className={`fixed bottom-6 right-6 z-[9999] w-full max-w-sm overflow-hidden rounded-2xl shadow-2xl border border-white/10 dark:border-slate-700/50 backdrop-blur-xl bg-slate-900/95 dark:bg-slate-950/95 border-l-[4px] ${cfg.borderColor}`}
        >
          {/* Body */}
          <div className="flex items-start gap-3 px-4 py-3.5">
            {/* Icon badge */}
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${cfg.bgAccent}`}>
              <Icon className={`w-4 h-4 ${cfg.iconColor}`} />
            </div>

            {/* Text */}
            <div className="flex-1 min-w-0">
              <p className={`text-[10px] font-black uppercase tracking-widest mb-0.5 font-mono ${cfg.labelColor}`}>
                {cfg.label}
              </p>
              <p className="text-sm font-semibold text-slate-100 leading-snug break-words">
                {message}
              </p>
            </div>

            {/* Close */}
            <button
              onClick={onClose}
              className="text-slate-500 hover:text-slate-200 transition-colors p-1 rounded-lg hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>


        </motion.div>
      )}
    </AnimatePresence>
  );
}

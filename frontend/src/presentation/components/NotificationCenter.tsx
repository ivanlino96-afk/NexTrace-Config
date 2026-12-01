import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, AlertTriangle, Wrench } from 'lucide-react';
import { IndexHealthAlertRecord } from '../../domain/entities';

interface NotificationCenterProps {
  alerts: IndexHealthAlertRecord[];
  isAdmin: boolean;
  onRequestAction: (tabla: string, indice: string, action: 'REBUILD' | 'REORGANIZE') => void;
}

export default function NotificationCenter({ alerts, isAdmin, onRequestAction }: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const hasCritical = alerts.some((a) => a.severity === 'critical');

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`relative flex items-center justify-center w-8 h-8 rounded-full transition-all ${
          open ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
        }`}
        title="Notifications"
      >
        <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        {alerts.length > 0 && (
          <span
            className={`absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full text-[9px] font-black text-white flex items-center justify-center ${
              hasCritical ? 'bg-red-600' : 'bg-amber-500'
            }`}
          >
            {alerts.length > 9 ? '9+' : alerts.length}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 26 }}
            className="absolute right-0 top-full mt-2 w-80 max-w-[90vw] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden z-50"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <p className="text-xs font-black text-slate-800 dark:text-slate-100">Notifications</p>
            </div>

            {alerts.length === 0 ? (
              <p className="px-4 py-6 text-[11px] text-slate-400 dark:text-slate-500 text-center">
                No alerts — all indexes healthy.
              </p>
            ) : (
              <div className="max-h-80 overflow-y-auto custom-scrollbar">
                {alerts.map((alert) => (
                  <div
                    key={`${alert.tabla}::${alert.indice}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/60 last:border-b-0"
                  >
                    <div className="min-w-0 flex items-start gap-2">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${alert.severity === 'critical' ? 'text-red-600' : 'text-amber-500'}`}
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold truncate text-slate-700 dark:text-slate-200">{alert.tabla}</p>
                        <p className="text-[10px] truncate text-slate-400 dark:text-slate-500">
                          {alert.indice} · {alert.frag_pct.toFixed(1)}% frag
                        </p>
                      </div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => onRequestAction(alert.tabla, alert.indice, alert.suggested_action)}
                        className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all active:scale-95 bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800"
                      >
                        <Wrench className="w-3 h-3" />
                        {alert.suggested_action === 'REBUILD' ? 'Rebuild' : 'Reorganize'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

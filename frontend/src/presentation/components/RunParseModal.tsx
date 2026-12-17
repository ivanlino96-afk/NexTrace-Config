import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, Loader2, PowerOff } from 'lucide-react';

interface RunParseModalProps {
  isOpen: boolean;
  stationOP: number;
  stationName: string;
  jobName: string;
  chunkSize?: number;
  togglingJob: boolean;
  queue?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const CHUNK_SIZE_DEFAULT = 500;

// Gate previo al drenado: el job de producción debe estar deshabilitado antes de
// correr _TA_PARSE_RESULTS_NHC manualmente (evita duplicados por carrera — ninguno
// de los dos SPs usa locking hints al leer TA_BUFFER_TABLE). El progreso en vivo
// vive en DrainTray, no en este modal.
export default function RunParseModal({
  isOpen,
  stationOP,
  stationName,
  jobName,
  chunkSize = CHUNK_SIZE_DEFAULT,
  togglingJob,
  queue,
  onConfirm,
  onCancel,
}: RunParseModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-md"
          onClick={(e) => { if (!togglingJob && e.target === e.currentTarget) onCancel(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="w-full max-w-110 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-black/6 dark:border-white/6"
          >
            <div className="px-5 py-4 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">Production job is active</p>
                  <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white truncate">
                    {stationName || `OP ${stationOP}`}
                  </h3>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                <span className="font-mono">{jobName}</span> is enabled and runs every minute. It must be disabled
                before draining stations manually — otherwise both could process the same row at once and create
                duplicate records in <span className="font-mono">_TRACEABILITY</span>. Disabling it applies to the
                whole database, not just this station.
              </p>

              <div className="bg-[#16181D] rounded-xl p-3 overflow-x-auto">
                <pre className="font-mono text-[10px] text-[#9EB4CC] whitespace-pre-wrap leading-relaxed m-0">
{`EXEC dbo._TA_PARSE_RESULTS_NHC
    @TOP = ${chunkSize}, @StatOP = ${stationOP}, @Debug = 0;
-- repetido en lotes hasta vaciar el pendiente de StationOP=${stationOP}`}
                </pre>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={onCancel}
                disabled={togglingJob}
                className="border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={onConfirm}
                disabled={togglingJob}
                className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50"
              >
                {togglingJob ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PowerOff className="w-3.5 h-3.5" />}
                {queue ? 'Disable & Queue Drain' : 'Disable & Start Drain'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

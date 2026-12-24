import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Search } from 'lucide-react';
import { useQueuedEmptyTokenRepair } from '../viewmodels/useQueuedEmptyTokenRepair';

interface QueuedEmptyTokenRepairProps {
  stationOp: number;
  dbName: string;
  onConfirmSql: (sql: string, onConfirm: () => Promise<void>) => void;
}

const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50';

export default function QueuedEmptyTokenRepair({ stationOp, dbName, onConfirmSql }: QueuedEmptyTokenRepairProps) {
  const { state, analyze, apply } = useQueuedEmptyTokenRepair(stationOp, dbName);
  const busy = state.status === 'scanning' || state.status === 'applying';
  const preview = state.status === 'ready' ? state.preview : null;
  const sql = preview?.sql;

  return (
    <div className="space-y-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void analyze()}
          disabled={busy}
          className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F]`}
        >
          {state.status === 'scanning' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Analyze pending records
        </button>
        {sql && (
          <button
            type="button"
            onClick={() => onConfirmSql(sql, () => apply(sql))}
            className={`${buttonClass} bg-sky-600 hover:bg-sky-700`}
          >
            Review cleanup
          </button>
        )}
      </div>
      <AnimatePresence mode="wait">
        {state.status !== 'idle' && (
          <motion.p
            key={state.status}
            role="status"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className={`text-xs ${state.status === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}
          >
            {state.status === 'scanning' && (state.scanned > 0
              ? `${state.scanned.toLocaleString()} pending records checked. Analysis in progress…`
              : 'Checking pending records for trailing empty tokens…')}
            {preview && (preview.records > 0
              ? `${preview.records.toLocaleString()} pending records with trailing empty tokens.`
              : 'No pending records with trailing empty tokens.')}
            {state.status === 'applying' && 'Cleaning trailing empty tokens…'}
            {state.status === 'applied' && (state.records < 0
              ? 'Cleanup completed. Run the analysis again to verify the buffer.'
              : `${state.records.toLocaleString()} pending records cleaned.`)}
            {state.status === 'error' && state.message}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

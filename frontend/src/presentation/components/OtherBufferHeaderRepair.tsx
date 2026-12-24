import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Search } from 'lucide-react';
import type { EmptyHeaderBufferScope } from '../../domain/entities';
import { useOtherBufferHeaderRepair } from '../viewmodels/useOtherBufferHeaderRepair';

interface OtherBufferHeaderRepairProps {
  stationOp: number;
  dbName: string;
  scope: EmptyHeaderBufferScope;
  applying: boolean;
  applyDisabled?: boolean;
  onApply: (sql: string, onDone: () => void) => void;
}

const buttonClass = 'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50';

export default function OtherBufferHeaderRepair({ stationOp, dbName, scope, applying, applyDisabled, onApply }: OtherBufferHeaderRepairProps) {
  const { result, analyze, applied } = useOtherBufferHeaderRepair(stationOp, dbName, scope);
  const entireBuffer = scope.mode === 'duplicate';
  const scanning = result.status === 'scanning';
  const preview = result.status === 'ready' ? result.preview : null;
  const sql = preview?.sql;

  return (
    <section className="space-y-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
      {entireBuffer && (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Uses the confirmed renames on records with the same original headers in the same order, including pending (0).
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void analyze()} disabled={scanning || applying}
          className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F]`}>
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {entireBuffer ? 'Expand to matching buffer records' : 'Analyze other buffer statuses'}
        </button>
        {sql && (
          <button type="button" onClick={() => onApply(sql, applied)} disabled={applying || applyDisabled}
            className={`${buttonClass} bg-sky-600 hover:bg-sky-700`}>
            {applying ? 'Applying…' : entireBuffer ? 'Review buffer rename' : 'Review header repair'}
          </button>
        )}
      </div>
      <AnimatePresence mode="wait">
        {result.status !== 'idle' && (
          <motion.div key={result.status} role="status" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }} className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            {result.status === 'scanning' && <p>{result.scanned.toLocaleString()} buffer records checked…</p>}
            {result.status === 'error' && <p className="text-rose-600 dark:text-rose-400">{result.message}</p>}
            {result.status === 'applied' && <p>Header repair applied.</p>}
            {preview && (preview.counts.length ? (
              <>
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {preview.counts.map(({ error_code, records }) => (
                    <li key={error_code ?? 'unset'}>{error_code === 0 ? 'Pending (0)' : error_code === null ? 'No status' : `Error ${error_code}`} · {records.toLocaleString()}</li>
                  ))}
                </ul>
                <p>The repair preserves each value and processing status.</p>
              </>
            ) : <p>{entireBuffer ? 'No eligible matches in the buffer.' : 'No eligible matches in other processing statuses.'}</p>)}
            {!!preview?.incompatible_records && (
              <p>{preview.incompatible_records.toLocaleString()} matching records skipped because a numeric header has an empty or non-numeric value.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

import React from 'react';
import { motion } from 'motion/react';
import { X, History, Loader2, CheckCircle2, XCircle, RotateCcw, Ban, Clock } from 'lucide-react';
import { RecordPullGroup, RecordPullGroupJobHistory, RecordPullJobHistoryEntry } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';

interface Props {
  group: RecordPullGroup;
  onClose: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

const STATUS_MAP: Record<number, { label: string; icon: typeof CheckCircle2; className: string }> = {
  0: { label: 'Failed',     icon: XCircle,    className: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/40' },
  1: { label: 'Succeeded',  icon: CheckCircle2, className: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40' },
  2: { label: 'Retry',      icon: RotateCcw,  className: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/40' },
  3: { label: 'Canceled',   icon: Ban,        className: 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700' },
  4: { label: 'In Progress',icon: Loader2,    className: 'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/40' },
};

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

function StatusBadge({ status }: { status: number }) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP[3];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full border ${cfg.className}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function HistoryRow({ entry }: { entry: RecordPullJobHistoryEntry }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 font-mono">
          {formatDateTime(entry.run_datetime)}
        </p>
        {entry.message && (
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate" title={entry.message}>
            {entry.message}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          <Clock className="w-3 h-3" />
          {formatDuration(entry.duration_seconds)}
        </span>
        <StatusBadge status={entry.run_status} />
      </div>
    </div>
  );
}

export default function RecordPullGroupHistoryModal({ group, onClose, onToast }: Props) {
  const [loading, setLoading] = React.useState(true);
  const [data, setData]       = React.useState<RecordPullGroupJobHistory | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ApiService.getRecordPullGroupJobHistory(group.ID, 5)
      .then(res => { if (!cancelled) setData(res); })
      .catch((err: unknown) => {
        if (!cancelled) onToast(err instanceof Error ? err.message : 'Error loading job history', 'error');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.ID]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9300] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg overflow-hidden flex flex-col"
        style={{ maxHeight: '85vh' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-black flex items-center justify-center shrink-0">
              <History className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                SQL Agent Job history
              </p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100 truncate max-w-[280px]">
                {group.Description}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-3 py-10">
              <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
              <p className="text-[10px] font-semibold text-slate-400">Querying msdb.dbo.sysjobhistory…</p>
            </div>
          )}

          {!loading && data && !data.job_name && (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <Ban className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                No SQL Agent Job found for this group
              </p>
              <p className="text-[10px] text-slate-400 max-w-xs">
                No job step references Input_RecordPullGroupsID = {group.ID}.
              </p>
            </div>
          )}

          {!loading && data && data.job_name && (
            <div className="space-y-3">
              <p className="text-[10px] font-mono text-slate-400 mb-1">
                Job: <span className="text-slate-600 dark:text-slate-300 font-bold">{data.job_name}</span>
              </p>
              {data.history.length === 0 ? (
                <p className="text-[10px] text-slate-400 text-center py-6">No execution history available.</p>
              ) : (
                data.history.map((entry, i) => <HistoryRow key={i} entry={entry} />)
              )}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

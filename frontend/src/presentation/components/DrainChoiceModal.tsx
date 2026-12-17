import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Clock3, Loader2, Play, X } from 'lucide-react';
import type { DrainDateRange, StructureTimelineSegment } from '../../domain/entities';
import { MAX_PARALLEL_DRAINS, selectFirst, toDrainRange, toggleSelection, type DrainChoice, type DrainMode } from '../viewmodels/drainPlan';
import { drainRangeKey, drainStatusByRange, type RangeDrainInput } from '../viewmodels/drainActivity';
import { useStructureSegments } from '../viewmodels/useStructureSegments';
import StructureSegmentCard from './StructureSegmentCard';

interface DrainStation {
  op: number;
  name: string;
  dbName: string;
  dateRange?: DrainDateRange;
}

interface DrainChoiceModalProps {
  station: DrainStation | null;
  suspended: boolean;
  checkingGate: boolean;
  drains: RangeDrainInput[];
  onChoose: (choice: DrainChoice) => Promise<void> | void;
  onMapColumns: (segment: StructureTimelineSegment) => void;
  onClose: () => void;
}

type DrainScope = 'complete' | 'range' | 'structure';

const SCOPES: Array<{ id: DrainScope; label: string; hint: string }> = [
  { id: 'complete', label: 'Complete station', hint: 'Every pending record' },
  { id: 'range', label: 'Timestamp range', hint: 'Only records between two dates' },
  { id: 'structure', label: 'By structure change', hint: 'Pick data-structure segments from the timeline' },
];

export default function DrainChoiceModal({ station, suspended, checkingGate, drains, onChoose, onMapColumns, onClose }: DrainChoiceModalProps) {
  useEffect(() => {
    if (!station || suspended || checkingGate) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [station, suspended, checkingGate, onClose]);

  return (
    <AnimatePresence>
      {station && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={suspended ? { display: 'none' } : undefined}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={event => { if (!checkingGate && event.target === event.currentTarget) onClose(); }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="drain-choice-title"
            aria-busy={checkingGate}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="drain-choice-title" className="text-base font-bold text-slate-900 dark:text-white">Drain station</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{station.name || `OP ${station.op}`} · {station.dbName}</p>
              </div>
              <button type="button" onClick={onClose} disabled={checkingGate} aria-label="Close" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <Fragment key={`${station.op}|${station.dbName}|${station.dateRange?.from ?? ''}`}>
              <DrainChoiceBody station={station} suspended={suspended} drains={drains} onChoose={onChoose} onMapColumns={onMapColumns} />
            </Fragment>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface DrainChoiceBodyProps {
  station: DrainStation;
  suspended: boolean;
  drains: RangeDrainInput[];
  onChoose: (choice: DrainChoice) => Promise<void> | void;
  onMapColumns: (segment: StructureTimelineSegment) => void;
}

function DrainChoiceBody({ station, suspended, drains, onChoose, onMapColumns }: DrainChoiceBodyProps) {
  const [scope, setScope] = useState<DrainScope>(station.dateRange ? 'range' : 'complete');
  const [from, setFrom] = useState(station.dateRange?.from ?? '');
  const [to, setTo] = useState(station.dateRange?.to ?? '');
  const [selected, setSelected] = useState<number[]>([]);
  const [mode, setMode] = useState<DrainMode>('sequential');
  const [submitting, setSubmitting] = useState<'start' | 'queue' | null>(null);
  const submissionInFlight = useRef(false);
  const segments = useStructureSegments({ op: station.op, dbName: station.dbName }, scope === 'structure');
  const wasSuspended = useRef(suspended);
  const { refreshMapped } = segments;
  const rangeStatus = useMemo(() => drainStatusByRange(drains, station.op, station.dbName), [drains, station.op, station.dbName]);

  useEffect(() => {
    if (wasSuspended.current && !suspended) void refreshMapped();
    wasSuspended.current = suspended;
  }, [suspended, refreshMapped]);

  const rangeValue = toDrainRange(from, to);
  const rangeInvalid = scope === 'range' && from !== '' && to !== '' && rangeValue === null;
  const selectable = segments.options.flatMap((option, index) => (option.range ? [index] : []));

  const ranges: Array<DrainDateRange | undefined> =
    scope === 'complete' ? [undefined]
    : scope === 'range' ? (rangeValue ? [rangeValue] : [])
    : [...selected].sort((a, b) => a - b).flatMap(index => {
        const range = segments.options[index]?.range;
        return range && !rangeStatus.has(drainRangeKey(range)) ? [range] : [];
      });
  const canSubmit = ranges.length > 0 && !submitting && !(scope === 'structure' && segments.loading);
  const atSelectionCap = selected.length >= MAX_PARALLEL_DRAINS;

  const launch = async (choice: DrainChoice) => {
    if (submissionInFlight.current) return;
    submissionInFlight.current = true;
    setSubmitting(choice.queue ? 'queue' : 'start');
    try {
      await onChoose(choice);
    } finally {
      submissionInFlight.current = false;
      setSubmitting(null);
    }
  };

  const submit = (queue: boolean) => launch({ ranges, mode, queue });
  const parseOne = (range: DrainDateRange) => launch({ ranges: [range], mode: 'sequential', queue: false });

  return (
    <>
      <fieldset disabled={submitting !== null} className="mt-4 min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto pr-1">
        <div className="space-y-2">
          {SCOPES.map(item => (
            <label
              key={item.id}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-sm transition-colors ${
                scope === item.id
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-900/20'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              <input type="radio" name="drain-scope" checked={scope === item.id} onChange={() => setScope(item.id)} className="mt-1" />
              <span>
                <span className="block font-bold text-slate-900 dark:text-white">{item.label}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>

        {scope === 'range' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                From
                <input type="datetime-local" step="1" value={from} onChange={event => setFrom(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal dark:border-slate-700 dark:bg-slate-800" />
              </label>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                To
                <input type="datetime-local" step="1" value={to} onChange={event => setTo(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal dark:border-slate-700 dark:bg-slate-800" />
              </label>
            </div>
            {rangeInvalid && <p className="text-xs font-semibold text-rose-600">From must be earlier than To</p>}
          </div>
        )}

        {scope === 'structure' && (
          <div className="space-y-2">
            {segments.loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Scanning history — this can take a moment on large backlogs
              </div>
            ) : segments.error ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 p-3 text-xs font-semibold text-rose-600 dark:bg-rose-900/20">
                <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {segments.error}</span>
                <button type="button" onClick={segments.reload} className="rounded-full bg-rose-600 px-3 py-1 text-white hover:bg-rose-700">Retry</button>
              </div>
            ) : segments.options.length === 0 ? (
              <p className="py-6 text-center text-xs font-semibold text-slate-500">No structures found for this station.</p>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>{selected.length} selected · max {MAX_PARALLEL_DRAINS} per run</span>
                  {selectable.length > 0 && (
                    <button type="button" onClick={() => setSelected(selected.length > 0 ? [] : selectFirst(selectable))} className="text-sky-600 hover:underline">
                      {selected.length > 0 ? 'Clear' : selectable.length > MAX_PARALLEL_DRAINS ? `Select first ${MAX_PARALLEL_DRAINS}` : 'Select all'}
                    </button>
                  )}
                </div>
                {segments.refreshError && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 p-3 text-xs font-semibold text-rose-600 dark:bg-rose-900/20">
                    <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> Could not refresh mapped columns: {segments.refreshError}</span>
                    <button type="button" onClick={() => void refreshMapped()} className="rounded-full bg-rose-600 px-3 py-1 text-white hover:bg-rose-700">Retry</button>
                  </div>
                )}
                <div className="space-y-3">
                  {segments.options.map(({ segment, range }, index) => {
                    const checked = selected.includes(index);
                    const capped = atSelectionCap && !checked;
                    const drainStatus = range ? rangeStatus.get(drainRangeKey(range)) : undefined;
                    return (
                      <Fragment key={index}>
                        <StructureSegmentCard
                          segment={segment}
                          range={range}
                          onMapColumns={onMapColumns}
                          onParseRange={submitting ? undefined : parseOne}
                          drainStatus={drainStatus}
                          selection={{
                            checked,
                            disabled: !range || capped || drainStatus !== undefined,
                            title: !range ? 'Timestamps overlap another structure or are unavailable' : drainStatus ? 'This range already has a drain in progress' : capped ? `Max ${MAX_PARALLEL_DRAINS} ranges per run` : undefined,
                            onToggle: () => setSelected(current => toggleSelection(current, index)),
                          }}
                        />
                      </Fragment>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {ranges.length >= 2 && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">How</p>
            <div className="flex flex-wrap gap-4 text-sm text-slate-700 dark:text-slate-200">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="drain-mode" checked={mode === 'sequential'} onChange={() => setMode('sequential')} /> One after another
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="drain-mode" checked={mode === 'parallel'} onChange={() => setMode('parallel')} /> In parallel (max {MAX_PARALLEL_DRAINS})
              </label>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">In parallel applies to Start now; Add to queue runs them one after another.</p>
          </div>
        )}
      </fieldset>

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" disabled={!canSubmit} onClick={() => submit(true)} className="inline-flex items-center gap-2 rounded-full bg-[#0B192C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#15253F] disabled:cursor-not-allowed disabled:opacity-40">
          {submitting === 'queue' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock3 className="h-4 w-4" />}
          {submitting === 'queue' ? 'Adding to queue…' : 'Add to queue'}
        </button>
        <button type="button" disabled={!canSubmit} onClick={() => submit(false)} className="inline-flex items-center gap-2 rounded-full bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-40">
          {submitting === 'start' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {submitting === 'start' ? 'Starting…' : 'Start now'}
        </button>
      </div>
    </>
  );
}

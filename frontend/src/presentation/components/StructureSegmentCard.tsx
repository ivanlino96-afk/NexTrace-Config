import { AlertCircle, CheckCircle2, Clock, Clock3, Play, Wrench, Zap } from 'lucide-react';
import type { DrainDateRange, StructureTimelineSegment } from '../../domain/entities';

interface SegmentSelection {
  checked: boolean;
  disabled: boolean;
  title?: string;
  onToggle: () => void;
}

interface StructureSegmentCardProps {
  segment: StructureTimelineSegment;
  range: DrainDateRange | null;
  onMapColumns: (segment: StructureTimelineSegment) => void;
  onParseRange?: (range: DrainDateRange) => void;
  selection?: SegmentSelection;
  drainStatus?: 'running' | 'queued';
}

export default function StructureSegmentCard({ segment, range, onMapColumns, onParseRange, selection, drainStatus }: StructureSegmentCardProps) {
  const label = segment.first_timestamp && segment.last_timestamp
    ? `${segment.first_timestamp.replace('T', ' ')} → ${segment.last_timestamp.replace('T', ' ')}`
    : 'Date unavailable';

  return (
    <div
      title={selection?.title}
      className={`rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 bg-neutral-50/60 dark:bg-neutral-800/40 ${selection?.disabled && !selection.checked ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start gap-3">
        {selection && (
          <input
            type="checkbox"
            checked={selection.checked}
            disabled={selection.disabled}
            onChange={selection.onToggle}
            aria-label={`Select ${label}`}
            className="mt-1 shrink-0 cursor-pointer disabled:cursor-not-allowed"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-100">{label}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-semibold text-neutral-400">{segment.record_count.toLocaleString()} records · {segment.headers.length} headers</span>
              {segment.unmapped_headers.length > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-rose-600 bg-rose-50 dark:bg-rose-900/30">
                    <AlertCircle className="w-3 h-3" /> {segment.unmapped_headers.length} unmapped
                  </span>
                  <button
                    type="button"
                    onClick={() => onMapColumns(segment)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-violet-600 hover:bg-violet-700 text-white transition-colors cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" /> Map these columns
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-emerald-700 bg-emerald-50 dark:bg-emerald-900/30">
                  <CheckCircle2 className="w-3 h-3" /> fully mapped
                </span>
              )}
              {drainStatus === 'running' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-amber-700 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-300">
                  <Zap className="w-3 h-3 animate-pulse fill-amber-400 text-amber-500" /> Draining
                </span>
              )}
              {drainStatus === 'queued' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300">
                  <Clock3 className="w-3 h-3" /> Queued
                </span>
              )}
              {onParseRange && (
                <button
                  type="button"
                  onClick={() => { if (range) onParseRange(range); }}
                  disabled={!range || drainStatus !== undefined}
                  title={drainStatus ? 'This range already has a drain in progress' : range ? 'Drain this exact time range into _TRACEABILITY' : 'Timestamps overlap another structure or are unavailable'}
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Play className="w-3 h-3" /> Parse this range
                </button>
              )}
            </div>
          </div>
          {segment.new_headers_vs_previous.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wide mr-1">New vs previous:</span>
              {segment.new_headers_vs_previous.map(header => (
                <span key={header} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">{header}</span>
              ))}
            </div>
          )}
          {segment.unmapped_headers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wide mr-1">Unmapped:</span>
              {segment.unmapped_headers.map(header => (
                <span key={header} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300">{header}</span>
              ))}
            </div>
          )}
          <details className="mt-2 text-[10px] text-neutral-500 dark:text-neutral-400">
            <summary className="cursor-pointer font-semibold">Column order</summary>
            <ol className="mt-1 list-decimal space-y-0.5 pl-5 font-mono">
              {segment.headers.map((header, index) => (
                <li key={index}>{header || '(empty header)'}</li>
              ))}
            </ol>
          </details>
        </div>
      </div>
    </div>
  );
}

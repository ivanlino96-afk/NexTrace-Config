import { ReactNode } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { KpiTrend } from '../../domain/entities';

export type KpiAccent = 'sky' | 'slate' | 'emerald' | 'amber' | 'rose';

const KPI_ACCENT: Record<KpiAccent, string> = {
  sky:     'bg-sky-100 dark:bg-sky-900/40 text-sky-600 dark:text-sky-400',
  slate:   'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400',
  emerald: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400',
  amber:   'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400',
  rose:    'bg-red-100 dark:bg-red-900/40 text-red-500 dark:text-red-400',
};

export interface KpiCardProgress {
  pct: number;
  caption: string;
  barColorClass?: string;
}

export interface KpiCardProps {
  label: string;
  value: string;
  icon: ReactNode;
  accent?: KpiAccent;
  trend?: KpiTrend | null;
  caption?: string;
  progress?: KpiCardProgress;
  children?: ReactNode;
}

function TrendBadge({ trend }: { trend: KpiTrend }) {
  const colorClass =
    trend.direction === 'up'
      ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
      : trend.direction === 'down'
      ? 'bg-red-50 dark:bg-red-900/30 text-red-500 dark:text-red-400'
      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500';
  const Icon = trend.direction === 'up' ? TrendingUp : trend.direction === 'down' ? TrendingDown : Minus;
  return (
    <span className={`flex items-center gap-0.5 text-[10px] font-bold rounded-full px-1.5 py-0.5 leading-none shrink-0 ${colorClass}`}>
      <Icon className="w-2.5 h-2.5" />
      {trend.pctLabel}
    </span>
  );
}

export default function KpiCard({ label, value, icon, accent = 'sky', trend, caption, progress, children }: KpiCardProps) {
  const fallbackCaption = trend && caption === undefined && progress === undefined ? trend.caption : undefined;

  return (
    <div className="flex-1 min-w-0 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 shadow-sm px-4 py-5 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${KPI_ACCENT[accent]}`}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1">
            <p className="text-[11px] text-neutral-400 font-medium leading-tight">{label}</p>
            {trend && <TrendBadge trend={trend} />}
          </div>
          <p className="text-[22px] font-bold text-neutral-900 dark:text-neutral-100 tracking-tight leading-none mt-2 tabular-nums">
            {value}
          </p>
        </div>
      </div>

      {children ?? (progress ? (
        <div>
          <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${progress.barColorClass ?? 'bg-sky-600'}`}
              style={{ width: `${progress.pct}%` }}
            />
          </div>
          <p className="text-[10px] text-neutral-400 mt-1.5">{progress.caption}</p>
        </div>
      ) : (
        (caption ?? fallbackCaption) && <p className="text-[10px] text-neutral-400 mt-0.5">{caption ?? fallbackCaption}</p>
      ))}
    </div>
  );
}

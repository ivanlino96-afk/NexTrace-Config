import type { ServerCpuSample } from '../../domain/entities';

interface CpuChartProps {
  samples: ServerCpuSample[];
  sampledAt: string;
  compact?: boolean;
}

const HOUR_MS = 60 * 60 * 1000;
const CHART_WIDTH = 800;
const CHART_HEIGHT = 128;
const SERIES = [
  { field: 'host_percent', className: 'text-sky-600 dark:text-sky-400' },
  { field: 'sql_percent', className: 'text-slate-700 dark:text-slate-300' },
] as const;

export default function CpuChart({ samples, sampledAt, compact = false }: CpuChartProps) {
  const lastSample = samples.at(-1);
  if (!lastSample) return null;

  const end = Math.max(Date.parse(sampledAt), Date.parse(lastSample.sampled_at));
  const start = end - HOUR_MS;
  const visible = samples.filter(sample => Date.parse(sample.sampled_at) >= start);
  const chart = (
    <svg
      className={`block ${compact ? 'h-6' : 'h-32'} w-full overflow-visible text-slate-200 dark:text-slate-700`}
      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
      preserveAspectRatio="none"
      role={compact ? 'img' : undefined}
      aria-label={compact ? 'Server CPU usage over the last hour' : undefined}
    >
      {!compact && [0, CHART_HEIGHT / 2, CHART_HEIGHT].map(y => (
        <line key={y} x1={0} x2={CHART_WIDTH} y1={y} y2={y} stroke="currentColor" vectorEffect="non-scaling-stroke" />
      ))}
      {(compact ? SERIES.slice(0, 1) : SERIES).map(({ field, className }) => {
        const points = visible.map(sample => {
          const time = Date.parse(sample.sampled_at);
          return { time, x: (time - start) * CHART_WIDTH / HOUR_MS, y: CHART_HEIGHT * (1 - sample[field] / 100) };
        });
        const line = points.map((point, index) => {
          const sameSegment = index > 0 && point.time - points[index - 1].time <= 150_000;
          return `${sameSegment ? 'L' : 'M'} ${point.x} ${point.y}`;
        }).join(' ');
        const last = points.at(-1);
        return <g key={field} className={className}>
          <path d={line} fill="none" stroke="currentColor" strokeWidth={compact ? 1.5 : 2} vectorEffect="non-scaling-stroke" />
          {last && <path d={`M ${last.x} ${last.y} h 0.01`} stroke="currentColor" strokeWidth={compact ? 4 : 6} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        </g>;
      })}
    </svg>
  );

  if (compact) return chart;

  return (
    <div className="my-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2" aria-hidden="true">
      <div className="flex flex-col justify-between text-xs tabular-nums text-slate-600 dark:text-slate-400"><span>100%</span><span>50%</span><span>0%</span></div>
      {chart}
      <div className="col-start-2 mt-1 flex justify-between text-xs text-slate-600 dark:text-slate-400"><span>Hace 60 min</span><span>Hace 30 min</span><span>Última lectura</span></div>
    </div>
  );
}

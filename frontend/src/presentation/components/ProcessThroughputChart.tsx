import { useMemo, useState, type PointerEvent } from 'react';

import {
  buildThroughputLine, CHART_HEIGHT, CHART_WIDTH, findThroughputHit, type ThroughputHit,
} from '../viewmodels/processThroughputChart';
import { PROCESS_HISTORY_MS, type ProcessRateSeries } from '../viewmodels/useProcessMonitor';

interface ProcessThroughputChartProps {
  series: ProcessRateSeries[];
  now: number;
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const sampleTimeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const axisFormat = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const rateFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const countFormat = new Intl.NumberFormat();
const colors = [
  'text-sky-600 dark:text-sky-400',
  'text-indigo-700 dark:text-indigo-300',
  'text-cyan-700 dark:text-cyan-300',
  'text-slate-600 dark:text-slate-300',
];

function processLabel(series: ProcessRateSeries) {
  return [series.source, series.name, series.stationOp == null ? null : `OP ${series.stationOp}`, series.database].filter(Boolean).join(' · ');
}

export default function ProcessThroughputChart({ series, now }: ProcessThroughputChartProps) {
  const [selectedId, setSelectedId] = useState('');
  const [hit, setHit] = useState<ThroughputHit | null>(null);
  const start = now - PROCESS_HISTORY_MS;
  const visible = useMemo<ProcessRateSeries[]>(() => series.filter(item =>
    item.samples.some(sample => sample.at >= start && sample.at <= now && sample.rate !== null)
  ), [series, start, now]);
  const selected = visible.find(item => item.id === selectedId);
  const displayed = useMemo(() => selected ? [selected] : visible, [selected, visible]);
  const peak = displayed.reduce((max, item) => item.samples.reduce((current, sample) =>
    sample.at >= start && sample.at <= now ? Math.max(current, sample.rate ?? 0) : current, max
  ), 0);
  const step = 10 ** Math.floor(Math.log10(Math.max(peak, 1) / 4));
  const top = Math.max(4, Math.ceil(peak / (4 * step)) * 4 * step);
  const lines = useMemo(() => displayed.map(item =>
    buildThroughputLine(item, start, now, top, visible.indexOf(item) % colors.length)
  ), [displayed, start, now, top, visible]);
  const hitLine = lines.find(line => line.series.id === hit?.id);
  const hitPoint = hitLine?.points.find(point => point.sample.at === hit?.at);
  const stationIds = [...new Set(hitLine?.series.stations?.map(station => station.station_id))];
  const stationOps = [...new Set(hitLine?.series.stations?.flatMap(station => station.station_op === null ? [] : [station.station_op]))];
  const pointX = hitPoint ? hitPoint.x * 100 / CHART_WIDTH : 0;
  const pointY = hitPoint ? hitPoint.y * 100 / CHART_HEIGHT : 0;
  const focused = selected ?? (visible.length === 1 ? visible[0] : undefined);
  const latest = focused?.samples.filter(sample => sample.at >= start && sample.at <= now && sample.rate !== null).at(-1);
  const tickPositions = [0, 0.25, 0.5, 0.75, 1];

  const inspectPointer = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const nextHit = findThroughputHit(lines, { x: event.clientX - bounds.left, y: event.clientY - bounds.top }, bounds);
    setHit(previous => previous?.id === nextHit?.id && previous?.at === nextHit?.at ? previous : nextHit);
  };

  return (
    <section aria-labelledby="process-throughput-title" className="min-w-0 rounded-2xl border border-slate-200 p-4 dark:border-slate-700 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="process-throughput-title" className="text-base font-bold text-slate-900 dark:text-white">Transfer throughput</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Last 60 minutes · local time</p>
        </div>
        {visible.length > 1 && (
          <select
            aria-label="Chart process"
            value={selected?.id ?? ''}
            onChange={event => { setSelectedId(event.target.value); setHit(null); }}
            className="max-w-full truncate rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:max-w-60"
          >
            <option value="">All measured processes</option>
            {visible.map(item => <option key={item.id} value={item.id}>{processLabel(item)}</option>)}
          </select>
        )}
      </div>

      <p className="mb-1 mt-4 text-xs font-medium text-slate-600 dark:text-slate-300">Records/min</p>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden="true" className="flex flex-col justify-between text-right text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {tickPositions.map(fraction => <span key={fraction}>{axisFormat.format(top * (1 - fraction))}</span>)}
        </div>
        <div className="min-w-0 py-1.5">
          <div className="relative">
            <svg
            role="img"
            aria-label={`${displayed.length} process throughput series in records per minute over the past hour`}
            aria-describedby={hitPoint ? 'process-throughput-detail' : undefined}
            tabIndex={lines.length ? 0 : undefined}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              const line = hitLine ?? lines[0];
              if (!line) return;
              event.preventDefault();
              const index = hitPoint ? line.points.indexOf(hitPoint) + (event.key === 'ArrowLeft' ? -1 : 1) : line.points.length - 1;
              const point = line.points[Math.max(0, Math.min(index, line.points.length - 1))];
              if (point) setHit({ id: line.series.id, at: point.sample.at });
            }}
            onBlur={() => setHit(null)}
            onPointerMove={inspectPointer}
            onPointerDown={inspectPointer}
            onPointerLeave={event => { if (event.pointerType !== 'touch') setHit(null); }}
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            className="block h-56 w-full overflow-visible text-slate-200 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-slate-700 sm:h-72 lg:h-[min(44vh,27rem)]"
          >
            <g pointerEvents="none" stroke="currentColor">
              {tickPositions.map(fraction => (
                <line key={fraction} x1={0} x2={CHART_WIDTH} y1={CHART_HEIGHT * fraction} y2={CHART_HEIGHT * fraction} vectorEffect="non-scaling-stroke" />
              ))}
              {tickPositions.map(fraction => (
                <line key={fraction} x1={CHART_WIDTH * fraction} x2={CHART_WIDTH * fraction} y1={0} y2={CHART_HEIGHT} vectorEffect="non-scaling-stroke" strokeDasharray="3 4" />
              ))}
            </g>
            <rect width={CHART_WIDTH} height={CHART_HEIGHT} fill="transparent" />
            {lines.map(({ series: item, points, colorIndex }) => {
              const path = points.map(({ x, y, connected }) =>
                connected ? `L ${x} ${y}` : `M ${x} ${y} h 0.01 M ${x} ${y}`
              ).join(' ');
              return (
                <path
                  key={item.id}
                  d={path}
                  className={colors[colorIndex]}
                  stroke="currentColor"
                  strokeWidth={hitPoint && hitLine?.series.id === item.id ? 3 : 2}
                  opacity={hitPoint && hitLine?.series.id !== item.id ? 0.35 : 1}
                  strokeLinecap="round"
                  strokeDasharray={item.source === 'Drain' ? '5 3' : undefined}
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                  pointerEvents="none"
                />
              );
            })}
            {hitPoint && <line x1={hitPoint.x} x2={hitPoint.x} y1={0} y2={CHART_HEIGHT} stroke="currentColor" className="text-slate-400" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
          </svg>
          {hitPoint && hitLine && (
            <>
              <span aria-hidden="true" style={{ left: `${pointX}%`, top: `${pointY}%` }} className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-2 ring-white dark:ring-slate-900 ${colors[hitLine.colorIndex]}`} />
              <div
                id="process-throughput-detail"
                role="tooltip"
                style={{
                  left: `${pointX}%`,
                  transform: `translateX(-${pointX}%)`,
                  ...(pointY < 50 ? { top: `calc(${pointY}% + 12px)` } : { bottom: `calc(${100 - pointY}% + 12px)` }),
                }}
                className="pointer-events-none absolute z-10 w-full max-w-[17rem] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-600 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                <p className={`font-semibold ${colors[hitLine.colorIndex]}`}>{hitLine.series.source}{hitLine.series.stationOp != null && ` · OP ${hitLine.series.stationOp}`}</p>
                <p className="mt-0.5 break-words font-bold text-slate-900 dark:text-white">{hitLine.series.name}</p>
                {hitLine.series.database && <p className="mt-0.5 break-words">{hitLine.series.database}</p>}
                <p className="mt-2 flex flex-wrap justify-between gap-x-2 border-t border-slate-100 pt-2 tabular-nums dark:border-slate-700">
                  <time dateTime={new Date(hitPoint.sample.at).toISOString()}>{sampleTimeFormat.format(hitPoint.sample.at)}</time>
                  <strong className="text-slate-900 dark:text-white">{rateFormat.format(hitPoint.sample.rate)} records/min</strong>
                </p>
                {hitPoint.sample.drainTotals && (
                  <p className="mt-1.5">
                    {countFormat.format(hitPoint.sample.drainTotals.processed)} transferred · {countFormat.format(hitPoint.sample.drainTotals.errors)} errors · {countFormat.format(hitPoint.sample.drainTotals.remaining)} pending
                  </p>
                )}
                {stationOps.length > 0 && (
                  <p className="mt-1.5">OP {stationOps.slice(0, 5).join(', ')}{stationOps.length > 5 && ` +${stationOps.length - 5}`}</p>
                )}
                {stationIds.length > 0 && (
                  <p className="mt-1 break-words">Configured stations · {stationIds.slice(0, 3).join(', ')}{stationIds.length > 3 && ` +${stationIds.length - 3}`}</p>
                )}
              </div>
            </>
          )}
          {displayed.length === 0 && (
            <p className="pointer-events-none absolute inset-0 grid place-items-center text-center text-xs text-slate-500 dark:text-slate-400">No measured transfer activity in this hour.</p>
          )}
          </div>
        </div>
        <div aria-hidden="true" className="col-start-2 flex justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          {tickPositions.map((fraction, index) => {
            const at = start + fraction * PROCESS_HISTORY_MS;
            return <time key={fraction} className={index % 2 === 1 ? 'hidden sm:inline' : undefined} dateTime={new Date(at).toISOString()}>{timeFormat.format(at)}</time>;
          })}
        </div>
      </div>
      {latest?.rate != null && (
        <p className="mt-3 text-xs font-medium text-slate-700 dark:text-slate-200">
          {focused && processLabel(focused)} · {timeFormat.format(latest.at)} · {rateFormat.format(latest.rate)} records/min
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Record Pull counts completed loads per minute. Drains use the rate from recent batches.</p>
    </section>
  );
}

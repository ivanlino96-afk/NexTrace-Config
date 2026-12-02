import { Activity, AlertTriangle, Cpu, Database, HardDrive, MemoryStick, RefreshCw, Server } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ServerCpuSample } from '../../domain/entities';
import { SERVER_HEALTH_REFRESH_SECONDS, useServerHealthViewModel } from '../viewmodels/useServerHealthViewModel';

interface SpaceMeterProps {
  label: string;
  value: number | null;
  total: number | null;
  available?: boolean;
  warnWhenFull?: boolean;
}

interface CpuChartProps {
  samples: ServerCpuSample[];
  sampledAt: string;
}

const PANEL = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900';
const DETAIL = 'text-sm leading-5 text-slate-600 dark:text-slate-400';
const UNAVAILABLE = 'Sin datos disponibles.';
const NUMBER = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
const CLOCK = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const HALF_HOUR_MS = 30 * 60 * 1000;
const CHART_WIDTH = 800;
const CHART_HEIGHT = 128;

export default function ServerHealthView() {
  const { snapshot, latency, loading, error, refresh, latestCpu, cpuSustained } = useServerHealthViewModel();
  const memory = snapshot?.memory;
  const activity = snapshot?.activity;
  const usedRamBytes = memory ? (memory.total_kb - memory.available_kb) * 1024 : null;
  const lowMemory = memory && (memory.sql_memory_low || (memory.grants_pending ?? 0) > 0);
  const sqlConnected = snapshot?.mode === 'sqlserver';

  return (
    <section aria-label="Rendimiento de SQL Server" className="space-y-5">
      <div className={`${PANEL} flex flex-wrap items-center justify-between gap-4`}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="shrink-0 rounded-xl bg-slate-100 p-2.5 text-[#0B192C] dark:bg-slate-800 dark:text-slate-100">
            <Server className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="break-words text-base font-bold text-slate-900 dark:text-slate-50">
              {sqlConnected ? snapshot.server || 'SQL Server' : 'SQL Server'}
            </p>
            <p className={`${DETAIL} break-words`}>
              {sqlConnected ? <>Base activa <strong>{snapshot.database}</strong>{snapshot.version && ` · Versión ${snapshot.version}`}</>
                : snapshot?.mode === 'simulation' ? 'Modo simulación (SQLite)' : 'Conexión activa de NexTrace'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className={DETAIL}>
            {snapshot && <p>Última lectura <time dateTime={snapshot.sampled_at}>{formatTime(snapshot.sampled_at)}</time></p>}
            <p>Actualiza cada {SERVER_HEALTH_REFRESH_SECONDS} s con la pestaña visible</p>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="flex cursor-pointer items-center gap-2 rounded-full bg-[#0B192C] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-wait disabled:opacity-60 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
            Actualizar
          </button>
        </div>
      </div>

      {loading && !snapshot && <p className={PANEL} role="status">Consultando métricas de SQL Server…</p>}
      {error && (
        <div className={`${PANEL} border-amber-200 text-sm text-amber-900 dark:border-amber-900 dark:text-amber-200`} role="status">
          {snapshot ? 'Falló la actualización. Se muestra la última lectura. ' : 'No se pudieron cargar las métricas. '}{error}
        </div>
      )}
      {snapshot?.mode === 'simulation' && (
        <p className={`${PANEL} ${DETAIL}`}>Las métricas estarán disponibles cuando NexTrace se conecte a SQL Server.</p>
      )}
      {sqlConnected && (
        <>
          {snapshot.performance_permission && (
            <Notice>
              Para consultar todas las métricas, la cuenta de conexión a SQL Server requiere <code className="font-semibold">{snapshot.performance_permission}</code>.
            </Notice>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <article className={`${PANEL} lg:col-span-2`}>
              <PanelTitle icon={<Cpu />} title="Uso de CPU" />
              {latestCpu && snapshot.cpu ? (
                <>
                  <div className="mt-4 flex flex-wrap gap-x-7 gap-y-3">
                    <CpuReading color="bg-sky-600 dark:bg-sky-400" label="Servidor" value={latestCpu.host_percent} />
                    <CpuReading color="bg-slate-700 dark:bg-slate-300" label="Instancia SQL" value={latestCpu.sql_percent} />
                  </div>
                  <CpuChart samples={snapshot.cpu} sampledAt={snapshot.sampled_at} />
                  <p className={DETAIL}>Última muestra de CPU <time dateTime={latestCpu.sampled_at}>{formatTime(latestCpu.sampled_at)}</time></p>
                  {cpuSustained && <Notice>CPU del servidor ≥85% en tres muestras recientes. Si la instancia SQL explica gran parte de la carga, revisa las consultas con más CPU.</Notice>}
                </>
              ) : <p className={`mt-4 ${DETAIL}`}>{UNAVAILABLE}</p>}
            </article>

            <article className={PANEL}>
              <PanelTitle icon={<MemoryStick />} title="Memoria RAM" />
              {memory ? (
                <div className="mt-4 space-y-4">
                  <SpaceMeter label="RAM del servidor en uso" value={usedRamBytes} total={memory.total_kb * 1024} />
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
                    <dt className={DETAIL}>RAM disponible</dt>
                    <dd className="font-bold tabular-nums">{formatBytes(memory.available_kb * 1024)}</dd>
                    <dt className={DETAIL}>RAM de la instancia SQL</dt>
                    <dd className="font-bold tabular-nums">{formatBytes(memory.sql_used_kb * 1024)}</dd>
                    <dt className={DETAIL}>Consultas esperando memoria</dt>
                    <dd className="font-bold tabular-nums">{memory.grants_pending ?? '—'}</dd>
                  </dl>
                  {lowMemory && <Notice>Señal de presión de memoria. Revisa si persisten las esperas <code>RESOURCE_SEMAPHORE</code>.</Notice>}
                </div>
              ) : <p className={`mt-4 ${DETAIL}`}>{UNAVAILABLE}</p>}
            </article>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <article className={PANEL}>
              <PanelTitle icon={<Database />} title="Espacio de la base activa" />
              <div className="mt-4 space-y-4">
                <SpaceMeter label="Datos utilizados" value={snapshot.data_space?.data_used_bytes ?? null} total={snapshot.data_space?.data_total_bytes ?? null} />
                <SpaceMeter label="Log de transacciones utilizado" value={snapshot.log_space?.used_bytes ?? null} total={snapshot.log_space?.total_bytes ?? null} warnWhenFull />
                {snapshot.log_reuse_wait && <p className={DETAIL}>Espera para reutilizar el log <code className="ml-1 break-all font-semibold">{snapshot.log_reuse_wait}</code></p>}
                <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <h3 className="text-sm font-bold">Espacio libre en discos de la base</h3>
                  {snapshot.volumes
                    ? snapshot.volumes.map(volume => <div key={volume.mount}><SpaceMeter label={volume.mount} value={volume.available_bytes} total={volume.total_bytes} available /></div>)
                    : <p className={DETAIL}>{UNAVAILABLE}</p>}
                </div>
                <p className={DETAIL}>Si el log crece, revisa su espera de reutilización y el espacio libre del disco.</p>
              </div>
            </article>

            <article className={PANEL}>
              <PanelTitle icon={<HardDrive />} title="Latencia de discos (I/O)" />
              {!snapshot.io ? <p className={`mt-4 ${DETAIL}`}>{UNAVAILABLE}</p> : (
                <>
                  <p className={`mt-3 ${DETAIL}`}>
                    {latency ? `Promedio por operación en los últimos ${NUMBER.format(latency.intervalSeconds)} s.`
                      : 'Se necesitan dos lecturas consecutivas para calcular la latencia.'}
                  </p>
                  <table className="mt-3 w-full text-left text-sm">
                    <thead className="text-slate-600 dark:text-slate-400">
                      <tr><th scope="col" className="pb-2 font-medium">Archivos</th><th scope="col" className="pb-2 text-right font-medium">Lectura</th><th scope="col" className="pb-2 text-right font-medium">Escritura</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                      <tr><th scope="row" className="py-2 font-bold">Datos</th><td className="text-right">{formatLatency(latency?.data?.readMs)}</td><td className="text-right">{formatLatency(latency?.data?.writeMs)}</td></tr>
                      <tr><th scope="row" className="py-2 font-bold">Log</th><td className="text-right">{formatLatency(latency?.log?.readMs)}</td><td className="text-right">{formatLatency(latency?.log?.writeMs)}</td></tr>
                    </tbody>
                  </table>
                  <p className={`mt-2 ${DETAIL}`}>«—» indica que faltan muestras comparables u operaciones en el intervalo.</p>
                  <p className={`mt-3 ${DETAIL}`}>Si la latencia supera 15 ms de forma sostenida, revisa el almacenamiento. <code>PAGEIOLATCH</code> orienta a lecturas y <code>WRITELOG</code> a escrituras del log.</p>
                </>
              )}
            </article>
          </div>

          <article className={PANEL}>
            <PanelTitle icon={<Activity />} title="Actividad y bloqueos de la base activa" />
            {!activity ? <p className={`mt-4 ${DETAIL}`}>{UNAVAILABLE}</p> : (
              <>
                <p className={`mt-3 ${DETAIL}`}>
                  <strong>{activity.active_count}</strong> solicitudes en curso · <strong className={activity.blocked_count > 0 ? 'text-amber-800 dark:text-amber-300' : ''}>{activity.blocked_count}</strong> bloqueadas por otra sesión
                </p>
                {activity.requests.length > 0 && (
                  <>
                    <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Solicitudes activas de SQL Server">
                      <table className="w-full whitespace-nowrap text-left text-sm">
                        <thead className="text-slate-600 dark:text-slate-400">
                          <tr>{['Sesión', 'Comando', 'Bloqueador', 'Espera actual', 'Tiempo de espera', 'Duración', 'Tiempo de CPU'].map(label => <th key={label} scope="col" className="py-2 pr-4 font-medium">{label}</th>)}</tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                          {activity.requests.map(request => (
                            <tr key={`${request.session_id}-${request.request_id}`}>
                              <th scope="row" className="py-2 pr-4 font-bold">{request.session_id}</th>
                              <td className="pr-4">{request.command}</td>
                              <td className="pr-4">{request.blocking_session_id > 0 ? request.blocking_session_id : '—'}</td>
                              <td className="pr-4"><code>{request.wait_type ?? '—'}</code></td>
                              <td className="pr-4">{request.wait_type ? formatDuration(request.wait_ms) : '—'}</td>
                              <td className="pr-4">{formatDuration(request.elapsed_ms)}</td>
                              <td>{formatDuration(request.cpu_ms)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className={`mt-3 ${DETAIL}`}>
                      {activity.active_count > activity.requests.length && `Se muestran ${activity.requests.length} solicitudes, con prioridad a las bloqueadas. `}
                      Si un bloqueo persiste, revisa la transacción de la sesión bloqueadora. Busca esperas <code>LCK_M_*</code>.
                    </p>
                  </>
                )}
              </>
            )}
          </article>
        </>
      )}
    </section>
  );
}

function PanelTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <h2 className="flex items-center gap-2.5 text-base font-bold text-slate-900 dark:text-slate-50">
      <span className="text-sky-600 [&>svg]:h-5 [&>svg]:w-5 dark:text-sky-400" aria-hidden="true">{icon}</span>
      {title}
    </h2>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

function SpaceMeter({ label, value, total, available = false, warnWhenFull = false }: SpaceMeterProps) {
  const percent = value !== null && total !== null && total > 0 ? Math.max(0, Math.min(100, value * 100 / total)) : null;
  const warning = percent !== null && available && percent < 10 ? 'Poco espacio libre'
    : percent !== null && warnWhenFull && percent >= 90 ? 'Uso alto' : null;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span className="break-words font-semibold">{label}</span>
        <span className="tabular-nums text-slate-600 dark:text-slate-400">
          {value === null && total === null ? 'Sin datos' : <>{formatBytes(value)} de {formatBytes(total)}{percent !== null && ` · ${NUMBER.format(percent)}%`}</>}
          {warning && <span className="ml-2 font-semibold text-amber-800 dark:text-amber-300">{warning}</span>}
        </span>
      </div>
      {percent !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
          <div className={`h-full rounded-full ${warning ? 'bg-amber-500' : 'bg-sky-600 dark:bg-sky-500'}`} style={{ width: `${percent}%` }} />
        </div>
      )}
    </div>
  );
}

function CpuReading({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div>
      <p className={`flex items-center gap-1.5 ${DETAIL}`}><span className={`h-2 w-2 rounded-full ${color}`} aria-hidden="true" />{label}</p>
      <p className="mt-0.5 text-3xl font-black tracking-tight tabular-nums text-[#0B192C] dark:text-slate-50">{value}%</p>
    </div>
  );
}

function CpuChart({ samples, sampledAt }: CpuChartProps) {
  const end = Math.max(Date.parse(sampledAt), Date.parse(samples[samples.length - 1].sampled_at));
  const start = end - 2 * HALF_HOUR_MS;
  const visible = samples.filter(sample => Date.parse(sample.sampled_at) >= start);
  const series = [
    { field: 'host_percent', className: 'text-sky-600 dark:text-sky-400' },
    { field: 'sql_percent', className: 'text-slate-700 dark:text-slate-300' },
  ] as const;
  return (
    <div className="my-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2" aria-hidden="true">
      <div className="flex flex-col justify-between text-xs tabular-nums text-slate-600 dark:text-slate-400"><span>100%</span><span>50%</span><span>0%</span></div>
      <svg className="block h-32 w-full overflow-visible text-slate-200 dark:text-slate-700" viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none">
        {[0, CHART_HEIGHT / 2, CHART_HEIGHT].map(y => (
          <line key={y} x1={0} x2={CHART_WIDTH} y1={y} y2={y} stroke="currentColor" vectorEffect="non-scaling-stroke" />
        ))}
        {series.map(({ field, className }) => {
          const points = visible.map(sample => {
            const time = Date.parse(sample.sampled_at);
            return { time, x: (time - start) * CHART_WIDTH / (end - start), y: CHART_HEIGHT * (1 - sample[field] / 100) };
          });
          const line = points.map((point, index) => {
            const sameSegment = index > 0 && point.time - points[index - 1].time <= 150_000;
            return `${sameSegment ? 'L' : 'M'} ${point.x} ${point.y}`;
          }).join(' ');
          const last = points.at(-1);
          return <g key={field} className={className}>
            <path d={line} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            {last && <path d={`M ${last.x} ${last.y} h 0.01`} stroke="currentColor" strokeWidth={6} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          </g>;
        })}
      </svg>
      <div className="col-start-2 mt-1 flex justify-between text-xs text-slate-600 dark:text-slate-400"><span>Hace 60 min</span><span>Hace 30 min</span><span>Última lectura</span></div>
    </div>
  );
}

function formatTime(iso: string) {
  return CLOCK.format(new Date(iso));
}

function formatBytes(value: number | null) {
  if (value === null) return '—';
  const gib = 1024 ** 3;
  return value >= gib ? `${NUMBER.format(value / gib)} GiB` : `${NUMBER.format(value / 1024 ** 2)} MiB`;
}

function formatLatency(value: number | null | undefined) {
  return value == null ? '—' : <span className={value > 15 ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}>{NUMBER.format(value)} ms</span>;
}

function formatDuration(ms: number) {
  return ms >= 1000 ? `${NUMBER.format(ms / 1000)} s` : `${NUMBER.format(ms)} ms`;
}

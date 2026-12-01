import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle, CheckCircle2, Loader2, Minus, Play, RefreshCw, RotateCcw, Skull, StopCircle, Terminal, Wrench, XCircle,
} from 'lucide-react';
import type { DrainSession } from '../viewmodels/useDrainManager';
import { ERROR_CATALOG_MAP } from '../../domain/traceErrorCatalog';

const FORCE_KILL_AFTER_MS = 30_000;

interface DrainProgressModalProps {
  session: DrainSession | null;
  jobName: string;
  togglingJob: boolean;
  onMinimize: () => void;
  onStop: () => void;
  onForceKill: () => void;
  onDismiss: () => void;
  onReenableJob: () => void;
  onFixError: (stationOp: number, errorCode: number) => void;
  onRefreshLiveStats: () => void;
}

// true si "Stopping…" lleva colgado ≥30s (cancel normal solo revisa la bandera ENTRE
// lotes — si el EXEC del lote actual está colgado nunca la ve) — habilita Force kill.
function useForceKillReady(stopRequestedAt: number | undefined): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!stopRequestedAt) { setReady(false); return; }
    const elapsed = Date.now() - stopRequestedAt;
    if (elapsed >= FORCE_KILL_AFTER_MS) { setReady(true); return; }
    setReady(false);
    const id = setTimeout(() => setReady(true), FORCE_KILL_AFTER_MS - elapsed);
    return () => clearTimeout(id);
  }, [stopRequestedAt]);
  return ready;
}

function pctFor(session: DrainSession): number {
  if (session.phase !== 'running') return 100;
  if (!session.initialRemaining) return 0;
  return Math.min(100, Math.round(((session.initialRemaining - session.remaining) / session.initialRemaining) * 100));
}

// runId = `${op}_${Date.now()}` (ver useDrainManager.beginDrain) — reutilizamos ese
// timestamp en vez de agregar un campo nuevo, y funciona igual para drenados
// redescubiertos tras un reload (pollActiveDrains), cuyo runId es el mismo de origen.
function startedAtFromRunId(runId: string): number | null {
  const idx = runId.indexOf('_');
  if (idx === -1) return null;
  const ts = Number(runId.slice(idx + 1));
  return Number.isFinite(ts) ? ts : null;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

// Fuerza un re-render cada segundo mientras corre el drenado, para que el tiempo
// transcurrido y el promedio avancen en vivo sin depender de un nuevo evento SSE.
function useLiveTick(active: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
}

// Popup completo de un drenado en curso/terminado. "Minimize" lo colapsa a un
// indicador junto al FAB (ver DrainTray) sin interrumpir el proceso en el backend.
export default function DrainProgressModal({
  session, jobName, togglingJob, onMinimize, onStop, onForceKill, onDismiss, onReenableJob, onFixError, onRefreshLiveStats,
}: DrainProgressModalProps) {
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = () => {
    setRefreshing(true);
    onRefreshLiveStats();
    setTimeout(() => setRefreshing(false), 700);
  };
  const isOpen = session !== null;
  const running = session?.phase === 'running';
  const pct = session ? pctFor(session) : 0;
  const forceKillReady = useForceKillReady(session?.stopping ? session.stopRequestedAt : undefined);
  useLiveTick(running);

  const startedAt = session ? startedAtFromRunId(session.runId) : null;
  const elapsedMs = startedAt ? Date.now() - startedAt : 0;
  const ratePerMin = session && startedAt && elapsedMs > 2000
    ? (session.processed + session.errors) / (elapsedMs / 60000)
    : null;
  const etaMs = session && ratePerMin && ratePerMin > 0
    ? (session.remaining / ratePerMin) * 60000
    : null;

  return (
    <AnimatePresence>
      {isOpen && session && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-md"
          onClick={(e) => { if (e.target === e.currentTarget) onMinimize(); }}
        >
          <motion.div
            layoutId={`drain-${session.runId}`}
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="w-full max-w-110 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-black/6 dark:border-white/6"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
                  <Terminal className="w-5 h-5 text-sky-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">
                    Drain Station — _TA_PARSE_RESULTS_NHC
                  </p>
                  <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white truncate">
                    {session.stationName || `OP ${session.stationOp}`}
                  </h3>
                </div>
              </div>
              <button
                onClick={onMinimize}
                title="Minimize"
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl p-2 transition-all active:scale-95 shrink-0"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-5 flex flex-col gap-4">
              {running ? (
                <>
                  <div className="flex flex-col items-center gap-3 py-1">
                    <div className="relative w-11 h-11">
                      <div className="absolute inset-0 rounded-full border-4 border-sky-100 dark:border-sky-900/30" />
                      <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-sky-600 animate-spin" />
                      <div className="absolute inset-2 rounded-full bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center">
                        <Terminal className="w-4 h-4 text-sky-600" />
                      </div>
                    </div>
                    <p className="text-sm font-black tracking-tight text-slate-900 dark:text-white">Draining station…</p>
                    {startedAt && (
                      <p className="text-[10px] text-slate-400 font-semibold -mt-1">
                        {formatElapsed(elapsedMs)} running
                        {ratePerMin !== null && ` · ${Math.round(ratePerMin).toLocaleString()} rec/min avg`}
                        {etaMs !== null && ` · ETA ${formatElapsed(etaMs)}`}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <motion.div className="h-full bg-sky-600" animate={{ width: `${pct}%` }} transition={{ duration: 0.3 }} />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1.5 text-center font-semibold">{pct}%</p>
                  </div>
                </>
              ) : (
                <div className={`flex items-center gap-2.5 rounded-2xl px-4 py-3.5 border ${
                  session.phase === 'error'
                    ? 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-700/30'
                    : session.phase === 'cancelled' || session.phase === 'stalled'
                    ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-700/30'
                    : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-700/30'
                }`}>
                  {session.phase === 'error'
                    ? <XCircle className="w-4 h-4 shrink-0 text-rose-500" />
                    : session.phase === 'cancelled' || session.phase === 'stalled'
                    ? <StopCircle className="w-4 h-4 shrink-0 text-amber-500" />
                    : <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />}
                  <p className="text-xs font-semibold">
                    {session.phase === 'error'
                      ? `Error: ${session.errorMsg ?? 'unknown'}`
                      : session.phase === 'cancelled'
                      ? 'Drain stopped by user'
                      : session.phase === 'stalled'
                      ? 'Drain stopped — no progress after several retries with backoff'
                      : 'Station fully drained'}
                  </p>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Station status</p>
                  {running && (
                    <button
                      onClick={handleRefresh}
                      title="Refresh With Error / Remaining now, instead of waiting for the next batch"
                      className="flex items-center gap-1 text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-800/40 rounded-2xl p-3 text-center">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-emerald-600 mb-1">To Traceability</p>
                    <p className="font-mono text-xl font-black text-emerald-700 dark:text-emerald-400 leading-none tabular-nums">
                      {session.processed.toLocaleString()}
                    </p>
                  </div>
                  <div className="bg-rose-50 dark:bg-rose-900/10 border border-rose-100 dark:border-rose-800/40 rounded-2xl p-3 text-center">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-rose-500 mb-1">With Error</p>
                    <p className="font-mono text-xl font-black text-rose-600 dark:text-rose-400 leading-none tabular-nums">
                      {session.errors.toLocaleString()}
                    </p>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50 rounded-2xl p-3 text-center">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">Remaining</p>
                    <p className="font-mono text-xl font-black text-slate-900 dark:text-white leading-none tabular-nums">
                      {session.remaining.toLocaleString()}
                    </p>
                  </div>
                </div>
                {session.errors > 0 && (
                  <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
                    Rows with error were left untouched in <span className="font-mono">TA_BUFFER_TABLE</span>, flagged with their error code — fix them in Mapping Audit, not lost.
                  </p>
                )}
              </div>

              {session.errorBreakdown.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2">
                    <AlertTriangle className="w-3 h-3 text-rose-500" />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      Live error breakdown — this station
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 dark:border-slate-700/50 overflow-hidden">
                    {session.errorBreakdown.map((e, i) => {
                      const entry = ERROR_CATALOG_MAP.get(e.code);
                      return (
                        <div
                          key={e.code}
                          className={`flex items-center gap-3 px-3.5 py-2.5 ${i > 0 ? 'border-t border-slate-100 dark:border-slate-800' : ''}`}
                        >
                          <span className="font-mono text-[10px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-900/20 rounded-full px-2 py-0.5 shrink-0">
                            {e.code}
                          </span>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate flex-1">
                            {entry?.condition ?? 'Unknown error'}
                          </p>
                          <span className="font-mono text-xs font-black text-slate-900 dark:text-white tabular-nums shrink-0">
                            {e.count.toLocaleString()}
                          </span>
                          <button
                            onClick={() => onFixError(session.stationOp, e.code)}
                            title="Open the Fix Error Wizard for this error — the drain keeps running"
                            className="flex items-center gap-1 bg-sky-50 hover:bg-sky-100 dark:bg-sky-900/20 dark:hover:bg-sky-900/40 text-sky-700 dark:text-sky-400 rounded-full px-2.5 py-1 text-[10px] font-bold transition-all active:scale-95 shrink-0"
                          >
                            <Wrench className="w-3 h-3" />
                            Fix now
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
                    If one code dominates, it's likely a systemic issue (e.g. a mapping gap) — Stop now and fix it in Mapping Audit instead of draining into it.
                  </p>
                </div>
              )}

              {!running && (
                <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-700/50 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Re-enable production job?</p>
                    <p className="text-[10px] text-slate-400 mt-0.5 font-mono truncate">{jobName}</p>
                  </div>
                  <button
                    onClick={onReenableJob}
                    disabled={togglingJob}
                    className="flex items-center gap-1.5 bg-[#0B192C] hover:bg-slate-800 text-white rounded-full px-4 py-2 text-xs font-bold transition-all active:scale-95 shadow-sm disabled:opacity-50 shrink-0"
                  >
                    {togglingJob ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    Re-enable
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-100 dark:border-slate-800">
              {running ? (
                <>
                  {session.stopping && forceKillReady && (
                    <button
                      onClick={onForceKill}
                      title="Aborts the in-flight SQL batch (SQLCancel). Already-committed rows are kept; the rest stays pending for the next drain."
                      className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-sm"
                    >
                      <Skull className="w-3.5 h-3.5" />
                      Force kill
                    </button>
                  )}
                  <button
                    onClick={onStop}
                    disabled={session.stopping}
                    className="flex items-center gap-1.5 border border-rose-200 dark:border-rose-800/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/10 rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
                  >
                    {session.stopping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <StopCircle className="w-3.5 h-3.5" />}
                    {session.stopping ? 'Stopping…' : 'Stop'}
                  </button>
                </>
              ) : (
                <button
                  onClick={onDismiss}
                  className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Dismiss
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

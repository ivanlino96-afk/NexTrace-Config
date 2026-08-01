import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, FlaskConical, Loader2, Play, RotateCcw,
  CheckCircle2, XCircle, Database, MapPin, Filter, Clock,
  WifiOff, AlertTriangle,
} from 'lucide-react';
import { SpDebugResult } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';

interface Props {
  onClose: () => void;
}

type Phase = 'input' | 'running' | 'results' | 'error';

const TIMEOUT_MS = 60_000;

const RUNNING_STATUSES = [
  { at: 0,  label: 'Conectando con SQL Server…' },
  { at: 3,  label: 'Ejecutando stored procedure…' },
  { at: 10, label: 'Procesando registros…' },
  { at: 25, label: 'Aún ejecutando, puede tardar…' },
  { at: 45, label: 'Finalizando, tiempo agotándose…' },
] as const;

const FIELD_LABELS: Record<string, string> = {
  DB_Table: 'DB Table', NumRecords: 'Num Records', LastRecID: 'Last Rec ID',
  isStatus: 'isStatus', isNameData: 'isNameData', Enabled: 'Enabled',
  DataFunctions: 'Data Functions', useModel: 'useModel',
  isExternal: 'isExternal', Username: 'Username', Password: 'Password',
};

function getRunningStatus(s: number): string {
  let label: string = RUNNING_STATUSES[0].label;
  for (const step of RUNNING_STATUSES) {
    if (s >= step.at) label = step.label;
    else break;
  }
  return label;
}

function fmtTime(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function SpRecordPullTestModal({ onClose }: Props) {
  const [phase, setPhase]       = React.useState<Phase>('input');
  const [groupId, setGroupId]   = React.useState('');
  const [debug, setDebug]       = React.useState<1 | 0>(1);
  const [results, setResults]   = React.useState<SpDebugResult | null>(null);
  const [runError, setRunError] = React.useState<string | null>(null);
  const [elapsed, setElapsed]   = React.useState(0);

  const abortRef   = React.useRef<AbortController | null>(null);
  const timerRef   = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      timerRef.current && clearInterval(timerRef.current);
      timeoutRef.current && clearTimeout(timeoutRef.current);
      abortRef.current?.abort('unmount');
    };
  }, []);

  const canRun = groupId.trim() !== '' && !isNaN(Number(groupId)) && Number(groupId) > 0;

  const stopTimers = () => {
    if (timerRef.current)   { clearInterval(timerRef.current);  timerRef.current = null; }
    if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
  };

  const handleRun = async () => {
    if (!canRun) return;

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setPhase('running');
    setElapsed(0);
    setResults(null);
    setRunError(null);

    timerRef.current = setInterval(() => setElapsed(s => s + 1), 1_000);
    timeoutRef.current = setTimeout(() => ctrl.abort('timeout'), TIMEOUT_MS);

    try {
      const data = await ApiService.testRecordPullGroup(Number(groupId), ctrl.signal, debug);
      stopTimers();
      setResults(data);
      setPhase('results');
    } catch (err: unknown) {
      stopTimers();
      const aborted = ctrl.signal.aborted;
      const reason  = ctrl.signal.reason as string | undefined;
      if (reason === 'timeout') {
        setRunError('Tiempo de espera agotado (60s). El SP tardó demasiado. Verifica la conexión o el ID del grupo.');
      } else if (aborted) {
        setRunError('La ejecución fue cancelada por el usuario.');
      } else if (err instanceof TypeError) {
        setRunError('No se pudo conectar con el servidor. Verifica que el backend esté activo.');
      } else {
        setRunError((err as Error).message ?? 'Error desconocido al ejecutar el SP.');
      }
      setPhase('error');
    }
  };

  const handleCancel = () => abortRef.current?.abort('user');

  const handleReset = () => {
    setPhase('input');
    setResults(null);
    setRunError(null);
    setElapsed(0);
  };

  const summaryRs = results?.result_sets.slice().reverse().find(rs => rs.columns.includes('MSG')) ?? null;
  const configRs  = results?.result_sets[0] ?? null;
  const stationsRs = results?.result_sets[1] ?? null;
  const whereRs   = results?.result_sets[2] ?? null;

  const errorRaw   = summaryRs?.rows[0]?.['error'] ?? null;
  const isSuccess  = errorRaw !== null
    ? errorRaw === '0' || errorRaw.toLowerCase() === 'false'
    : null;
  const summaryMsg = summaryRs?.rows[0]?.['MSG'] ?? null;
  const runtimeSec = summaryRs?.rows[0]?.['runtime_seconds'] ?? null;

  const stationChips = React.useMemo(() => {
    const raw = stationsRs?.rows[0]?.['Stations'] ?? '';
    return raw ? raw.split(',').map(s => s.trim()).filter(Boolean) : [];
  }, [stationsRs]);

  const whereText   = whereRs ? (whereRs.rows[0]?.[whereRs.columns[0]] ?? '') : '';
  const progressPct = Math.min(95, (elapsed / 60) * 100);
  const currentStatus = getRunningStatus(elapsed);

  const errorIcon = runError?.includes('60s') || runError?.includes('Tiempo')
    ? <Clock className="w-8 h-8 text-rose-500" />
    : runError?.includes('conectar') || runError?.includes('servidor')
      ? <WifiOff className="w-8 h-8 text-rose-500" />
      : runError?.includes('cancelada')
        ? <AlertTriangle className="w-8 h-8 text-amber-500" />
        : <XCircle className="w-8 h-8 text-rose-500" />;

  const errorTitle = runError?.includes('60s') || runError?.includes('Tiempo')
    ? 'Tiempo de espera agotado'
    : runError?.includes('cancelada')
      ? 'Ejecución cancelada'
      : runError?.includes('conectar')
        ? 'Sin conexión al servidor'
        : 'Error al ejecutar el SP';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && phase !== 'running' && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-xl overflow-hidden flex flex-col"
        style={{ maxHeight: '90vh' }}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-black flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Stored Procedure · Test</p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">
                sp_Pre_Proc_Pull_Recs_By_RecID
              </h2>
            </div>
          </div>
          <button
            onClick={phase !== 'running' ? onClose : undefined}
            disabled={phase === 'running'}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="overflow-y-auto flex-1">
          <AnimatePresence mode="wait">

            {/* Input */}
            {phase === 'input' && (
              <motion.div
                key="input"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="px-6 py-5 space-y-6"
              >
                {/* RecordPullGroupsID */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    @Input_RecordPullGroupsID
                    <span className="ml-1.5 font-normal normal-case text-slate-400">INT · requerido</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={groupId}
                    onChange={e => setGroupId(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && canRun && handleRun()}
                    placeholder="Ej: 3"
                    autoFocus
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all"
                  />
                  <p className="text-[10px] text-slate-400 font-semibold">
                    ID de la tabla <span className="font-mono">RecordPullGroups</span> que referencia la configuración a probar.
                  </p>
                </div>

                {/* Input_Debug */}
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    @Input_Debug
                    <span className="ml-1.5 font-normal normal-case text-slate-400">BIT</span>
                  </label>
                  <div className="flex gap-2">
                    {([1, 0] as const).map(val => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setDebug(val)}
                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          debug === val
                            ? val === 1
                              ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400'
                              : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400'
                            : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className={`w-3 h-3 rounded-full border-2 flex items-center justify-center transition-all ${
                          debug === val
                            ? val === 1 ? 'border-emerald-500 bg-emerald-500' : 'border-rose-500 bg-rose-500'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}>
                          {debug === val && <div className="w-1 h-1 rounded-full bg-white" />}
                        </div>
                        {val === 1 ? '1 — Debug ON (default)' : '0 — Debug OFF'}
                      </button>
                    ))}
                  </div>
                  <AnimatePresence>
                    {debug === 0 && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 mt-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 leading-relaxed">
                            Con <span className="font-mono font-bold">Debug=0</span> el SP ejecutará <span className="font-bold">inserciones reales</span> en la base de datos.
                          </p>
                        </div>
                      </motion.div>
                    )}
                    {debug === 1 && (
                      <motion.p
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="text-[10px] text-slate-400 font-semibold"
                      >
                        Con <span className="font-mono text-slate-600 dark:text-slate-300">Debug=1</span> el SP muestra los result sets pero{' '}
                        <span className="font-bold text-slate-600 dark:text-slate-300">no inserta registros</span>.
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}

            {/* Running */}
            {phase === 'running' && (
              <motion.div
                key="running"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="px-6 py-8 flex flex-col items-center gap-6"
              >
                <motion.div
                  animate={{ scale: [1, 1.07, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-16 h-16 rounded-3xl bg-black flex items-center justify-center shadow-lg"
                >
                  <FlaskConical className="w-8 h-8 text-white" />
                </motion.div>

                <div className="text-center space-y-1.5 w-full">
                  <AnimatePresence mode="wait">
                    <motion.p
                      key={currentStatus}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.2 }}
                      className="text-sm font-bold text-slate-900 dark:text-slate-100"
                    >
                      {currentStatus}
                    </motion.p>
                  </AnimatePresence>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    Group ID{' '}
                    <span className="font-mono text-slate-600 dark:text-slate-300">{groupId}</span>
                    {' · '}Debug{' '}
                    <span className="font-mono text-slate-600 dark:text-slate-300">{debug}</span>
                  </p>
                </div>

                {/* Progress bar + timer */}
                <div className="w-full space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-black transition-all duration-1000 ease-linear"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-400">
                    <span>{fmtTime(elapsed)}</span>
                    <span>límite 1:00</span>
                  </div>
                </div>

                {/* Live log */}
                <div className="w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-2">
                    <Loader2 className="w-3 h-3 text-emerald-400 animate-spin" />
                    <span className="text-[9px] font-mono text-slate-500 flex-1">NexTrace · SQL Server</span>
                    <span className="text-[9px] font-mono text-slate-600">{fmtTime(elapsed)}</span>
                  </div>
                  <div className="bg-slate-950 px-4 py-3 space-y-1.5 min-h-16">
                    <p className="text-[10px] font-mono text-slate-500 leading-relaxed">
                      <span className="text-slate-600">▸</span>{' '}
                      EXEC sp_Pre_Proc_Pull_Recs_By_RecID{' '}
                      <span className="text-sky-400">@Input_RecordPullGroupsID</span>
                      =<span className="text-amber-400">{groupId}</span>
                      {', '}
                      <span className="text-sky-400">@Input_Debug</span>
                      =<span className="text-amber-400">{debug}</span>
                    </p>
                    {elapsed >= 3 && (
                      <motion.p
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="text-[10px] font-mono text-slate-600 leading-relaxed"
                      >
                        <span className="text-slate-700">▸</span> Esperando respuesta del servidor…
                      </motion.p>
                    )}
                    {elapsed >= 10 && (
                      <motion.p
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="text-[10px] font-mono text-emerald-600 leading-relaxed"
                      >
                        <span className="text-slate-700">▸</span> Procesando registros…
                      </motion.p>
                    )}
                    {elapsed >= 50 && (
                      <motion.p
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="text-[10px] font-mono text-amber-500 leading-relaxed"
                      >
                        <span className="text-slate-700">▸</span> ⚠ Tiempo casi agotado…
                      </motion.p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* Error */}
            {phase === 'error' && (
              <motion.div
                key="error"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="px-6 py-8 flex flex-col items-center gap-5"
              >
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className={`w-16 h-16 rounded-3xl flex items-center justify-center ${
                    runError?.includes('cancelada')
                      ? 'bg-amber-50 dark:bg-amber-950/30'
                      : 'bg-rose-50 dark:bg-rose-950/30'
                  }`}
                >
                  {errorIcon}
                </motion.div>

                <div className="text-center space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">{errorTitle}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    Group ID <span className="font-mono text-slate-600 dark:text-slate-300">{groupId}</span>
                    {' · '}Duración <span className="font-mono text-slate-600 dark:text-slate-300">{fmtTime(elapsed)}</span>
                  </p>
                </div>

                <div className="w-full rounded-xl border border-rose-100 dark:border-rose-900/30 bg-rose-50 dark:bg-rose-950/20 overflow-hidden">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                    <XCircle className="w-3 h-3 text-rose-400" />
                    <span className="text-[9px] font-mono text-slate-500">error · sp_Pre_Proc_Pull_Recs_By_RecID</span>
                  </div>
                  <p className="px-4 py-3 text-[10px] font-mono text-rose-600 dark:text-rose-400 leading-relaxed">
                    {runError}
                  </p>
                </div>
              </motion.div>
            )}

            {/* Results */}
            {phase === 'results' && results && (
              <motion.div
                key="results"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="divide-y divide-slate-100 dark:divide-slate-800"
              >
                {/* Summary banner */}
                <div className={`px-6 py-4 flex items-center gap-4 ${
                  isSuccess === false
                    ? 'bg-rose-50 dark:bg-rose-950/20'
                    : isSuccess === true
                      ? 'bg-emerald-50 dark:bg-emerald-950/20'
                      : 'bg-slate-50 dark:bg-slate-800/40'
                }`}>
                  {isSuccess === true
                    ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    : isSuccess === false
                      ? <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                      : <FlaskConical className="w-5 h-5 text-slate-400 shrink-0" />
                  }
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-bold truncate ${
                      isSuccess === true ? 'text-emerald-700 dark:text-emerald-300'
                      : isSuccess === false ? 'text-rose-700 dark:text-rose-300'
                      : 'text-slate-600 dark:text-slate-300'
                    }`}>
                      {summaryMsg ?? (results.result_sets.length === 0 ? 'SP ejecutado (sin result sets)' : '—')}
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                      Group <span className="font-mono text-slate-600 dark:text-slate-300">{groupId}</span>
                      {runtimeSec !== null && (
                        <> · <Clock className="w-3 h-3 inline mx-0.5" />SP {runtimeSec}s</>
                      )}
                      {' · '}frontend <span className="font-mono text-slate-600 dark:text-slate-300">{fmtTime(elapsed)}</span>
                    </p>
                  </div>
                  {isSuccess !== null && (
                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                      isSuccess
                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
                    }`}>
                      {isSuccess ? 'OK' : 'ERROR'}
                    </span>
                  )}
                </div>

                {/* Config */}
                {configRs && configRs.rows.length > 0 && (
                  <div className="px-6 py-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Database className="w-3.5 h-3.5 text-sky-500" />
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Config</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {configRs.columns.map(col => {
                        const val = configRs.rows[0][col];
                        return (
                          <div
                            key={col}
                            className={`bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700 ${col === 'DB_Table' ? 'col-span-2' : ''}`}
                          >
                            <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mb-0.5">
                              {FIELD_LABELS[col] ?? col}
                            </p>
                            <p className={`text-[10px] font-mono font-semibold break-all leading-relaxed ${val === null ? 'text-slate-300 dark:text-slate-600 italic' : 'text-slate-900 dark:text-slate-100'}`}>
                              {val ?? 'NULL'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Stations */}
                {stationChips.length > 0 && (
                  <div className="px-6 py-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-sky-500" />
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Stations</p>
                      <span className="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40">
                        {stationChips.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {stationChips.map(sid => (
                        <span
                          key={sid}
                          className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40"
                        >
                          {sid}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* WHERE Clause */}
                {whereText && (
                  <div className="px-6 py-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Filter className="w-3.5 h-3.5 text-sky-500" />
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">WHERE Clause</p>
                    </div>
                    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                      <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                        <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span className="ml-1.5 text-[9px] font-mono text-slate-500">dynamic sql · filter</span>
                      </div>
                      <pre className="text-[10px] font-mono text-emerald-400 bg-slate-950 px-4 py-3 overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                        {whereText}
                      </pre>
                    </div>
                  </div>
                )}
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* ── Footer ── */}
        <div className="px-6 pb-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          {phase === 'input' && (
            <>
              <button type="button" onClick={onClose}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
              >
                Cancelar
              </button>
              <button type="button" onClick={handleRun} disabled={!canRun}
                className="bg-black hover:bg-neutral-900 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
              >
                <Play className="w-4 h-4" />
                Ejecutar SP
              </button>
            </>
          )}
          {phase === 'running' && (
            <button type="button" onClick={handleCancel}
              className="ml-auto bg-rose-600 hover:bg-rose-700 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              Cancelar ejecución
            </button>
          )}
          {phase === 'error' && (
            <>
              <button type="button" onClick={handleReset}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Volver al formulario
              </button>
              <button type="button" onClick={handleRun} disabled={!canRun}
                className="bg-black hover:bg-neutral-900 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Play className="w-4 h-4" />
                Reintentar
              </button>
            </>
          )}
          {phase === 'results' && (
            <>
              <button type="button" onClick={handleReset}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Nueva prueba
              </button>
              <button type="button" onClick={onClose}
                className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
              >
                Cerrar
              </button>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

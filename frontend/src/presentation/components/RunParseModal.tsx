import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronUp,
  Clock, GitBranch, MinusCircle, Play, RotateCcw, Terminal,
} from 'lucide-react';
import type { ExecutionDetail, ParseStep, RunParseRecord, RunParseResult } from '../../domain/entities';

interface RunParseModalProps {
  isOpen: boolean;
  stationOP: number;
  stationName: string;
  dbName: string;
  onClose: () => void;
  onRun: (top: number, statOp: number | null, debug: boolean) => Promise<RunParseResult>;
}

type Phase = 'config' | 'running' | 'results';


// ── Sub-components ─────────────────────────────────────────────────────────────

function Toggle({ value, onChange, disabled, colorOn = 'bg-sky-600' }: {
  value: boolean;
  onChange: () => void;
  disabled: boolean;
  colorOn?: string;
}) {
  return (
    <button
      onClick={onChange}
      disabled={disabled}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors border-none outline-none
        ${value ? colorOn : 'bg-slate-200 dark:bg-slate-600'}
        ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <motion.span
        animate={{ left: value ? 23 : 3 }}
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        className="absolute top-0.75 w-4.5 h-4.5 bg-white rounded-full shadow-sm"
      />
    </button>
  );
}

function InfoRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">{label}</p>
      <p className={`text-xs font-semibold text-slate-700 dark:text-slate-300 truncate ${mono ? 'font-mono' : ''}`}>
        {value}
      </p>
    </div>
  );
}

function RecordCard({ record, index }: { record: RunParseRecord; index: number }) {
  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/50 rounded-2xl p-3.5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
          Registro #{index} · ID {record.id}
        </span>
        <span className="flex items-center gap-1 font-mono text-xs font-bold text-sky-600">
          <Clock className="w-3 h-3" />
          {record.duration_ms} ms
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        {record.serial      && <InfoRow label="Serial"       value={record.serial}       mono />}
        {record.station_id  && <InfoRow label="StationID"    value={record.station_id}   mono />}
        {record.data_function && <InfoRow label="DataFunction" value={record.data_function} />}
        {record.timestamp   && (
          <InfoRow label="Timestamp" value={record.timestamp.replace('T', ' ').split('.')[0]} />
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value, mono = false, accent = false }: { label: string; value: string | number | null | undefined; mono?: boolean; accent?: boolean }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex items-start justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-700/40 last:border-0">
      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 shrink-0 pt-0.5">{label}</span>
      <span className={`text-xs text-right break-all ${mono ? 'font-mono' : 'font-semibold'} ${accent ? 'text-sky-600 dark:text-sky-400' : 'text-slate-700 dark:text-slate-300'}`}>
        {String(value)}
      </span>
    </div>
  );
}

function ExecutionDetailPanel({ detail, debugMode }: { detail: ExecutionDetail; debugMode: boolean }) {
  const [open, setOpen] = useState(true);
  const { traceability: t, genealogy: g, buffer_move: b } = detail;

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-700/50 overflow-hidden">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-none cursor-pointer"
      >
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Detalles de ejecución</span>
        {open ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 py-3 flex flex-col gap-4 bg-white dark:bg-slate-900">

              {/* Traceability INSERT */}
              {t && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <MinusCircle className={`w-3.5 h-3.5 shrink-0 ${t.is_simulated ? 'text-sky-500' : 'text-emerald-500'}`} />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Traceability INSERT</p>
                    {t.is_simulated && (
                      <span className="text-[9px] font-bold uppercase tracking-widest text-sky-500 bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-700/30 rounded-full px-2 py-0.5">
                        simulado · debug
                      </span>
                    )}
                  </div>
                  <div>
                    <DetailRow label="ID"          value={t.traceability_id} mono accent={t.is_simulated} />
                    <DetailRow label="FTQ Result"  value={t.ftq_result} />
                    <DetailRow label="FTQ Desc"    value={t.ftq_desc} />
                    <DetailRow label="ErrorGroup"  value={t.ftq_error_group} />
                    <DetailRow label="UTT"         value={t.ftq_utt} />
                    <DetailRow label="FTC"         value={t.ftc} mono />
                    {t.sql_preview && (
                      <div className="mt-2">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">SQL generado (500 chars)</p>
                        <div className="bg-[#16181D] rounded-xl p-3 overflow-x-auto">
                          <pre className="font-mono text-[10px] text-[#9EB4CC] whitespace-pre-wrap leading-relaxed m-0">{t.sql_preview}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Genealogy */}
              {g && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <GitBranch className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Genealogy</p>
                  </div>
                  <DetailRow label="Assembly ID"    value={g.assembly_id}    mono />
                  <DetailRow label="Data ID"        value={g.data_id}        mono />
                  <DetailRow label="Parent Data ID" value={g.parent_data_id} mono />
                </div>
              )}

              {/* Buffer Move */}
              {b && (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${b.moved ? 'text-emerald-500' : 'text-slate-400'}`} />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Buffer Move</p>
                    {debugMode && <span className="text-[9px] font-bold uppercase tracking-widest text-sky-500 bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-700/30 rounded-full px-2 py-0.5">rollback</span>}
                  </div>
                  <DetailRow label="Movido"            value={b.moved ? 'TA_BUFFER_TABLE → TA_BUFFER_TABLE_DONE' : 'No'} />
                  <DetailRow label="Processing Error"  value={b.processing_error ?? 0} mono accent={b.processing_error === 0} />
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────────────────────

export default function RunParseModal({
  isOpen,
  stationOP,
  stationName,
  dbName,
  onClose,
  onRun,
}: RunParseModalProps) {
  const [top, setTop]             = useState(1);
  const [debug, setDebug]         = useState(true);
  const [phase, setPhase]         = useState<Phase>('config');

  // Estado separado para resultados (para que el animador pueda ver el resultado
  // antes de que la fase cambie a 'results')
  const [apiResult, setApiResult] = useState<RunParseResult | null>(null);
  const [apiError,  setApiError]  = useState<string | null>(null);
  const [apiDone,   setApiDone]   = useState(false);

  // resultado que se muestra en la fase results
  const [result, setResult]       = useState<RunParseResult | null>(null);
  const [error,  setError]        = useState<string | null>(null);

  const [readyToAdvance, setReadyToAdvance] = useState(false);
  const [showRecords, setShowRecords] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [visibleStepsCount, setVisibleStepsCount] = useState(0);

  const sqlPreview = `EXEC [${dbName}].[dbo].[_TA_PARSE_RESULTS_NHC] @TOP = ${top}, @StatOP = ${stationOP}, @Debug = ${debug ? 1 : 0};`;

  // ── Habilitar "Continuar" cuando la API termina ───────────────────────────
  useEffect(() => {
    if (phase !== 'running' || !apiDone) return;

    if (apiError) {
      setError(apiError);
      setPhase('config');
      return;
    }

    if (apiResult) setReadyToAdvance(true);
  }, [phase, apiDone, apiResult, apiError]);

  // ── Revelar pasos uno a uno tras recibir resultados ───────────────────────
  useEffect(() => {
    if (!readyToAdvance || !apiResult?.steps.length) return;
    setVisibleStepsCount(0);
    let count = 0;
    const total = apiResult.steps.length;
    const id = setInterval(() => {
      count++;
      setVisibleStepsCount(count);
      if (count >= total) clearInterval(id);
    }, 110);
    return () => clearInterval(id);
  }, [readyToAdvance]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleRun = async () => {
    setPhase('running');
    setApiDone(false);
    setApiResult(null);
    setApiError(null);
    setResult(null);
    setError(null);
    setReadyToAdvance(false);
    setShowRecords(false);

    try {
      const res = await onRun(top, stationOP, debug);
      setApiResult(res);
    } catch (e) {
      setApiError(e instanceof Error ? e.message : 'Error desconocido');
    } finally {
      setApiDone(true);
    }
  };

  const handleClose = () => {
    if (phase === 'running' && !readyToAdvance) return;
    setPhase('config');
    setResult(null); setError(null); setApiResult(null); setApiError(null);
    setApiDone(false); setReadyToAdvance(false); setShowRecords(false); setShowLog(false);
    onClose();
  };

  const handleReset = () => {
    setPhase('config');
    setResult(null); setError(null); setApiResult(null); setApiError(null);
    setApiDone(false); setReadyToAdvance(false); setShowRecords(false); setShowLog(false);
  };

  const handleContinue = () => {
    if (!apiResult) return;
    setResult(apiResult);
    setPhase('results');
  };

  const hasSteps    = (result?.steps ?? []).length > 0;
  const hasPendiente = (result?.steps ?? []).some(s => s.status === 'PENDIENTE');

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-md"
          onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="w-full max-w-125 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-black/6 dark:border-white/6"
          >

            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center shrink-0">
                  <Terminal className="w-5 h-5 text-sky-600" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">
                    Parse Results SP
                  </p>
                  <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white truncate max-w-55">
                    {stationName}
                  </h3>
                </div>
              </div>
              <button
                onClick={handleClose}
                disabled={phase === 'running'}
                className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-4 py-2 text-xs font-bold transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Close
              </button>
            </div>

            <AnimatePresence mode="wait">

              {/* ── CONFIG ── */}
              {phase === 'config' && (
                <motion.div
                  key="config"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <div className="px-5 py-4 flex flex-col gap-4 overflow-y-auto max-h-[66vh]">

                    {error && (
                      <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-700/30 rounded-2xl p-4 flex items-start gap-3">
                        <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-1">Error al ejecutar</p>
                          <p className="font-mono text-[11px] text-rose-500 dark:text-rose-400 break-all m-0">{error}</p>
                        </div>
                      </div>
                    )}

                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Parameters</p>
                      <div className="flex flex-col gap-2">

                        <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50 rounded-xl px-4 py-3">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">@TOP</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Registros a procesar</p>
                          </div>
                          <input
                            type="number" min={1} max={500} value={top}
                            onChange={(e) => setTop(Math.max(1, Math.min(500, parseInt(e.target.value) || 1)))}
                            className="w-20 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2 text-sm font-black text-center text-slate-900 dark:text-white font-mono outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400 transition-all"
                          />
                        </div>

                        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50 rounded-xl px-4 py-3">
                          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">@StatOP</p>
                          <p className="text-xs font-semibold font-mono text-slate-900 dark:text-white">{stationOP}</p>
                        </div>

                        <div className={`flex items-center justify-between rounded-xl px-4 py-3 border transition-colors ${
                          debug
                            ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-700/30'
                            : 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-700/50'
                        }`}>
                          <div>
                            <p className={`text-[10px] font-bold uppercase tracking-widest mb-1 ${debug ? 'text-amber-500' : 'text-slate-400'}`}>
                              @Debug — Modo diagnóstico
                            </p>
                            <p className={`text-xs ${debug ? 'text-amber-700 dark:text-amber-400' : 'text-slate-400'}`}>
                              {debug ? 'ROLLBACK al final — no escribe datos' : 'Modo producción — escribe en _TRACEABILITY'}
                            </p>
                          </div>
                          <Toggle value={debug} onChange={() => setDebug(v => !v)} disabled={false} colorOn="bg-amber-500" />
                        </div>
                      </div>
                    </div>

                  </div>

                  <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-100 dark:border-slate-800">
                    <button
                      onClick={handleRun}
                      className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Run Parse SP
                    </button>
                  </div>
                </motion.div>
              )}

              {/* ── RUNNING ── */}
              {phase === 'running' && (
                <motion.div
                  key="running"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="px-5 py-5 flex flex-col gap-4"
                >
                  {/* Spinner */}
                  <div className="flex flex-col items-center gap-3 py-1">
                    <div className="relative w-11 h-11">
                      <AnimatePresence mode="wait">
                        {readyToAdvance ? (
                          <motion.div
                            key="done"
                            initial={{ scale: 0, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                            className={`absolute inset-0 rounded-full flex items-center justify-center ${
                              apiResult?.processed === 0
                                ? 'bg-amber-500'
                                : (apiResult?.steps ?? []).some(s => s.status === 'FALLO' || s.status === 'ERROR')
                                ? 'bg-rose-500'
                                : 'bg-emerald-500'
                            }`}
                          >
                            {apiResult?.processed === 0
                              ? <AlertTriangle className="w-5 h-5 text-white" />
                              : (apiResult?.steps ?? []).some(s => s.status === 'FALLO' || s.status === 'ERROR')
                              ? <AlertTriangle className="w-5 h-5 text-white" />
                              : <CheckCircle2 className="w-5 h-5 text-white" />
                            }
                          </motion.div>
                        ) : (
                          <motion.div key="running" className="absolute inset-0">
                            <div className="absolute inset-0 rounded-full border-4 border-sky-100 dark:border-sky-900/30" />
                            <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-sky-600 animate-spin" />
                            <div className="absolute inset-2 rounded-full bg-sky-50 dark:bg-sky-900/20 flex items-center justify-center">
                              <Terminal className="w-4 h-4 text-sky-600" />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                    <div className="text-center">
                      <AnimatePresence mode="wait">
                        {readyToAdvance ? (
                          <motion.p
                            key="done-text"
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            className={`text-sm font-black tracking-tight ${
                              apiResult?.processed === 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : (apiResult?.steps ?? []).some(s => s.status === 'FALLO' || s.status === 'ERROR')
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {apiResult?.processed === 0
                              ? 'Sin registros'
                              : (apiResult?.steps ?? []).some(s => s.status === 'FALLO' || s.status === 'ERROR')
                              ? 'Fallo detectado'
                              : 'Completado'
                            }
                          </motion.p>
                        ) : (
                          <motion.p
                            key="running-text"
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            className="text-sm font-black tracking-tight text-slate-900 dark:text-white"
                          >
                            Ejecutando SP...
                          </motion.p>
                        )}
                      </AnimatePresence>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">{dbName}</p>
                    </div>
                  </div>

                  {/* Indicador de espera (solo mientras ejecuta) */}
                  <AnimatePresence>
                    {!readyToAdvance && (
                      <motion.div
                        key="waiting"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.15 }}
                        className="flex flex-col items-center gap-3 py-4"
                      >
                        <div className="flex items-center gap-2">
                          {[0, 1, 2].map(i => (
                            <motion.div
                              key={i}
                              className="w-2 h-2 rounded-full bg-sky-400"
                              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.1, 0.8] }}
                              transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
                            />
                          ))}
                        </div>
                        <p className="text-xs text-slate-400 font-semibold">
                          Ejecutando procedimiento almacenado…
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Pasos progresivos — aparecen uno a uno al finalizar */}
                  <AnimatePresence>
                    {readyToAdvance && (apiResult?.steps ?? []).length > 0 && (
                      <motion.div
                        key="steps"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-y-auto max-h-64"
                      >
                        <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl overflow-hidden border border-slate-100 dark:border-slate-700/50">
                          {(apiResult?.steps ?? []).slice(0, visibleStepsCount).map((step, i) => {
                            const totalSteps = (apiResult?.steps ?? []).length;
                            const isRevealing = i === visibleStepsCount - 1 && visibleStepsCount < totalSteps;
                            const isBypass  = step.step_num === 9 && debug;
                            const isFallo   = step.status === 'FALLO' || step.status === 'ERROR';
                            const isOmitido = step.status === 'OMITIDO';
                            const isOK      = step.status === 'OK';
                            return (
                              <motion.div
                                key={step.step_num}
                                initial={{ opacity: 0, x: -8 }}
                                animate={{ opacity: isOmitido && !isRevealing ? 0.45 : 1, x: 0 }}
                                transition={{ duration: 0.15 }}
                                className={`flex items-center gap-2.5 px-4 py-2.5 border-b border-slate-100 dark:border-slate-700/40 last:border-0 ${
                                  isFallo && !isBypass && !isRevealing ? 'bg-rose-50 dark:bg-rose-900/10' : ''
                                }`}
                              >
                                {isRevealing ? (
                                  <motion.div
                                    className="w-3.5 h-3.5 rounded-full border-2 border-sky-400 border-t-transparent shrink-0"
                                    animate={{ rotate: 360 }}
                                    transition={{ duration: 0.6, repeat: Infinity, ease: 'linear' }}
                                  />
                                ) : isBypass ? (
                                  <MinusCircle className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                ) : isOmitido ? (
                                  <MinusCircle className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                                ) : isOK ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                ) : isFallo ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                ) : (
                                  <span className="w-3.5 h-3.5 rounded-full border-2 border-amber-400 shrink-0 inline-block" />
                                )}
                                <span className="font-mono text-[10px] text-slate-400 w-4 shrink-0">{step.step_num}</span>
                                <span className={`text-xs flex-1 ${
                                  isRevealing ? 'text-sky-600 dark:text-sky-400' :
                                  isBypass    ? 'text-sky-600 dark:text-sky-400' :
                                  isOmitido   ? 'text-slate-400 dark:text-slate-500' :
                                  isOK        ? 'text-slate-700 dark:text-slate-300' :
                                  isFallo     ? 'text-rose-600 dark:text-rose-400 font-semibold' :
                                                'text-amber-600 dark:text-amber-400'
                                }`}>{step.step_name}</span>
                                {!isRevealing && (
                                  <span className={`text-[9px] font-bold uppercase tracking-widest shrink-0 ${
                                    isBypass  ? 'text-sky-500' :
                                    isOmitido ? 'text-slate-400' :
                                    isOK      ? 'text-emerald-500' :
                                    isFallo   ? 'text-rose-500' : 'text-amber-400'
                                  }`}>{isBypass ? 'bypass' : step.status.toLowerCase()}</span>
                                )}
                              </motion.div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Panel de log diagnóstico */}
                  <AnimatePresence>
                    {readyToAdvance && showLog && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="bg-[#16181D] rounded-xl p-3 overflow-y-auto max-h-48">
                          {(apiResult?.raw_log ?? []).map((line, i) => (
                            <p key={i} className="font-mono text-[10px] text-[#9EB4CC] leading-relaxed whitespace-pre-wrap">{line || ' '}</p>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Footer con botón Continuar */}
                  <AnimatePresence>
                    {readyToAdvance && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center justify-between px-5 py-4 border-t border-slate-100 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setShowLog(v => !v)}
                            className="flex items-center gap-1.5 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95"
                          >
                            <Terminal className="w-3.5 h-3.5" />
                            Log
                          </button>
                          <button
                            onClick={handleContinue}
                            className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                          >
                            Ver resultados
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}

              {/* ── RESULTS ── */}
              {phase === 'results' && result && (
                <motion.div
                  key="results"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="overflow-y-auto max-h-[66vh]">

                    {/* Status banner — solo en modo normal */}
                    {!result.debug_mode && (
                      <div className="px-5 py-3.5 flex items-center gap-2.5 bg-emerald-50 dark:bg-emerald-900/20 border-b border-emerald-200 dark:border-emerald-700/30">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {result.processed} registro{result.processed !== 1 ? 's' : ''} procesado{result.processed !== 1 ? 's' : ''} correctamente
                          </p>
                          {hasPendiente && (
                            <p className="text-[10px] text-amber-500 mt-0.5">Algunos pasos en estado PENDIENTE</p>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="px-5 py-4 flex flex-col gap-5">

                      {/* Banner 0 registros */}
                      {result.processed === 0 && (
                        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-700/30 rounded-2xl px-4 py-3 flex items-start gap-2.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Sin registros a procesar</p>
                            <p className="text-[10px] text-amber-600 dark:text-amber-500 mt-0.5 leading-relaxed">
                              No hay registros disponibles en <span className="font-mono">TA_BUFFER_TABLE</span> para esta operación.
                              Posible causa: todos los registros tienen <span className="font-mono">Processing_Error ≠ 0</span> y el SP los omite automáticamente.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* KPIs */}
                      <div className="grid grid-cols-3 gap-2">
                        {([
                          { label: 'Procesados', value: result.processed },
                          { label: 'Avg ms',     value: result.avg_ms.toFixed(0) },
                          { label: 'Total ms',   value: result.total_ms },
                        ] as { label: string; value: string | number }[]).map(({ label, value }) => (
                          <div key={label} className="bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50 rounded-2xl p-3 text-center">
                            <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mb-1">{label}</p>
                            <p className="font-mono text-lg font-black text-slate-900 dark:text-white leading-none">{value}</p>
                          </div>
                        ))}
                      </div>

                      {/* Records */}
                      {result.records.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                              Registros procesados
                            </p>
                            {result.records.length > 1 && (
                              <button
                                onClick={() => setShowRecords(v => !v)}
                                className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-sky-600 transition-colors bg-transparent border-none cursor-pointer"
                              >
                                {showRecords ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                {showRecords ? 'Ocultar' : `Ver ${result.records.length}`}
                              </button>
                            )}
                          </div>

                          <RecordCard record={result.records[0]} index={1} />

                          <AnimatePresence>
                            {showRecords && result.records.length > 1 && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.2 }}
                                className="overflow-hidden"
                              >
                                <div className="flex flex-col gap-2 mt-2">
                                  {result.records.slice(1).map((r, i) => (
                                    <div key={r.idx}>
                                      <RecordCard record={r} index={i + 2} />
                                    </div>
                                  ))}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )}

                      {/* Execution detail */}
                      {result.detail && (
                        <ExecutionDetailPanel detail={result.detail} debugMode={result.debug_mode} />
                      )}

                      {/* Debug notice */}
                      {result.debug_mode && (
                        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-700/30 rounded-2xl px-4 py-3 flex items-start gap-2.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <p className="text-xs text-amber-700 dark:text-amber-400">
                            <span className="font-bold">DEBUG MODE — </span>
                            ROLLBACK aplicado. Ningún dato fue escrito en base de datos.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-100 dark:border-slate-800">
                    <button
                      onClick={handleReset}
                      className="flex items-center gap-1.5 bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Nueva ejecución
                    </button>
                    <button
                      onClick={handleRun}
                      className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Ejecutar de nuevo
                    </button>
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

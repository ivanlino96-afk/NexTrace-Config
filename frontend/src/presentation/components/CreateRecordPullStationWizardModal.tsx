import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, ChevronRight, ChevronLeft, MapPin, Check, Loader2,
  Copy, ClipboardCheck, Building2, CheckSquare, Square,
  CheckCircle2, XCircle, RotateCcw,
} from 'lucide-react';
import { RecordPullGroup, LineCell, LineGroup, LineOperation } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';

interface Props {
  pullGroups: RecordPullGroup[];
  onClose: () => void;
  onSuccess: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

interface FormState {
  groupId: number | '';
  cellId: number | '';
  stationIds: string[];
  enabled: boolean | null;
}

type Phase = 'wizard' | 'executing' | 'success' | 'error';

const TOTAL_STEPS = 3;

export default function CreateRecordPullStationWizardModal({ pullGroups, onClose, onSuccess, onToast }: Props) {
  const [step, setStep] = React.useState(1);
  const [phase, setPhase] = React.useState<Phase>('wizard');
  const [execProgress, setExecProgress] = React.useState(0);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [copied, setCopied] = React.useState(false);

  const [loadingData, setLoadingData] = React.useState(true);
  const [cells, setCells] = React.useState<LineCell[]>([]);
  const [lineGroups, setLineGroups] = React.useState<LineGroup[]>([]);
  const [allOperations, setAllOperations] = React.useState<LineOperation[]>([]);

  const [form, setForm] = React.useState<FormState>({
    groupId: '',
    cellId: '',
    stationIds: [],
    enabled: null,
  });

  const selectedGroup = pullGroups.find(g => g.ID === form.groupId);

  // Load cells, line groups and operations in parallel
  React.useEffect(() => {
    Promise.all([
      ApiService.getCells(),
      ApiService.getGroups(),
      ApiService.getOperations(),
    ])
      .then(([c, lg, ops]) => {
        setCells(c);
        setLineGroups(lg);
        setAllOperations(ops);
      })
      .catch(() => {})
      .finally(() => setLoadingData(false));
  }, []);

  // StationIDs filtered by selected cell
  const filteredStationIds = React.useMemo(() => {
    if (form.cellId === '') {
      return Array.from(new Set(allOperations.map(op => op.StationID))).sort();
    }
    const groupIds = new Set(
      lineGroups.filter(g => g.id_CELL === form.cellId).map(g => g.id)
    );
    return Array.from(
      new Set(allOperations.filter(op => groupIds.has(op.id_GROUP)).map(op => op.StationID))
    ).sort();
  }, [form.cellId, lineGroups, allOperations]);

  const allSelected = filteredStationIds.length > 0 &&
    filteredStationIds.every(sid => form.stationIds.includes(sid));

  const toggleStation = (sid: string) => {
    setForm(f => ({
      ...f,
      stationIds: f.stationIds.includes(sid)
        ? f.stationIds.filter(s => s !== sid)
        : [...f.stationIds, sid],
    }));
  };

  const toggleSelectAll = () => {
    setForm(f => ({
      ...f,
      stationIds: allSelected ? [] : [...filteredStationIds],
    }));
  };

  const canProceed = React.useMemo(() => {
    if (step === 1) return form.groupId !== '' && form.stationIds.length > 0;
    return true;
  }, [step, form]);

  const enabledSql = form.enabled === null ? 'NULL' : form.enabled ? '1' : '0';

  const sqlPreview = React.useMemo(() => {
    const lines = form.stationIds.map((sid, i) => {
      const esc = sid.replace(/'/g, "''");
      return `-- ${i + 1} de ${form.stationIds.length}: ${sid}
INSERT INTO [NexTrace].[dbo].[RecordPullStations]
    ([RecordPullGroupsID], [StationID], [Enabled])
VALUES
    (${form.groupId === '' ? 0 : form.groupId}, '${esc}', ${enabledSql});`;
    });
    return lines.join('\n\n');
  }, [form.groupId, form.stationIds, enabledSql]);

  const handleSave = async () => {
    if (form.groupId === '' || form.stationIds.length === 0) return;
    setPhase('executing');
    setExecProgress(0);
    try {
      for (let i = 0; i < form.stationIds.length; i++) {
        await ApiService.createRecordPullStation({
          group_id: form.groupId as number,
          station_id: form.stationIds[i],
          enabled: form.enabled,
        });
        setExecProgress(i + 1);
      }
      onSuccess();
      setPhase('success');
    } catch (err: any) {
      setErrorMsg(err.message ?? 'Error al registrar las estaciones');
      setPhase('error');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && phase !== 'executing' && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg overflow-hidden flex flex-col"
        style={{ maxHeight: '90vh' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center">
              <MapPin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Nueva estación</p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">Record Pull Station</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={phase === 'executing'}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress bar — only in wizard phase */}
        {phase === 'wizard' && (
          <div className="px-6 pt-4 flex items-center gap-1.5 shrink-0">
            {Array.from({ length: TOTAL_STEPS }, (_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                  i + 1 <= step ? 'bg-sky-500' : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
        )}

        {/* Body — scrollable */}
        <div className="px-6 py-5 overflow-y-auto flex-1">
          <AnimatePresence mode="wait">
            {/* ── Executing ── */}
            {phase === 'executing' && (
              <motion.div
                key="executing"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col items-center gap-6 py-6"
              >
                <motion.div
                  animate={{ scale: [1, 1.07, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-16 h-16 rounded-3xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center shadow-lg"
                >
                  <MapPin className="w-8 h-8 text-sky-600 dark:text-sky-400" />
                </motion.div>

                <div className="text-center space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Registrando estaciones…
                  </p>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    Ejecutando INSERTs en{' '}
                    <span className="font-mono text-slate-600 dark:text-slate-300">[NexTrace].[dbo].[RecordPullStations]</span>
                  </p>
                </div>

                <div className="w-full space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Progreso</span>
                    <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                      {execProgress} / {form.stationIds.length}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-sky-500 rounded-full"
                      animate={{ width: `${form.stationIds.length > 0 ? (execProgress / form.stationIds.length) * 100 : 0}%` }}
                      transition={{ type: 'spring', stiffness: 200, damping: 25 }}
                    />
                  </div>
                </div>

                <div className="w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-2">
                    <Loader2 className="w-3 h-3 text-emerald-400 animate-spin" />
                    <span className="text-[9px] font-mono text-slate-500 flex-1">
                      NexTrace · RecordPullStations · INSERT
                    </span>
                  </div>
                  <div className="bg-slate-950 px-4 py-3 space-y-1.5 min-h-18">
                    {execProgress > 0 && (
                      <p className="text-[10px] font-mono text-emerald-400 leading-relaxed">
                        <span className="text-emerald-600">✓</span>{' '}
                        <span className="text-slate-400">Última:</span>{' '}
                        <span className="text-amber-400">'{form.stationIds[execProgress - 1]}'</span>
                        {' → '}OK
                      </p>
                    )}
                    {execProgress < form.stationIds.length && (
                      <p className="text-[10px] font-mono text-sky-400 leading-relaxed">
                        <span className="text-slate-600">▸</span>{' '}
                        INSERT INTO{' '}
                        <span className="text-slate-400">[RecordPullStations]</span>
                        {' '}StationID=<span className="text-amber-400">'{form.stationIds[execProgress]}'</span>
                      </p>
                    )}
                    {form.stationIds.length - execProgress > 1 && (
                      <p className="text-[10px] font-mono text-slate-700 leading-relaxed">
                        <span className="text-slate-700">…</span>{' '}
                        {form.stationIds.length - execProgress - 1} pendiente{form.stationIds.length - execProgress - 1 !== 1 ? 's' : ''}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ── Success ── */}
            {phase === 'success' && (
              <motion.div
                key="success"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col items-center gap-5 py-6"
              >
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center"
                >
                  <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                </motion.div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                    {form.stationIds.length === 1
                      ? '1 estación registrada'
                      : `${form.stationIds.length} estaciones registradas`}
                  </p>
                  <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    Group ID {form.groupId} · {selectedGroup?.Description}
                  </p>
                </div>
                <div className="w-full rounded-xl overflow-hidden border border-emerald-100 dark:border-emerald-900/30">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span className="text-[9px] font-mono text-slate-500">
                      [NexTrace].[dbo].[RecordPullStations]
                    </span>
                  </div>
                  <div className="bg-emerald-950/10 dark:bg-emerald-950/20 px-4 py-3 space-y-1">
                    <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                      {form.stationIds.length} row{form.stationIds.length !== 1 ? 's' : ''} inserted → OK
                    </p>
                    <p className="text-[10px] font-mono text-slate-500">
                      Enabled = {enabledSql} · GroupID = {form.groupId}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ── Error ── */}
            {phase === 'error' && (
              <motion.div
                key="error"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col items-center gap-5 py-4"
              >
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-950/30 flex items-center justify-center"
                >
                  <XCircle className="w-8 h-8 text-rose-500" />
                </motion.div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                    Error al registrar las estaciones
                  </p>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    {execProgress} / {form.stationIds.length} insertadas antes del error
                  </p>
                </div>
                <div className="w-full rounded-xl overflow-hidden border border-rose-100 dark:border-rose-900/30">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                    <XCircle className="w-3 h-3 text-rose-400" />
                    <span className="text-[9px] font-mono text-slate-500">
                      error · INSERT · RecordPullStations
                    </span>
                  </div>
                  <p className="bg-rose-950/10 dark:bg-rose-950/20 px-4 py-3 text-[10px] font-mono text-rose-600 dark:text-rose-400 leading-relaxed wrap-break-word">
                    {errorMsg}
                  </p>
                </div>
              </motion.div>
            )}


            {/* ── Step 1: Group + Cell + StationIDs ── */}
            {phase === 'wizard' && step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-5"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Paso 1 de {TOTAL_STEPS} — Grupo, celda y estaciones
                </p>

                {/* RecordPullGroup */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Record Pull Group
                    <span className="ml-1 text-slate-300 normal-case font-normal">(RecordPullGroupsID)</span>
                  </label>
                  {pullGroups.length === 0 ? (
                    <div className="text-[10px] text-rose-500 font-bold p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl">
                      No hay grupos configurados. Crea un Record Pull Group primero.
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                      {pullGroups.map(grp => (
                        <button
                          key={grp.ID}
                          type="button"
                          onClick={() => setForm(f => ({ ...f, groupId: grp.ID }))}
                          className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                            form.groupId === grp.ID
                              ? 'bg-sky-50 dark:bg-sky-950/30'
                              : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                            form.groupId === grp.ID
                              ? 'border-sky-500 bg-sky-500'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}>
                            {form.groupId === grp.ID && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{grp.Description}</p>
                            <p className="text-[10px] text-slate-400 font-semibold font-mono">
                              ID {grp.ID} · SRC {grp.SourceID} · {grp.FreqSec}s
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cell selector */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    Celda
                    <span className="ml-1 text-slate-300 normal-case font-normal">(filtra las estaciones disponibles)</span>
                  </label>
                  {loadingData ? (
                    <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Cargando celdas…
                    </div>
                  ) : cells.length === 0 ? (
                    <div className="text-[10px] text-amber-600 font-bold p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl">
                      No se encontraron celdas configuradas.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setForm(f => ({ ...f, cellId: '', stationIds: [] }))}
                        className={`px-3 py-1.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                          form.cellId === ''
                            ? 'bg-[#0B192C] text-white border-[#0B192C]'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        Todas
                      </button>
                      {cells.map(cell => (
                        <button
                          key={cell.ID}
                          type="button"
                          onClick={() => setForm(f => ({ ...f, cellId: cell.ID, stationIds: [] }))}
                          className={`px-3 py-1.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                            form.cellId === cell.ID
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                          }`}
                        >
                          {cell.NAME}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* StationID multi-select */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                      Station IDs
                      {form.stationIds.length > 0 && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 normal-case font-bold">
                          {form.stationIds.length} seleccionadas
                        </span>
                      )}
                    </label>
                    {filteredStationIds.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleSelectAll}
                        className="flex items-center gap-1 text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
                      >
                        {allSelected
                          ? <><CheckSquare className="w-3.5 h-3.5" />Deseleccionar todo</>
                          : <><Square className="w-3.5 h-3.5" />Seleccionar todo</>
                        }
                      </button>
                    )}
                  </div>

                  {loadingData ? (
                    <div className="flex items-center gap-2 text-slate-400 text-xs font-semibold py-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Cargando estaciones…
                    </div>
                  ) : filteredStationIds.length === 0 ? (
                    <div className="text-[10px] text-amber-600 font-bold p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl">
                      {form.cellId !== ''
                        ? 'No hay estaciones en esta celda.'
                        : 'No se encontraron estaciones configuradas.'}
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStationIds.map(sid => {
                        const checked = form.stationIds.includes(sid);
                        return (
                          <button
                            key={sid}
                            type="button"
                            onClick={() => toggleStation(sid)}
                            className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                              checked
                                ? 'bg-sky-50 dark:bg-sky-950/30'
                                : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-all ${
                              checked
                                ? 'border-sky-500 bg-sky-500'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}>
                              {checked && <Check className="w-2.5 h-2.5 text-white" />}
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">{sid}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* ── Step 2: Enabled ── */}
            {phase === 'wizard' && step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-4"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Paso 2 de {TOTAL_STEPS} — Estado de carga
                </p>

                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Define si las estaciones seleccionadas estarán activas para la extracción de registros.
                  Este valor se aplicará a las <span className="font-bold text-slate-700 dark:text-slate-300">{form.stationIds.length}</span> estaciones seleccionadas.
                </p>

                <div className="space-y-2">
                  {([
                    { value: null,  label: 'NULL',              sub: 'Sin definir (comportamiento por defecto)', color: 'slate'   },
                    { value: false, label: '0 — Deshabilitado', sub: "Don't load records",                       color: 'rose'    },
                    { value: true,  label: '1 — Habilitado',    sub: 'Load records activamente',                 color: 'emerald' },
                  ] as const).map(opt => {
                    const isSelected = form.enabled === opt.value;
                    const dotColor =
                      opt.color === 'emerald' ? 'border-emerald-500 bg-emerald-500'
                      : opt.color === 'rose'   ? 'border-rose-500 bg-rose-500'
                      : 'border-slate-500 bg-slate-500';
                    const bgColor = isSelected
                      ? opt.color === 'emerald' ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/30'
                        : opt.color === 'rose'   ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/30'
                        : 'bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                      : 'bg-white dark:bg-transparent border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40';
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, enabled: opt.value }))}
                        className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl border transition-all cursor-pointer text-left ${bgColor}`}
                      >
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                          isSelected ? dotColor : 'border-slate-300 dark:border-slate-600'
                        }`}>
                          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{opt.label}</p>
                          <p className="text-[10px] text-slate-400 font-semibold">{opt.sub}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* ── Step 3: Review + SQL preview ── */}
            {phase === 'wizard' && step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-4"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Paso 3 de {TOTAL_STEPS} — Revisar y confirmar
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Grupo',     value: `${selectedGroup?.Description ?? '—'} (ID ${form.groupId})` },
                    { label: 'Enabled',   value: enabledSql },
                    { label: 'Estaciones', value: `${form.stationIds.length} seleccionada${form.stationIds.length !== 1 ? 's' : ''}` },
                    { label: 'Inserts',   value: `${form.stationIds.length} query${form.stationIds.length !== 1 ? 's' : ''}` },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-0.5">{label}</p>
                      <p className="text-xs text-slate-900 dark:text-slate-100 font-semibold truncate" title={value}>{value}</p>
                    </div>
                  ))}
                </div>

                {/* Station chips */}
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {form.stationIds.map(sid => (
                    <span
                      key={sid}
                      className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40"
                    >
                      {sid}
                    </span>
                  ))}
                </div>

                {/* SQL preview */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="bg-[#0B192C] px-3 py-2 flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-rose-400" />
                    <div className="w-2 h-2 rounded-full bg-amber-400" />
                    <div className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="ml-2 text-[10px] font-mono text-slate-400 flex-1">
                      INSERT preview · {form.stationIds.length} queries
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(sqlPreview).then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        });
                      }}
                      className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg transition-all cursor-pointer text-slate-400 hover:text-white hover:bg-white/10 active:scale-90"
                    >
                      {copied
                        ? <><ClipboardCheck className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Copiado</span></>
                        : <><Copy className="w-3 h-3" /><span>Copiar</span></>
                      }
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono text-emerald-400 bg-slate-950 px-4 py-3 overflow-x-auto max-h-52 overflow-y-auto leading-relaxed">
                    {sqlPreview}
                  </pre>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 shrink-0">
          {phase === 'wizard' && (
            <>
              <button
                type="button"
                onClick={() => (step > 1 ? setStep(s => s - 1) : onClose())}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                {step === 1 ? 'Cancelar' : 'Atrás'}
              </button>

              {step < TOTAL_STEPS ? (
                <button
                  type="button"
                  disabled={!canProceed}
                  onClick={() => setStep(s => s + 1)}
                  className="bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
                >
                  Siguiente
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSave}
                  className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Confirmar y Guardar ({form.stationIds.length})
                </button>
              )}
            </>
          )}

          {phase === 'executing' && (
            <p className="text-[10px] text-slate-400 font-semibold mx-auto">
              Procesando, por favor espera…
            </p>
          )}

          {phase === 'success' && (
            <button
              type="button"
              onClick={onClose}
              className="ml-auto bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
            >
              Cerrar
            </button>
          )}

          {phase === 'error' && (
            <>
              <button
                type="button"
                onClick={() => { setPhase('wizard'); setStep(3); }}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Intentar de nuevo
              </button>
              <button
                type="button"
                onClick={onClose}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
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

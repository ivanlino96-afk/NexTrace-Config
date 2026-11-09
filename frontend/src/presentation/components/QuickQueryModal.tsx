import React, { useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Terminal, Loader2, CheckCircle2, XCircle, Database, ChevronDown } from 'lucide-react';
import { LineCell, LineGroup, LineOperation, DbConfig, SpDebugResult } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';

type Phase = 'input' | 'executing' | 'success' | 'error';

interface Props {
  cells: LineCell[];
  groups: LineGroup[];
  operations: LineOperation[];
  dbConfig: DbConfig | null;
  onClose: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

export default function QuickQueryModal({ cells, groups, operations, dbConfig, onClose, onToast }: Props) {
  const [phase, setPhase] = useState<Phase>('input');
  const abortRef = useRef<AbortController | null>(null);
  const [selectedCellId, setSelectedCellId] = useState<number | ''>('');
  const [stationMode, setStationMode] = useState<'all' | 'single'>('all');
  const [selectedStation, setSelectedStation] = useState<string>('');
  const [selectedDb, setSelectedDb] = useState<string>('');
  const [result, setResult] = useState<SpDebugResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const dbList = useMemo(() => {
    if (!dbConfig?.availableDatabases) return [];
    const raw = dbConfig.availableDatabases.trim();
    if (raw.startsWith('[')) {
      try { return JSON.parse(raw) as string[]; } catch { /* fall through */ }
    }
    return raw.split(',').map((d: string) => d.trim()).filter(Boolean);
  }, [dbConfig]);

  const stationsForCell = useMemo(() => {
    if (selectedCellId === '') return [];
    const groupIds = new Set(
      groups.filter(g => g.id_CELL === selectedCellId).map(g => g.id)
    );
    return [...new Set(
      operations
        .filter(op => groupIds.has(op.id_GROUP) && op.Deleted === 0)
        .map(op => op.StationID)
    )].sort();
  }, [selectedCellId, groups, operations]);

  const handleCellChange = (cellId: number | '') => {
    setSelectedCellId(cellId);
    setSelectedStation('');
    setStationMode('all');
  };

  const stationIds = stationMode === 'all' ? stationsForCell : (selectedStation ? [selectedStation] : []);

  const previewSql = stationIds.length > 0 && selectedDb
    ? `WITH UltimoRegistro AS\n(\n    SELECT *,\n           ROW_NUMBER() OVER (\n               PARTITION BY StationID\n               ORDER BY [Timestamp] DESC\n           ) AS rn\n    FROM [${selectedDb}].[dbo].[_status_backup] WITH (NOLOCK)\n    WHERE StationID IN (\n        ${stationIds.map(s => `'${s}'`).join(',\n        ')}\n    )\n)\nSELECT * FROM UltimoRegistro WHERE rn = 1\nORDER BY StationID;`
    : '';

  const canExecute = selectedCellId !== ''
    && selectedDb !== ''
    && stationsForCell.length > 0
    && (stationMode === 'all' || selectedStation !== '');

  const handleExecute = async () => {
    if (!canExecute) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase('executing');
    try {
      const res = await ApiService.executeQuickQuery({ station_ids: stationIds, database: selectedDb }, ctrl.signal);
      setResult(res);
      setPhase('success');
      onToast(`Query executed — ${res.result_sets[0]?.rows?.length ?? 0} record(s) found.`, 'success');
    } catch (e: unknown) {
      if ((e as Error).name === 'AbortError') { setPhase('input'); return; }
      setErrorMsg(e instanceof Error ? e.message : 'Unknown error executing the query.');
      setPhase('error');
    } finally {
      abortRef.current = null;
    }
  };

  const resultSet = result?.result_sets?.[0];

  return (
    <AnimatePresence>
      <motion.div
        key="qqm-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[9100] bg-black/50 backdrop-blur-sm"
        onClick={phase !== 'executing' ? onClose : undefined}
      />
      <div className="fixed inset-0 z-[9200] flex items-center justify-center p-4 pointer-events-none">
        <motion.div
          key="qqm-card"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-lg pointer-events-auto flex flex-col max-h-[90vh] overflow-hidden"
        >
          {/* Header */}
          <div className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-50 dark:bg-cyan-950/30 flex items-center justify-center">
              <Terminal className="w-5 h-5 text-cyan-600" />
            </div>
            <div className="flex-1">
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 tracking-tight">Quick Query</h2>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-widest mt-0.5">
                _status_backup · latest record per station
              </p>
            </div>
            {phase !== 'executing' && (
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center transition-all"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            )}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto">
            <AnimatePresence mode="wait">

              {/* ── Input ── */}
              {phase === 'input' && (
                <motion.div
                  key="phase-input"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.15 }}
                  className="px-6 py-5 space-y-4"
                >
                  {/* Cell selector */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                      Cell
                    </label>
                    <div className="relative">
                      <select
                        value={selectedCellId}
                        onChange={e => handleCellChange(e.target.value === '' ? '' : Number(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all"
                      >
                        <option value="">Select a cell…</option>
                        {cells.map(c => (
                          <option key={c.ID} value={c.ID}>{c.NAME}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>

                  {/* Station mode */}
                  {selectedCellId !== '' && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-2"
                    >
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                        Stations — {stationsForCell.length} in cell
                      </label>

                      {stationsForCell.length === 0 ? (
                        <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold px-1">
                          No active stations registered in this cell.
                        </p>
                      ) : (
                        <>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setStationMode('all')}
                              className={`flex-1 py-2 rounded-xl text-[10px] font-bold transition-all border ${
                                stationMode === 'all'
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                              }`}
                            >
                              All ({stationsForCell.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setStationMode('single')}
                              className={`flex-1 py-2 rounded-xl text-[10px] font-bold transition-all border ${
                                stationMode === 'single'
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                              }`}
                            >
                              One station
                            </button>
                          </div>

                          <AnimatePresence>
                            {stationMode === 'single' && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                className="relative overflow-hidden"
                              >
                                <select
                                  value={selectedStation}
                                  onChange={e => setSelectedStation(e.target.value)}
                                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all"
                                >
                                  <option value="">Select StationID…</option>
                                  {stationsForCell.map(s => (
                                    <option key={s} value={s}>{s}</option>
                                  ))}
                                </select>
                                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      )}
                    </motion.div>
                  )}

                  {/* Database selector */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Database className="w-3 h-3" />
                      Target database
                    </label>
                    {dbList.length > 0 ? (
                      <div className="relative">
                        <select
                          value={selectedDb}
                          onChange={e => setSelectedDb(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all"
                        >
                          <option value="">Select database…</option>
                          {dbList.map(db => (
                            <option key={db} value={db}>{db}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={selectedDb}
                        onChange={e => setSelectedDb(e.target.value)}
                        placeholder="E.g: CD6_Jackets"
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all placeholder:text-slate-400"
                      />
                    )}
                  </div>

                  {/* SQL preview */}
                  <AnimatePresence>
                    {previewSql && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700"
                      >
                        <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                          <div className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                          <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          <span className="ml-1.5 text-[9px] font-mono text-slate-500 flex-1">
                            {selectedDb} · _status_backup · {stationIds.length} station{stationIds.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                        <pre className="text-[9px] font-mono text-emerald-400 bg-slate-950 px-4 py-3 overflow-x-auto max-h-44 leading-relaxed whitespace-pre">
                          {previewSql}
                        </pre>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}

              {/* ── Executing ── */}
              {phase === 'executing' && (
                <motion.div
                  key="phase-executing"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.15 }}
                  className="px-6 py-10 flex flex-col items-center gap-6"
                >
                  <motion.div
                    animate={{ scale: [1, 1.07, 1] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="w-16 h-16 rounded-3xl bg-black flex items-center justify-center shadow-lg"
                  >
                    <Terminal className="w-8 h-8 text-emerald-400" />
                  </motion.div>

                  <div className="text-center space-y-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Running Quick Query…
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold">
                      Querying{' '}
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        [{selectedDb}].[dbo].[_status_backup]
                      </span>
                    </p>
                  </div>

                  <div className="w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                    <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-2">
                      <Loader2 className="w-3 h-3 text-emerald-400 animate-spin" />
                      <span className="text-[9px] font-mono text-slate-500 flex-1">
                        {selectedDb} · _status_backup · WITH (NOLOCK)
                      </span>
                    </div>
                    <div className="bg-slate-950 px-4 py-3 space-y-1.5">
                      <p className="text-[10px] font-mono text-slate-500 leading-relaxed">
                        <span className="text-slate-600">▸</span>{' '}
                        <span className="text-sky-400">WITH UltimoRegistro AS</span>
                        {' (CTE)'}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 leading-relaxed">
                        <span className="text-slate-700">▸</span>{' '}
                        <span className="text-sky-400">ROW_NUMBER() OVER</span>
                        {' PARTITION BY StationID · ORDER BY [Timestamp] DESC'}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 leading-relaxed">
                        <span className="text-slate-700">▸</span>{' '}
                        <span className="text-amber-400">WHERE StationID IN</span>
                        {' ('}
                        <span className="text-slate-400">
                          {stationIds.length} station{stationIds.length !== 1 ? 's' : ''}
                        </span>
                        {')'}
                      </p>
                      <p className="text-[10px] font-mono text-slate-600 leading-relaxed">
                        <span className="text-slate-700">▸</span>{' '}
                        <span className="text-sky-400">SELECT *</span>
                        {' WHERE rn = 1 '}
                        <span className="text-slate-500">ORDER BY StationID</span>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => abortRef.current?.abort()}
                    className="bg-rose-600 hover:bg-rose-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Stop
                  </button>
                </motion.div>
              )}

              {/* ── Success ── */}
              {phase === 'success' && resultSet && (
                <motion.div
                  key="phase-success"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.15 }}
                  className="px-6 py-6 flex flex-col gap-4"
                >
                  <div className="flex items-center gap-3">
                    <motion.div
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                      className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center shrink-0"
                    >
                      <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                    </motion.div>
                    <div>
                      <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                        {resultSet.rows.length} record{resultSet.rows.length !== 1 ? 's' : ''} found
                      </p>
                      <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                        [{selectedDb}].[dbo].[_status_backup]
                      </p>
                    </div>
                  </div>

                  {resultSet.rows.length > 0 ? (
                    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                      <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span className="text-[9px] font-mono text-slate-500 flex-1">
                          _status_backup · latest record · WHERE rn = 1
                        </span>
                      </div>
                      <div className="overflow-auto max-h-72 bg-slate-950">
                        <table className="text-[9px] font-mono w-full border-collapse">
                          <thead>
                            <tr className="bg-slate-900 sticky top-0">
                              {resultSet.columns.map(col => (
                                <th
                                  key={col}
                                  className="px-2.5 py-2 text-left text-slate-400 whitespace-nowrap border-b border-slate-700 font-semibold"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {resultSet.rows.map((row, i) => (
                              <tr
                                key={i}
                                className={`border-b border-slate-800/50 ${i % 2 === 1 ? 'bg-slate-900/30' : ''}`}
                              >
                                {resultSet.columns.map(col => (
                                  <td key={col} className="px-2.5 py-1.5 text-emerald-400 whitespace-nowrap">
                                    {row[col] !== null && row[col] !== undefined
                                      ? row[col]
                                      : <span className="text-slate-600">NULL</span>}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 px-4 py-3 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                      No records found for the selected stations.
                    </div>
                  )}
                </motion.div>
              )}

              {/* ── Error ── */}
              {phase === 'error' && (
                <motion.div
                  key="phase-error"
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
                    className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-950/30 flex items-center justify-center"
                  >
                    <XCircle className="w-8 h-8 text-rose-500" />
                  </motion.div>

                  <div className="text-center space-y-1">
                    <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                      Error executing the query
                    </p>
                    <p className="text-[10px] text-slate-400 font-semibold">
                      Database:{' '}
                      <span className="font-mono text-slate-600 dark:text-slate-300">{selectedDb}</span>
                    </p>
                  </div>

                  <div className="w-full rounded-xl overflow-hidden border border-rose-100 dark:border-rose-900/30 bg-rose-50 dark:bg-rose-950/20">
                    <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                      <XCircle className="w-3 h-3 text-rose-400" />
                      <span className="text-[9px] font-mono text-slate-500">
                        error · _status_backup
                      </span>
                    </div>
                    <p className="px-4 py-3 text-[10px] font-mono text-rose-600 dark:text-rose-400 leading-relaxed break-words">
                      {errorMsg}
                    </p>
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </div>

          {/* Footer */}
          <div className="px-6 pb-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
            {phase === 'input' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecute}
                  disabled={!canExecute}
                  className="bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:shadow-none disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Run Query
                </button>
              </>
            )}
            {phase === 'success' && (
              <button
                type="button"
                onClick={onClose}
                className="ml-auto bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
              >
                Close
              </button>
            )}
            {phase === 'error' && (
              <>
                <button
                  type="button"
                  onClick={() => setPhase('input')}
                  className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95"
                >
                  Close
                </button>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

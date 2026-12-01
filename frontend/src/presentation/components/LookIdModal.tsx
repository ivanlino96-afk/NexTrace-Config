import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Search, Loader2, AlertTriangle, CheckCircle2, Copy } from 'lucide-react';
import { repairGluedTokens } from '../../domain/dataStringParser';
import { ApiService } from '../../data/datasources/api';
import { TraceBufferFullRecord } from '../../domain/entities';

interface DataRow {
  pos: number;
  header: string;
  value: string;
  issue: 'Empty header' | 'Numeric header' | 'Duplicate' | 'Missing comma (auto-repaired)' | null;
}

function parseDataString(raw: string): DataRow[] {
  const { parts, repairedIdx } = repairGluedTokens(raw);
  const rows: DataRow[] = [];
  for (let i = 0; i < parts.length - 1; i += 2) {
    const header = parts[i] ?? '';
    const value  = parts[i + 1] ?? '';
    const issue: DataRow['issue'] = !header
      ? 'Empty header'
      : /^\d+$/.test(header)
        ? 'Numeric header'
        : rows.some(r => r.header === header && r.issue !== 'Empty header')
          ? 'Duplicate'
          : repairedIdx.has(i)
            ? 'Missing comma (auto-repaired)'
            : null;
    rows.push({ pos: i / 2 + 1, header, value, issue });
  }
  return rows;
}

interface Props {
  onClose: () => void;
}

const META_FIELDS: { key: keyof TraceBufferFullRecord; label: string }[] = [
  { key: 'StationID', label: 'Station ID' },
  { key: 'StationOP', label: 'Station OP' },
  { key: 'PLCID', label: 'PLC ID' },
  { key: 'Timestamp', label: 'Timestamp' },
  { key: 'Serial', label: 'Serial' },
  { key: 'Model', label: 'Model' },
  { key: 'PN', label: 'PN' },
  { key: 'DataFunction', label: 'Data Function' },
  { key: 'Status', label: 'Status' },
  { key: 'PLC_Status', label: 'PLC Status' },
  { key: 'COUNTER', label: 'Counter' },
  { key: 'PREPROCESSING', label: 'Preprocessing' },
  { key: 'PROCESSING_ERROR', label: 'Processing Error' },
  { key: 'GUID', label: 'GUID' },
];

export default function LookIdModal({ onClose }: Props) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<TraceBufferFullRecord | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const copyValue = (text: string, idx: number) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(idx);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  const runSearch = async () => {
    const id = parseInt(input.trim());
    if (isNaN(id)) { setError('Enter a valid numeric ID.'); return; }
    setLoading(true);
    setError(null);
    setRecord(null);
    try {
      const r = await ApiService.getBufferRecordFull(id);
      setRecord(r);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const raw  = record?.DATA ?? '';
  const parts = raw ? raw.split(',') : [];
  const rows  = raw ? parseDataString(raw) : [];
  const isOdd = parts.length > 0 && parts.length % 2 !== 0;

  return (
    <div
      className="fixed inset-0 z-[9100] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        onClick={e => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-2xl mx-4 flex flex-col overflow-hidden max-h-[82vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-slate-100 dark:border-neutral-800 shrink-0">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-neutral-500 font-mono mb-0.5">
              BUFFER TABLE
            </p>
            <p className="text-[15px] font-black tracking-tight text-slate-800 dark:text-neutral-100">
              Look ID
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-neutral-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-8 py-6 space-y-5">
          {/* Input */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-2">
              TA_BUFFER_TABLE ID
            </p>
            <div className="flex gap-2">
              <input
                autoFocus
                type="text"
                inputMode="numeric"
                value={input}
                onChange={e => { setInput(e.target.value); setError(null); }}
                onKeyDown={e => { if (e.key === 'Enter') void runSearch(); }}
                placeholder="Paste the record ID, e.g. 10865287"
                className="flex-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[12px] font-mono text-slate-700 dark:text-neutral-200 placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-50 dark:focus:ring-sky-900/20 transition-all"
              />
              <button
                onClick={() => void runSearch()}
                disabled={loading || !input.trim()}
                className="px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center gap-2 text-[12px] font-bold transition-colors cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Search
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <p className="text-[12px] font-semibold text-rose-700 dark:text-rose-400">{error}</p>
            </div>
          )}

          {/* Results */}
          <AnimatePresence mode="wait">
            {record ? (
              <motion.div
                key="results"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="space-y-5"
              >
                {/* Metadata grid */}
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-2">
                    Record metadata — ID {record.ID}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {META_FIELDS.map(({ key, label }) => {
                      const val = record[key];
                      const display = val === null || val === undefined || val === '' ? '—' : String(val);
                      return (
                        <div
                          key={key}
                          className="rounded-xl border border-slate-100 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60 px-3 py-2"
                        >
                          <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 leading-tight">
                            {label}
                          </p>
                          <p className="text-[12px] font-mono font-semibold text-slate-700 dark:text-neutral-200 truncate" title={display}>
                            {display}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Odd-token warning */}
                {isOdd && (
                  <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <p className="text-[12px] font-semibold text-amber-700 dark:text-amber-400">
                      The DATA string has <span className="font-mono font-bold">{parts.length}</span> tokens (odd number) —
                      header/value pair count is broken (error 11).
                    </p>
                  </div>
                )}

                {/* Token map table */}
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-2">
                    DATA — token map
                  </p>
                  {rows.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-neutral-700 p-4 text-[12px] text-slate-400 dark:text-neutral-500">
                      No DATA string on this record.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-neutral-800">
                      <table className="w-full text-[12px]">
                        <thead>
                          <tr className="border-b border-slate-100 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60">
                            {['#', 'Header', 'Value', 'Status'].map(h => (
                              <th
                                key={h}
                                className="text-left px-4 py-2.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map(row => (
                            <tr
                              key={row.pos}
                              className={`border-b border-slate-50 dark:border-neutral-800/40 last:border-0 ${
                                row.issue ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''
                              }`}
                            >
                              <td className="px-4 py-2.5 text-slate-400 dark:text-neutral-600 font-mono tabular-nums text-[11px]">
                                {row.pos}
                              </td>
                              <td className="px-4 py-2.5">
                                {row.header
                                  ? (
                                    <span className={`font-mono font-semibold ${
                                      row.issue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-neutral-200'
                                    }`}>
                                      {row.header}
                                    </span>
                                  ) : (
                                    <span className="italic text-slate-300 dark:text-neutral-600 text-[11px]">empty</span>
                                  )
                                }
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-1.5 group">
                                  <span
                                    className="font-mono text-slate-500 dark:text-neutral-400 max-w-[200px] truncate"
                                    title={row.value}
                                  >
                                    {row.value || <span className="not-italic text-slate-300 dark:text-neutral-700">—</span>}
                                  </span>
                                  {row.value && (
                                    <button
                                      onClick={() => copyValue(row.value, row.pos)}
                                      className="opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                                    >
                                      {copied === row.pos
                                        ? <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                                        : <Copy className="w-3 h-3 text-slate-400" />
                                      }
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-2.5">
                                {row.issue ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400">
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                    {row.issue}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    OK
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </motion.div>
            ) : (
              !loading && !error && (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col items-center gap-2 py-8 text-center"
                >
                  <Search className="w-8 h-8 text-slate-300 dark:text-neutral-700" />
                  <p className="text-[12px] text-slate-400 dark:text-neutral-600">
                    Paste a TA_BUFFER_TABLE ID to see the full record
                  </p>
                </motion.div>
              )
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

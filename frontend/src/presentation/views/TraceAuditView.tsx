import { useState, useCallback, useMemo, ReactNode, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search, AlertCircle, CheckCircle2, ChevronDown, ChevronRight,
  Download, RefreshCw, Loader2, Database, Zap, List, Settings2,
  Copy, Check, BarChart3, FileText, Clock, TrendingDown
} from 'lucide-react';

import { ApiService } from '../../data/datasources/api';
import {
  TraceBufferTotals, TraceBufferByStation, TraceActiveError,
  TraceMappingAnalysis, TraceDataRow, TraceErrorSample,
  TraceMappingRow, TraceAuditGroup, TraceErrorCodeSummary,
  TraceBufferRecord
} from '../../domain/entities';
import { ToastType } from '../components/Toast';

interface Props {
  onToast: (msg: string, type: ToastType) => void;
  dbName: string;
}

// ── Constants ────────────────────────────────────────────────────────────────

const _NUMERIC_KW = new Set([
  "TORQUE", "ANGLE", "FORCE", "CURRENT", "PRESSURE", "SPEED",
  "TEMPERATURE", "TEMP", "TIME", "DISTANCE", "HEIGHT", "WIDTH",
  "WEIGHT", "LOAD", "VOLTAGE", "POWER", "RPM", "FLOW", "STROKE",
  "COUNT", "CYCLE", "DEPTH", "DIAMETER", "RADIUS", "POSITION",
  "VALUE", "MEASURE", "DISPLACEMENT", "GRADIENT", "FREQ",
  "FREQUENCY", "AMPLITUDE", "DURATION", "RATE", "RATIO",
  "LEVEL", "LIMIT", "RESISTANCE", "MASS", "LENGTH", "AREA",
]);

const _FTQ_KW = new Set([
  "RESULT", "STATUS", "PASS", "FAIL", "OK", "NG", "ERROR", "TEST",
  "QUALITY", "JUDGMENT", "JUDGE", "DECISION", "VERDICT",
]);

// ── Utility functions ─────────────────────────────────────────────────────────

function parseDataString(raw: string): TraceDataRow[] {
  const parts = raw.split(',');
  const rows: TraceDataRow[] = [];
  for (let i = 0; i < parts.length - 1; i += 2) {
    const header = parts[i]?.trim() ?? '';
    const value = parts[i + 1]?.trim() ?? '';
    const issue = !header
      ? 'Header vacío'
      : /^\d+$/.test(header)
        ? 'Header numérico'
        : rows.some(r => r.header === header)
          ? 'Duplicado'
          : null;
    rows.push({
      pos: i / 2,
      header,
      value,
      is_numeric: !isNaN(Number(value)) && value !== '',
      issue,
    });
  }
  return rows;
}

function autoDetectNumeric(header: string, sampleValue: string): boolean {
  const up = header.toUpperCase();
  if (_NUMERIC_KW.has(up)) return true;
  if ([..._NUMERIC_KW].some(k => up.includes(k))) return true;
  if (/\[.+\]/.test(header)) return true;
  if (!isNaN(Number(sampleValue)) && sampleValue !== '') return true;
  return false;
}

function autoDetectFtq(header: string): boolean {
  const up = header.toUpperCase();
  return _FTQ_KW.has(up) || [..._FTQ_KW].some(k => up.includes(k));
}

function calcNameInTable(offset: number, idx: number): string {
  return String(offset + idx).padStart(3, '0');
}

function buildInsertSql(
  groupId: number,
  rows: EditableMapRow[],
  offset: number
): string {
  const cols = [
    'id_GROUP', 'NAME_IN_HEADER', 'NAME_IN_TABLE', 'DISPLAY_NAME', 'POSITION',
    'FTC', 'TYPE', 'FTQ_Error', 'FTQ_ErrorGroup', 'FTQ_TestOrder',
    'Report', 'AssemblyName', 'Numeric', 'Multiplier', 'UOMCode', 'Y_Axis', 'X_Axis',
  ];
  const v = (val: string | number | null | boolean): string => {
    if (val === null || val === undefined || val === '') return 'NULL';
    if (typeof val === 'boolean') return val ? '1' : '0';
    if (typeof val === 'number') return String(val);
    const s = String(val).trim();
    if (s === '' || s.toUpperCase() === 'NONE') return 'NULL';
    return "'" + s.replace(/'/g, "''") + "'";
  };
  const colList = cols.map(c => `[${c}]`).join(',\n         ');
  const valueRows = rows.map((row, idx) => {
    const name_in_table = calcNameInTable(offset, idx);
    const vals = [
      String(groupId),
      v(row.NAME_IN_HEADER),
      v(name_in_table),
      v(row.DISPLAY_NAME || row.NAME_IN_HEADER),
      String(idx + 1),
      '0',
      v(row.TYPE || null),
      row.FTQ_Error ? '1' : '0',
      'NULL',
      'NULL',
      '1',
      'NULL',
      row.Numeric ? '1' : '0',
      '1.0',
      'NULL',
      '1',
      '0',
    ];
    return '    (' + vals.join(', ') + ')';
  });
  return `INSERT INTO [dbo].[TA_LINE_OPERATION_MAP]\n       (${colList})\nVALUES\n${valueRows.join(',\n')};`;
}

function buildResetSql(stationOp: number | string, errorCode: number): string {
  return (
    `UPDATE [dbo].[TA_BUFFER_TABLE]\n` +
    `SET    PROCESSING_ERROR = 0\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR = ${errorCode};\n\n` +
    `-- Opcional: acotar a un rango de fechas:\n` +
    `--   AND Timestamp >= '2024-01-01'\n` +
    `--   AND Timestamp <  '2025-01-01'`
  );
}

function buildFixDataSql(
  raw: string,
  edits: FixDataEdit[],
  stationOp: number | string
): string {
  const parts = raw.split(',');
  const pairs: [string, string][] = [];
  for (let i = 0; i < parts.length - 1; i += 2) {
    pairs.push([parts[i]?.trim() ?? '', parts[i + 1]?.trim() ?? '']);
  }

  const replacements: [string, string][] = [];
  const seen = new Set<string>();

  for (const edit of edits) {
    if (edit.pos >= pairs.length) continue;
    const [rawH, rawV] = pairs[edit.pos];
    if (edit.delete) {
      const pat = `${rawH},${rawV},`;
      if (!seen.has(pat)) {
        seen.add(pat);
        replacements.push([pat, '']);
      }
    } else if (edit.newHeader && edit.newHeader !== rawH) {
      replacements.push([`${rawH},`, `${edit.newHeader},`]);
    }
  }

  if (!replacements.length) return '-- No hay cambios seleccionados';

  let expr = 'DATA';
  for (const [old, nw] of replacements) {
    const o = old.replace(/'/g, "''");
    const n = nw.replace(/'/g, "''");
    expr = `REPLACE(${expr}, '${o}', '${n}')`;
  }

  return (
    `UPDATE [dbo].[TA_BUFFER_TABLE]\n` +
    `SET    DATA             = ${expr}\n` +
    `WHERE  StationOP        = ${parseInt(String(stationOp))}\n` +
    `  AND  PROCESSING_ERROR <> 0;`
  );
}

// ── Local types ───────────────────────────────────────────────────────────────

type TabKey = 'dashboard' | 'audit' | 'mapping_config';

interface EditableMapRow {
  NAME_IN_HEADER: string;
  DISPLAY_NAME: string;
  TYPE: string;
  FTQ_Error: boolean;
  Numeric: boolean;
}

interface FixDataEdit {
  pos: number;
  delete: boolean;
  newHeader: string;
}

interface AnalysisState {
  loading: boolean;
  result: TraceMappingAnalysis | null;
  rawData: string;
  dataRows: TraceDataRow[];
  error: string | null;
  insertSql: string;
  resetSql: string;
  nextOffset: number;
  editRows: EditableMapRow[];
  fixEdits: FixDataEdit[];
  fixSql: string;
  sqlExecuted: boolean;
  resetExecuted: boolean;
  fixExecuted: boolean;
}

function initAnalysis(): AnalysisState {
  return {
    loading: false, result: null, rawData: '', dataRows: [],
    error: null, insertSql: '', resetSql: '', nextOffset: 0,
    editRows: [], fixEdits: [], fixSql: '', sqlExecuted: false,
    resetExecuted: false, fixExecuted: false,
  };
}

// ── Sub-components ────────────────────────────────────────────────────────────

type KpiAccent = 'sky' | 'slate' | 'rose' | 'emerald';

const KPI_ACCENT: Record<KpiAccent, string> = {
  sky:     'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400',
  slate:   'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400',
  rose:    'bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400',
  emerald: 'bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400',
};

function KpiCard({ label, value, sub, icon, accent = 'sky' }: {
  label: string; value: string | number; sub?: string;
  icon: ReactNode; accent?: KpiAccent;
}) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5 flex items-center gap-4">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${KPI_ACCENT[accent]}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 leading-none">{label}</p>
        <p className="text-[22px] font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums leading-tight mt-1 tracking-tight">{value}</p>
        {sub && <p className="text-[10px] text-neutral-400 font-mono truncate mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function SqlBox({ sql, onExec, loading, done, label }: {
  sql: string; onExec: () => void; loading: boolean; done: boolean; label: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">{label}</span>
        <button onClick={copy} className="flex items-center gap-1 text-[10px] font-semibold text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors cursor-pointer">
          {copied ? <Check className="w-3 h-3 text-teal-500" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="p-4 text-[11px] font-mono text-neutral-300 overflow-x-auto bg-neutral-900 max-h-48 leading-relaxed whitespace-pre-wrap break-all">
        {sql}
      </pre>
      <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60 flex justify-end">
        {done ? (
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-teal-600 dark:text-teal-400">
            <CheckCircle2 className="w-4 h-4" /> Ejecutado
          </span>
        ) : (
          <button
            onClick={onExec}
            disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-full px-5 py-2 text-[13px] font-semibold shadow-sm transition-all active:scale-95 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
            Ejecutar
          </button>
        )}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function TraceAuditView({ onToast, dbName }: Props) {
  const [tab, setTab] = useState<TabKey>('dashboard');

  // Tab 1 — Dashboard
  const [totals, setTotals] = useState<TraceBufferTotals | null>(null);
  const [loadingTotals, setLoadingTotals] = useState(false);
  const [stations, setStations] = useState<TraceBufferByStation[]>([]);
  const [loadingStations, setLoadingStations] = useState(false);
  const [errorCodes, setErrorCodes] = useState<TraceErrorCodeSummary[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [bufferRecords, setBufferRecords] = useState<TraceBufferRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [selectedErrorCode, setSelectedErrorCode] = useState<number | null | 'all'>('all');

  // Tab 2 — Audit
  const [searchOp, setSearchOp] = useState('');
  const [activeOp, setActiveOp] = useState<number | null>(null);
  const [errors, setErrors] = useState<TraceActiveError[]>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [expandedError, setExpandedError] = useState<number | null>(null);
  const [samples, setSamples] = useState<Record<number, TraceErrorSample[]>>({});
  const [analysis, setAnalysis] = useState<Record<number, AnalysisState>>({});
  const [execLoading, setExecLoading] = useState<Record<string, boolean>>({});

  // Tab 3 — Mapping config
  const [groups, setGroups] = useState<TraceAuditGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [mappingRows, setMappingRows] = useState<TraceMappingRow[]>([]);
  const [loadingMapping, setLoadingMapping] = useState(false);
  const [mappingFilter, setMappingFilter] = useState('');

  // ── Tab 1 handlers ──────────────────────────────────────────────────────────

  const loadTotals = useCallback(async () => {
    setLoadingTotals(true);
    try {
      const t = await ApiService.getTraceBufferTotals();
      setTotals(t);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingTotals(false);
    }
  }, [onToast]);

  const loadStations = useCallback(async () => {
    setLoadingStations(true);
    try {
      const s = await ApiService.getTraceBufferByStation();
      setStations(s);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingStations(false);
    }
  }, [onToast]);

  const loadErrorCodes = useCallback(async () => {
    setLoadingCodes(true);
    try {
      const codes = await ApiService.getTraceErrorCodeSummary();
      setErrorCodes(codes);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingCodes(false);
    }
  }, [onToast]);

  const loadBufferRecords = useCallback(async () => {
    setLoadingRecords(true);
    try {
      const records = await ApiService.getTraceBufferRecords();
      setBufferRecords(records);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingRecords(false);
    }
  }, [onToast]);

  const uniqueCodes = useMemo(() => {
    const codes = new Set(bufferRecords.map(r => r.Error_Code).filter(c => c !== null) as number[]);
    return Array.from(codes).sort((a, b) => a - b);
  }, [bufferRecords]);

  const filteredRecords = useMemo(() => {
    if (selectedErrorCode === 'all') return bufferRecords;
    return bufferRecords.filter(r => r.Error_Code === selectedErrorCode);
  }, [bufferRecords, selectedErrorCode]);

  const handleErrorCodeFilter = useCallback((code: number | null | 'all') => {
    setSelectedErrorCode(code);
  }, []);

  // Load totals on first tab render
  const [tabInited, setTabInited] = useState<Record<TabKey, boolean>>({
    dashboard: false, audit: false, mapping_config: false,
  });

  const switchTab = (t: TabKey) => {
    setTab(t);
    if (!tabInited[t]) {
      setTabInited(prev => ({ ...prev, [t]: true }));
      if (t === 'dashboard') { loadTotals(); loadErrorCodes(); loadStations(); loadBufferRecords(); }
      if (t === 'mapping_config') loadGroupsForTab3();
    }
  };

  // auto-load dashboard on mount
  useEffect(() => {
    if (!tabInited.dashboard) {
      setTabInited(prev => ({ ...prev, dashboard: true }));
      loadTotals();
      loadErrorCodes();
      loadStations();
      loadBufferRecords();
    }
  }, []);

  // ── Tab 2 handlers ──────────────────────────────────────────────────────────

  const searchErrors = useCallback(async () => {
    const op = parseInt(searchOp.trim());
    if (isNaN(op)) { onToast('Ingresa un StationOP numérico válido.', 'error'); return; }
    setActiveOp(op);
    setLoadingErrors(true);
    setErrors([]);
    setExpandedError(null);
    try {
      const e = await ApiService.getTraceActiveErrors(op);
      setErrors(e);
      if (e.length === 0) onToast(`No hay errores activos para StationOP ${op}.`, 'info');
    } catch (err: unknown) {
      onToast((err as Error).message, 'error');
    } finally {
      setLoadingErrors(false);
    }
  }, [searchOp, onToast]);

  const toggleError = useCallback(async (errRow: TraceActiveError) => {
    const code = errRow.Error_Code;
    if (expandedError === code) { setExpandedError(null); return; }
    setExpandedError(code);
    if (!samples[code] && activeOp !== null) {
      try {
        const s = await ApiService.getTraceErrorSamples(activeOp, code);
        setSamples(prev => ({ ...prev, [code]: s }));
      } catch { /* non-critical */ }
    }
  }, [expandedError, samples, activeOp]);

  const analyzeError = useCallback(async (errRow: TraceActiveError) => {
    const code = errRow.Error_Code;
    setAnalysis(prev => ({ ...prev, [code]: { ...initAnalysis(), loading: true } }));
    try {
      const rawRes = await ApiService.getTraceDataRaw(errRow.Oldest_ID);
      const raw = rawRes.data;
      const dataRows = parseDataString(raw);
      const result = await ApiService.analyzeTraceMapping(errRow.Oldest_ID);

      const onlyInData = result.diff.filter(d => d.Status === 'Only in data!');
      const groupId = result.group_id;
      let nextOffset = 0;
      if (groupId && onlyInData.length > 0) {
        try {
          const nxt = await ApiService.getTraceNextPosition(groupId);
          nextOffset = nxt.next_position;
        } catch { /* use 0 */ }
      }

      const editRows: EditableMapRow[] = onlyInData.map(d => ({
        NAME_IN_HEADER: d.Name || '',
        DISPLAY_NAME: d.Name || '',
        TYPE: '',
        FTQ_Error: autoDetectFtq(d.Name || ''),
        Numeric: autoDetectNumeric(d.Name || '', ''),
      }));

      const insertSql = (groupId && editRows.length > 0)
        ? buildInsertSql(groupId, editRows, nextOffset)
        : '';

      const resetSql = (activeOp !== null)
        ? buildResetSql(activeOp, code)
        : '';

      const fixEdits: FixDataEdit[] = dataRows.map(r => ({
        pos: r.pos,
        delete: false,
        newHeader: r.header,
      }));

      setAnalysis(prev => ({
        ...prev,
        [code]: {
          loading: false, result, rawData: raw, dataRows, error: null,
          insertSql, resetSql, nextOffset, editRows, fixEdits,
          fixSql: buildFixDataSql(raw, fixEdits.filter(f => f.delete || f.newHeader !== dataRows[f.pos]?.header), activeOp ?? 0),
          sqlExecuted: false, resetExecuted: false, fixExecuted: false,
        },
      }));
    } catch (err: unknown) {
      setAnalysis(prev => ({
        ...prev,
        [code]: { ...initAnalysis(), error: (err as Error).message },
      }));
    }
  }, [activeOp]);

  const updateEditRow = (code: number, idx: number, field: keyof EditableMapRow, val: string | boolean) => {
    setAnalysis(prev => {
      const a = prev[code];
      if (!a) return prev;
      const editRows = a.editRows.map((r, i) => i === idx ? { ...r, [field]: val } : r);
      const insertSql = (a.result?.group_id && editRows.length > 0)
        ? buildInsertSql(a.result.group_id, editRows, a.nextOffset)
        : '';
      return { ...prev, [code]: { ...a, editRows, insertSql } };
    });
  };

  const updateFixEdit = (code: number, pos: number, field: 'delete' | 'newHeader', val: boolean | string) => {
    setAnalysis(prev => {
      const a = prev[code];
      if (!a) return prev;
      const fixEdits = a.fixEdits.map(f => f.pos === pos ? { ...f, [field]: val } : f);
      const changed = fixEdits.filter(f => f.delete || f.newHeader !== (a.dataRows[f.pos]?.header ?? ''));
      const fixSql = buildFixDataSql(a.rawData, changed, activeOp ?? 0);
      return { ...prev, [code]: { ...a, fixEdits, fixSql } };
    });
  };

  const execSql = useCallback(async (key: string, sql: string, onDone: () => void) => {
    setExecLoading(prev => ({ ...prev, [key]: true }));
    try {
      const res = await ApiService.runTraceAuditSql(sql);
      onToast(`Ejecutado correctamente. Filas afectadas: ${res.rows_affected}.`, 'success');
      onDone();
    } catch (err: unknown) {
      onToast((err as Error).message, 'error');
    } finally {
      setExecLoading(prev => ({ ...prev, [key]: false }));
    }
  }, [onToast]);

  // ── Tab 3 handlers ──────────────────────────────────────────────────────────

  const loadGroupsForTab3 = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const g = await ApiService.getTraceAuditGroups();
      setGroups(g);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingGroups(false);
    }
  }, [onToast]);

  const loadMapping = useCallback(async () => {
    if (selectedGroupId === null) return;
    setLoadingMapping(true);
    try {
      const rows = await ApiService.getTraceMappingForGroup(selectedGroupId);
      setMappingRows(rows);
    } catch (e: unknown) {
      onToast((e as Error).message, 'error');
    } finally {
      setLoadingMapping(false);
    }
  }, [selectedGroupId, onToast]);

  const filteredMapping = useMemo(() => {
    if (!mappingFilter) return mappingRows;
    const f = mappingFilter.toLowerCase();
    return mappingRows.filter(r =>
      r.NAME_IN_HEADER.toLowerCase().includes(f) ||
      (r.DISPLAY_NAME || '').toLowerCase().includes(f)
    );
  }, [mappingRows, mappingFilter]);

  const exportCsv = () => {
    const cols = ['ID', 'NAME_IN_HEADER', 'NAME_IN_TABLE', 'DISPLAY_NAME', 'POSITION', 'TYPE', 'FTC', 'FTQ_Error', 'FTQ_ErrorGroup', 'Report', 'AssemblyName', 'Numeric', 'Multiplier', 'UOMCode'];
    const rows = [cols.join(',')];
    for (const r of filteredMapping) {
      rows.push(cols.map(c => {
        const v = (r as Record<string, unknown>)[c];
        return v === null || v === undefined ? '' : `"${String(v).replace(/"/g, '""')}"`;
      }).join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mapping_group_${selectedGroupId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  const TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
    { key: 'dashboard', label: 'Buffer Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'audit', label: 'Audit de Mapeo', icon: <AlertCircle className="w-4 h-4" /> },
    { key: 'mapping_config', label: 'Config. Mapeo', icon: <Settings2 className="w-4 h-4" /> },
  ];

  const errorPercent = totals && totals.total > 0
    ? Math.round((totals.no_error / totals.total) * 100)
    : 0;

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-neutral-50 dark:bg-neutral-950">
      {/* Page header */}
      <div className="shrink-0 px-6 pt-5 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[#131a2b] flex items-center justify-center shrink-0">
              <Database className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                Trace Audit
              </h1>
              <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                Diagnóstico TA_BUFFER_TABLE{dbName ? ` · ${dbName}` : ''}
              </p>
            </div>
          </div>
        </div>
        {/* Tab bar */}
        <div className="flex gap-0.5">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => switchTab(t.key)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium transition-all cursor-pointer border-b-2 rounded-t-md ${
                tab === t.key
                  ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400 bg-blue-50/50 dark:bg-blue-900/10'
                  : 'text-neutral-500 dark:text-neutral-400 border-transparent hover:text-neutral-800 dark:hover:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-6">
        <AnimatePresence mode="wait">
          {tab === 'dashboard' && (
            <motion.div
              key="tab_dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              {/* Row 0: Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">Estado del Buffer</h2>
                  <p className="text-[12px] text-neutral-400 dark:text-neutral-500 mt-0.5">Resumen de registros en TA_BUFFER_TABLE</p>
                </div>
                <button
                  onClick={() => { loadTotals(); loadErrorCodes(); }}
                  disabled={loadingTotals || loadingCodes}
                  className="flex items-center gap-1.5 text-[12px] font-medium text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${(loadingTotals || loadingCodes) ? 'animate-spin' : ''}`} />
                  Actualizar
                </button>
              </div>

              {/* Row 1: 4 KPI cards */}
              {loadingTotals ? (
                <div className="flex items-center justify-center h-24">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : totals ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-4 gap-4">
                    <KpiCard label="Total Registros" value={totals.total.toLocaleString()} icon={<Database className="w-4 h-4" />} accent="sky" />
                    <KpiCard label="Con Error" value={totals.with_error.toLocaleString()} icon={<AlertCircle className="w-4 h-4" />} accent="rose" />
                    <KpiCard label="Sin Error" value={totals.no_error.toLocaleString()} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
                    <KpiCard label="Más antiguo" value={totals.oldest_error ? totals.oldest_error.slice(0, 10) : '—'} sub={totals.oldest_error || undefined} icon={<Clock className="w-4 h-4" />} accent="slate" />
                  </div>
                  <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 px-5 py-3.5 flex items-center gap-4">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 shrink-0">Tasa de éxito</span>
                    <div className="flex-1 h-2.5 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${errorPercent}%` }}
                        transition={{ duration: 0.8, type: 'spring' }}
                        className="h-full rounded-full bg-teal-500"
                      />
                    </div>
                    <span className="text-[13px] font-semibold text-teal-600 dark:text-teal-400 shrink-0 tabular-nums w-10 text-right">{errorPercent}%</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-32 gap-3 text-neutral-400 dark:text-neutral-600">
                  <Database className="w-8 h-8 opacity-40" />
                  <p className="text-[12px] font-medium">Sin datos. Haz clic en Actualizar.</p>
                </div>
              )}

              {/* Registros del Buffer */}
              <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 p-5">
                <div className="flex items-center gap-2 mb-2">
                  <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">
                    Registros del Buffer
                  </h2>
                </div>

                <p className="text-xs text-neutral-400 dark:text-neutral-500 mb-4">
                  Total: {filteredRecords.length} / {bufferRecords.length} registros
                </p>

                <div className="flex gap-3 mb-4">
                  <div className="relative flex-1 max-w-xs">
                    <select
                      value={selectedErrorCode === 'all' ? 'all' : selectedErrorCode === null ? 'none' : String(selectedErrorCode)}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'all') handleErrorCodeFilter('all');
                        else if (val === 'none') handleErrorCodeFilter(null);
                        else handleErrorCodeFilter(parseInt(val));
                      }}
                      className="w-full px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-semibold text-neutral-800 dark:text-neutral-100 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="all">Todos los códigos</option>
                      <option value="none">Sin error</option>
                      {uniqueCodes.map(code => (
                        <option key={code} value={code}>
                          Error {code}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <button
                    onClick={loadBufferRecords}
                    disabled={loadingRecords}
                    className="bg-sky-600 hover:bg-sky-700 disabled:bg-neutral-400 dark:disabled:bg-neutral-600 text-white rounded-full px-4 py-2 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2"
                  >
                    {loadingRecords ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Cargando
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        Cargar
                      </>
                    )}
                  </button>
                </div>

                {loadingRecords && (
                  <div className="flex items-center justify-center py-8 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">Cargando registros...</span>
                  </div>
                )}

                {!loadingRecords && filteredRecords.length === 0 && bufferRecords.length > 0 && (
                  <div className="text-center py-8 text-neutral-500 dark:text-neutral-400">
                    <AlertCircle className="w-5 h-5 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">No hay registros con este código</p>
                  </div>
                )}

                {!loadingRecords && filteredRecords.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-neutral-200 dark:border-neutral-800">
                          <th className="text-left py-3 px-4 font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">
                            Estación
                          </th>
                          <th className="text-left py-3 px-4 font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">
                            Serial
                          </th>
                          <th className="text-left py-3 px-4 font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">
                            Código
                          </th>
                          <th className="text-left py-3 px-4 font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">
                            Mensaje
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRecords.map((record, idx) => (
                          <tr
                            key={record.id}
                            className={`border-b border-neutral-100 dark:border-neutral-800 ${
                              idx % 2 === 0 ? 'bg-neutral-50 dark:bg-neutral-800/30' : ''
                            } hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors`}
                          >
                            <td className="py-3 px-4 text-neutral-900 dark:text-neutral-100 font-mono">
                              {record.StationID}
                            </td>
                            <td className="py-3 px-4 text-neutral-900 dark:text-neutral-100 font-mono">
                              {record.Serial}
                            </td>
                            <td className="py-3 px-4">
                              {record.Error_Code !== null ? (
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300">
                                  Error {record.Error_Code}
                                </span>
                              ) : (
                                <span className="text-neutral-400 dark:text-neutral-500">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-neutral-700 dark:text-neutral-300 max-w-xs truncate">
                              {record.Error_Message || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {!loadingRecords && bufferRecords.length === 0 && (
                  <div className="text-center py-8 text-neutral-500 dark:text-neutral-400">
                    <Database className="w-5 h-5 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">Carga los registros para ver el buffer</p>
                  </div>
                )}
              </div>

              {/* Row 2: Error codes chart (left) + Top stations chart (right) */}
              <div className="grid grid-cols-2 gap-4">

                {/* Left: Error codes bar chart */}
                <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-red-400" />
                        Códigos de Error
                      </h2>
                      {errorCodes.length > 0 && (
                        <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                          {errorCodes.length} código{errorCodes.length !== 1 ? 's' : ''} encontrado{errorCodes.length !== 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={loadErrorCodes}
                      disabled={loadingCodes}
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingCodes ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  {loadingCodes ? (
                    <div className="flex items-center justify-center h-24">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                    </div>
                  ) : errorCodes.length > 0 ? (() => {
                    const maxRec = Math.max(...errorCodes.map(e => e.Records), 1);
                    return (
                      <div className="space-y-2.5">
                        {errorCodes.map((ec, i) => {
                          const pct = Math.round((ec.Records / maxRec) * 100);
                          return (
                            <div key={ec.Error_Code} className="flex items-center gap-3">
                              <span className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 w-16 shrink-0 text-right">
                                Err {ec.Error_Code}
                              </span>
                              <div className="flex-1 h-5 bg-neutral-100 dark:bg-neutral-800 rounded-lg overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${pct}%` }}
                                  transition={{ duration: 0.5, delay: i * 0.05, type: 'spring', stiffness: 110, damping: 18 }}
                                  className="h-full bg-red-500 dark:bg-red-500 rounded-lg"
                                />
                              </div>
                              <span className="text-[12px] font-semibold text-red-500 dark:text-red-400 w-12 text-right tabular-nums shrink-0">
                                {ec.Records.toLocaleString()}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })() : (
                    <div className="flex flex-col items-center justify-center h-28 gap-2 text-neutral-300 dark:text-neutral-700">
                      <AlertCircle className="w-7 h-7" />
                      <p className="text-[12px] font-medium text-neutral-400 dark:text-neutral-600">Sin datos de error cargados</p>
                    </div>
                  )}
                </div>

                {/* Right: Top stations bar chart */}
                <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
                        <TrendingDown className="w-4 h-4 text-blue-500" />
                        Top Estaciones con Errores
                      </h2>
                      {stations.length > 0 && (
                        <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                          {Math.min(stations.length, 15)} estaciones · por conteo de errores
                        </p>
                      )}
                    </div>
                    <button
                      onClick={loadStations}
                      disabled={loadingStations}
                      className="bg-blue-600 hover:bg-blue-700 text-white rounded-full px-4 py-1.5 text-[12px] font-semibold transition-all active:scale-95 shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {loadingStations ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <List className="w-3.5 h-3.5" />}
                      Cargar
                    </button>
                  </div>

                  {loadingStations ? (
                    <div className="flex items-center justify-center h-24">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                    </div>
                  ) : stations.length > 0 ? (() => {
                    const top = [...stations].sort((a, b) => b.With_Error - a.With_Error).slice(0, 15);
                    const maxErr = Math.max(...top.map(s => s.With_Error), 1);
                    return (
                      <div className="space-y-2.5">
                        {top.map((s, i) => {
                          const pct = Math.round((s.With_Error / maxErr) * 100);
                          const auditOp = () => {
                            setSearchOp(s.StationOP);
                            setTab('audit');
                            setTabInited(prev => ({ ...prev, audit: true }));
                            setTimeout(() => {
                              const op = parseInt(s.StationOP);
                              if (!isNaN(op)) {
                                setActiveOp(op);
                                setLoadingErrors(true);
                                setErrors([]);
                                setExpandedError(null);
                                ApiService.getTraceActiveErrors(op)
                                  .then(e => setErrors(e))
                                  .catch(err => onToast((err as Error).message, 'error'))
                                  .finally(() => setLoadingErrors(false));
                              }
                            }, 50);
                          };
                          return (
                            <div key={s.StationOP} className="flex items-center gap-3 group">
                              <div className="w-20 shrink-0 text-right">
                                <span className="text-[11px] font-mono font-semibold text-neutral-700 dark:text-neutral-300 block">{s.StationOP}</span>
                                <span className="text-[10px] font-mono text-neutral-400 truncate block">{s.StationID}</span>
                              </div>
                              <div
                                className="flex-1 h-5 bg-neutral-100 dark:bg-neutral-800 rounded-lg overflow-hidden cursor-pointer"
                                onClick={auditOp}
                                title={`Auditar OP ${s.StationOP}`}
                              >
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${pct}%` }}
                                  transition={{ duration: 0.5, delay: i * 0.04, type: 'spring', stiffness: 110, damping: 18 }}
                                  className="h-full bg-blue-500 rounded-lg"
                                />
                              </div>
                              <span className="text-[12px] font-semibold text-blue-600 dark:text-blue-400 w-8 text-right tabular-nums shrink-0">{s.With_Error}</span>
                              <button
                                onClick={auditOp}
                                className="text-[11px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0 underline w-14 text-right"
                              >
                                Auditar
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })() : (
                    <div className="flex flex-col items-center justify-center h-28 gap-2 text-neutral-300 dark:text-neutral-700">
                      <BarChart3 className="w-7 h-7" />
                      <p className="text-[12px] font-medium text-neutral-400 dark:text-neutral-600">Carga las estaciones para ver la distribución</p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {tab === 'audit' && (
            <motion.div
              key="tab_audit"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5 max-w-5xl"
            >
              {/* Search */}
              <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5">
                <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100 mb-3">Buscar por StationOP</h2>
                <div className="flex gap-3">
                  <div className="flex-1 relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                    <input
                      type="number"
                      placeholder="StationOP (ej. 20)"
                      value={searchOp}
                      onChange={e => setSearchOp(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && searchErrors()}
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </div>
                  <button
                    onClick={searchErrors}
                    disabled={loadingErrors}
                    className="bg-blue-600 hover:bg-blue-700 text-white rounded-full px-5 py-2.5 text-[13px] font-semibold shadow-sm transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {loadingErrors ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    Buscar
                  </button>
                </div>
              </div>

              {/* Errors list */}
              {activeOp !== null && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-100">
                      Errores activos
                    </h3>
                    <span className="bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded font-mono text-[12px] text-neutral-600 dark:text-neutral-300">
                      StationOP {activeOp}
                    </span>
                  </div>

                  {loadingErrors ? (
                    <div className="flex items-center justify-center h-24">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                    </div>
                  ) : errors.length === 0 ? (
                    <div className="rounded-2xl border border-teal-200 dark:border-teal-900/40 bg-teal-50 dark:bg-teal-950/20 p-5 flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-teal-500 shrink-0" />
                      <p className="text-[13px] font-medium text-teal-700 dark:text-teal-400">Sin errores activos para este StationOP.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {errors.map(err => {
                        const a = analysis[err.Error_Code];
                        const isExpanded = expandedError === err.Error_Code;
                        return (
                          <div
                            key={err.Error_Code}
                            className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden"
                          >
                            {/* Error row header */}
                            <button
                              onClick={() => toggleError(err)}
                              className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors cursor-pointer"
                            >
                              <div className="flex items-center gap-3">
                                <span className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 font-mono text-[11px] px-2.5 py-1 rounded">
                                  <AlertCircle className="w-3 h-3" /> Error {err.Error_Code}
                                </span>
                                <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-400">{err.Records.toLocaleString()} registros</span>
                                <span className="text-[11px] text-neutral-400 font-mono">{err.Date_From?.slice(0, 16)} → {err.Date_To?.slice(0, 16)}</span>
                              </div>
                              {isExpanded ? <ChevronDown className="w-4 h-4 text-neutral-400" /> : <ChevronRight className="w-4 h-4 text-neutral-400" />}
                            </button>

                            {/* Expanded: samples + analyze */}
                            <AnimatePresence>
                              {isExpanded && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.2 }}
                                  className="overflow-hidden border-t border-neutral-100 dark:border-neutral-800"
                                >
                                  <div className="p-5 space-y-4">
                                    {/* Sample records */}
                                    {samples[err.Error_Code] && (
                                      <div className="overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
                                        <table className="w-full">
                                          <thead>
                                            <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-100 dark:border-neutral-800">
                                              <th className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">ID</th>
                                              <th className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Serial</th>
                                              <th className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Error (primeros 120 chars)</th>
                                              <th className="px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Timestamp</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {samples[err.Error_Code].slice(0, 5).map(s => (
                                              <tr key={s.ID} className="border-t border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                                                <td className="px-3 py-2.5 font-mono text-[12px] text-neutral-700 dark:text-neutral-300">{s.ID}</td>
                                                <td className="px-3 py-2.5 font-mono text-[12px] text-neutral-500 dark:text-neutral-400">{s.Serial || '—'}</td>
                                                <td className="px-3 py-2.5 text-[12px] text-neutral-500 dark:text-neutral-400 truncate max-w-xs">{(s.Error || '').slice(0, 120)}</td>
                                                <td className="px-3 py-2.5 font-mono text-[11px] text-neutral-400">{s.Timestamp?.slice(0, 16)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}

                                    {/* Analyze button */}
                                    {!a && (
                                      <button
                                        onClick={() => analyzeError(err)}
                                        className="bg-blue-600 hover:bg-blue-700 text-white rounded-full px-5 py-2.5 text-[13px] font-semibold shadow-sm transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
                                      >
                                        <Zap className="w-3.5 h-3.5" /> Analizar Error {err.Error_Code}
                                      </button>
                                    )}

                                    {a?.loading && (
                                      <div className="flex items-center gap-2 text-[12px] text-neutral-500 dark:text-neutral-400">
                                        <Loader2 className="w-4 h-4 animate-spin text-blue-500" /> Analizando...
                                      </div>
                                    )}

                                    {a?.error && (
                                      <div className="rounded-xl border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 p-4 text-[12px] font-medium text-red-700 dark:text-red-400">
                                        {a.error}
                                      </div>
                                    )}

                                    {a?.result && !a.loading && (
                                      <AnalysisPanel
                                        code={err.Error_Code}
                                        analysis={a}
                                        onUpdateEditRow={updateEditRow}
                                        onUpdateFixEdit={updateFixEdit}
                                        onExecInsert={() => execSql(
                                          `insert_${err.Error_Code}`,
                                          a.insertSql,
                                          () => setAnalysis(prev => ({ ...prev, [err.Error_Code]: { ...prev[err.Error_Code], sqlExecuted: true } }))
                                        )}
                                        onExecReset={() => execSql(
                                          `reset_${err.Error_Code}`,
                                          a.resetSql,
                                          () => setAnalysis(prev => ({ ...prev, [err.Error_Code]: { ...prev[err.Error_Code], resetExecuted: true } }))
                                        )}
                                        onExecFix={() => execSql(
                                          `fix_${err.Error_Code}`,
                                          a.fixSql,
                                          () => setAnalysis(prev => ({ ...prev, [err.Error_Code]: { ...prev[err.Error_Code], fixExecuted: true } }))
                                        )}
                                        insertLoading={!!execLoading[`insert_${err.Error_Code}`]}
                                        resetLoading={!!execLoading[`reset_${err.Error_Code}`]}
                                        fixLoading={!!execLoading[`fix_${err.Error_Code}`]}
                                      />
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {tab === 'mapping_config' && (
            <motion.div
              key="tab_config"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-5 max-w-6xl"
            >
              {/* Controls bar */}
              <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 flex gap-3 flex-wrap items-center">
                <select
                  value={selectedGroupId ?? ''}
                  onChange={e => setSelectedGroupId(e.target.value ? parseInt(e.target.value) : null)}
                  className="flex-1 min-w-48 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2.5 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                >
                  <option value="">— Selecciona un grupo —</option>
                  {groups.map(g => (
                    <option key={g.id} value={g.id}>
                      OP {g.OP} — {g.Description} ({g.AssemblyName}) · {g.Mapped_Columns} cols
                    </option>
                  ))}
                </select>
                <button
                  onClick={loadGroupsForTab3}
                  disabled={loadingGroups}
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingGroups ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={loadMapping}
                  disabled={loadingMapping || selectedGroupId === null}
                  className="bg-blue-600 hover:bg-blue-700 text-white rounded-full px-5 py-2.5 text-[13px] font-semibold shadow-sm transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loadingMapping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                  Cargar Mapeo
                </button>
                {mappingRows.length > 0 && (
                  <button
                    onClick={exportCsv}
                    className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg px-4 py-2.5 text-[12px] font-medium transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Exportar CSV
                  </button>
                )}
              </div>

              {/* Filter */}
              {mappingRows.length > 0 && (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                  <input
                    type="text"
                    placeholder="Filtrar por header o display name…"
                    value={mappingFilter}
                    onChange={e => setMappingFilter(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                  />
                </div>
              )}

              {/* Mapping table */}
              {loadingMapping ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                </div>
              ) : filteredMapping.length > 0 ? (
                <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full whitespace-nowrap">
                      <thead>
                        <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                          {['#', 'Header', 'Columna tabla', 'Display Name', 'Pos', 'TYPE', 'FTC', 'FTQ', 'Report', 'Num', 'Multi', 'Assembly', 'UOM'].map(h => (
                            <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMapping.map((r, i) => (
                          <tr key={r.ID} className="border-t border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                            <td className="px-4 py-2.5 text-[12px] text-neutral-400 font-mono">{i + 1}</td>
                            <td className="px-4 py-2.5 font-mono text-[13px] font-semibold text-neutral-800 dark:text-neutral-100 max-w-xs truncate">{r.NAME_IN_HEADER}</td>
                            <td className="px-4 py-2.5 font-mono text-[12px] text-blue-600 dark:text-blue-400">{r.NAME_IN_TABLE}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-600 dark:text-neutral-400 max-w-xs truncate">{r.DISPLAY_NAME || '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.POSITION ?? '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.TYPE || '—'}</td>
                            <td className="px-4 py-2.5 text-center">{r.FTC ? <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-center">{r.FTQ_Error ? <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-center">{r.Report ? <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-center">{r.Numeric ? <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 mx-auto" /> : <span className="text-neutral-300 dark:text-neutral-700">—</span>}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.Multiplier ?? '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500 truncate max-w-24">{r.AssemblyName || '—'}</td>
                            <td className="px-4 py-2.5 text-[12px] text-neutral-500">{r.UOMCode || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-5 py-3 bg-neutral-50 dark:bg-neutral-800/50 border-t border-neutral-200 dark:border-neutral-800">
                    <span className="text-[11px] font-medium text-neutral-400">{filteredMapping.length} filas{mappingFilter ? ` (filtradas de ${mappingRows.length})` : ''}</span>
                  </div>
                </div>
              ) : selectedGroupId !== null && !loadingMapping ? (
                <div className="flex flex-col items-center justify-center h-32 gap-2 text-neutral-400 dark:text-neutral-600">
                  <FileText className="w-8 h-8 opacity-40" />
                  <p className="text-[12px] font-medium">Sin mapeo. Haz clic en Cargar Mapeo.</p>
                </div>
              ) : null}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ── Analysis Panel ────────────────────────────────────────────────────────────

function AnalysisPanel({
  code, analysis, onUpdateEditRow, onUpdateFixEdit,
  onExecInsert, onExecReset, onExecFix,
  insertLoading, resetLoading, fixLoading,
}: {
  code: number;
  analysis: AnalysisState;
  onUpdateEditRow: (code: number, idx: number, field: keyof EditableMapRow, val: string | boolean) => void;
  onUpdateFixEdit: (code: number, pos: number, field: 'delete' | 'newHeader', val: boolean | string) => void;
  onExecInsert: () => void;
  onExecReset: () => void;
  onExecFix: () => void;
  insertLoading: boolean;
  resetLoading: boolean;
  fixLoading: boolean;
}) {
  const { result, dataRows, insertSql, resetSql, fixSql, editRows, fixEdits, sqlExecuted, resetExecuted, fixExecuted } = analysis;

  if (!result) return null;

  const onlyInData = result.diff.filter(d => d.Status === 'Only in data!');
  const hasMessage = !!result.message;
  const diffEmpty = result.diff.length === 0 || onlyInData.length === 0;
  const hasIssues = dataRows.some(r => r.issue);

  // Branch B: message with header issues
  if (hasMessage && hasIssues) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-4 text-[12px] font-medium text-amber-700 dark:text-amber-400 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          {result.message}
        </div>
        <DataParseTable
          dataRows={dataRows}
          fixEdits={fixEdits}
          code={code}
          onUpdateFixEdit={onUpdateFixEdit}
        />
        {fixSql && fixSql !== '-- No hay cambios seleccionados' && (
          <SqlBox sql={fixSql} onExec={onExecFix} loading={fixLoading} done={fixExecuted} label="Fix DATA" />
        )}
        {resetSql && (
          <SqlBox sql={resetSql} onExec={onExecReset} loading={resetLoading} done={resetExecuted} label="Step 2 — Reset PROCESSING_ERROR" />
        )}
      </div>
    );
  }

  // Branch C: diff empty = mapping complete, just need reset
  if (diffEmpty && !hasMessage) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-teal-200 dark:border-teal-900/40 bg-teal-50 dark:bg-teal-950/20 p-4 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0" />
          <span className="text-[12px] font-medium text-teal-700 dark:text-teal-400">Mapeo completo — solo necesita reset.</span>
        </div>
        {resetSql && (
          <SqlBox sql={resetSql} onExec={onExecReset} loading={resetLoading} done={resetExecuted} label="Reset PROCESSING_ERROR" />
        )}
      </div>
    );
  }

  // Branch D: diff has rows — show mapping editor + INSERT + RESET
  return (
    <div className="space-y-5">
      {hasMessage && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-3 text-[12px] font-medium text-amber-700 dark:text-amber-400">
          {result.message}
        </div>
      )}

      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 mb-3">
          Headers sin mapeo ({onlyInData.length}) — OP {result.station_op} · Grupo {result.group_id}
        </p>
        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Header (DATA)</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Display Name</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">TYPE</th>
                <th className="px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Numeric</th>
                <th className="px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-wider text-neutral-400">FTQ</th>
              </tr>
            </thead>
            <tbody>
              {editRows.map((row, idx) => (
                <tr key={idx} className="border-t border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                  <td className="px-4 py-2.5 font-mono text-[12px] font-semibold text-neutral-700 dark:text-neutral-300">{row.NAME_IN_HEADER}</td>
                  <td className="px-4 py-2">
                    <input
                      value={row.DISPLAY_NAME}
                      onChange={e => onUpdateEditRow(code, idx, 'DISPLAY_NAME', e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-[12px] text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      value={row.TYPE}
                      onChange={e => onUpdateEditRow(code, idx, 'TYPE', e.target.value)}
                      placeholder="Float, Int…"
                      className="w-24 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-[12px] text-neutral-800 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input type="checkbox" checked={row.Numeric}
                      onChange={e => onUpdateEditRow(code, idx, 'Numeric', e.target.checked)}
                      className="w-3.5 h-3.5 accent-blue-600 cursor-pointer" />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input type="checkbox" checked={row.FTQ_Error}
                      onChange={e => onUpdateEditRow(code, idx, 'FTQ_Error', e.target.checked)}
                      className="w-3.5 h-3.5 accent-blue-600 cursor-pointer" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {insertSql && (
        <SqlBox sql={insertSql} onExec={onExecInsert} loading={insertLoading} done={sqlExecuted} label="Step 1 — INSERT mapeo" />
      )}
      {resetSql && (
        <SqlBox sql={resetSql} onExec={onExecReset} loading={resetLoading} done={resetExecuted} label="Step 2 — Reset PROCESSING_ERROR" />
      )}
    </div>
  );
}

// ── Data Parse Table ──────────────────────────────────────────────────────────

function DataParseTable({ dataRows, fixEdits, code, onUpdateFixEdit }: {
  dataRows: TraceDataRow[];
  fixEdits: FixDataEdit[];
  code: number;
  onUpdateFixEdit: (code: number, pos: number, field: 'delete' | 'newHeader', val: boolean | string) => void;
}) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
      <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">DATA string parseado</span>
      </div>
      <div className="overflow-x-auto max-h-64 overflow-y-auto">
        <table className="w-full">
          <thead className="sticky top-0 bg-white dark:bg-neutral-900 z-10">
            <tr className="border-b border-neutral-100 dark:border-neutral-800">
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Pos</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Header actual</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Valor</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Problema</th>
              <th className="px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Nuevo Header</th>
              <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Eliminar</th>
            </tr>
          </thead>
          <tbody>
            {dataRows.map(r => {
              const edit = fixEdits.find(f => f.pos === r.pos);
              return (
                <tr key={r.pos} className={`border-t border-neutral-100 dark:border-neutral-800 transition-colors ${r.issue ? 'bg-red-50 dark:bg-red-950/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-400">{r.pos}</td>
                  <td className={`px-4 py-2.5 font-mono text-[12px] font-semibold ${r.issue ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-300'}`}>{r.header || '(vacío)'}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-500 dark:text-neutral-400 truncate max-w-32">{r.value}</td>
                  <td className="px-4 py-2.5">
                    {r.issue && <span className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-[10px] font-semibold px-2 py-0.5 rounded">{r.issue}</span>}
                  </td>
                  <td className="px-4 py-2">
                    <input
                      value={edit?.newHeader ?? r.header}
                      onChange={e => onUpdateFixEdit(code, r.pos, 'newHeader', e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-1.5 text-[12px] text-neutral-800 dark:text-neutral-100 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-50 dark:focus:ring-blue-900/20 transition-all"
                    />
                  </td>
                  <td className="px-4 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={edit?.delete ?? false}
                      onChange={e => onUpdateFixEdit(code, r.pos, 'delete', e.target.checked)}
                      className="w-3.5 h-3.5 accent-red-600 cursor-pointer"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

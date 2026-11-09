import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search, Download, RotateCcw, Database, Table2,
  ChevronDown, ChevronUp, ChevronsUpDown, Filter, AlertCircle, Loader2,
  SlidersHorizontal, Calendar, ChevronLeft, ChevronRight, Eye, X, Copy, Check,
} from 'lucide-react';

import { ApiService } from '../../data/datasources/api';
import { LookupFilter, LookupOperator, LookupTableInfo, LookupQueryResult } from '../../domain/entities';
import { ToastType } from '../components/Toast';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  onToast: (msg: string, type: ToastType) => void;
  dbName: string;
}

interface FilterRow {
  id: string;
  column: string;
  operator: LookupOperator;
  value: string;
  value2: string;
}

type SortDir = 'ASC' | 'DESC' | null;

// ── Constants ──────────────────────────────────────────────────────────────────

const FIXED_COLUMNS = [
  { key: 'StationID', label: 'Station ID', type: 'text' },
  { key: 'PLCID',     label: 'PLC ID',     type: 'text' },
  { key: 'Serial',    label: 'Serial',     type: 'text' },
  { key: 'Status',    label: 'Status',     type: 'select' },
  { key: 'Model',     label: 'Model',      type: 'select' },
  { key: 'Timestamp', label: 'Timestamp',  type: 'date' },
] as const;

const TEXT_OPERATORS: { value: LookupOperator; label: string }[] = [
  { value: '=',        label: 'Equal to' },
  { value: '!=',       label: 'Not equal to' },
  { value: 'LIKE',     label: 'Contains' },
  { value: 'NOT LIKE', label: 'Does not contain' },
  { value: '>',        label: 'Greater than' },
  { value: '>=',       label: 'Greater than or equal to' },
  { value: '<',        label: 'Less than' },
  { value: '<=',       label: 'Less than or equal to' },
];

const DATE_OPERATORS: { value: LookupOperator; label: string }[] = [
  { value: '=',       label: 'Equal to' },
  { value: '>=',      label: 'From' },
  { value: '<=',      label: 'To' },
  { value: 'BETWEEN', label: 'Between' },
  { value: '>',       label: 'Greater than' },
  { value: '<',       label: 'Less than' },
];

const DEFAULT_FILTERS = (): FilterRow[] =>
  FIXED_COLUMNS.map(c => ({
    id: c.key,
    column: c.key,
    operator: c.type === 'date' ? '>=' : '=',
    value: '',
    value2: '',
  }));

const TOP_OPTIONS = [100, 500, 1000, 5000, 10000] as const;
const PAGE_SIZE = 200;

// ── Sub-components ─────────────────────────────────────────────────────────────

function OperatorSelect({
  value, onChange, operators,
}: { value: LookupOperator; onChange: (v: LookupOperator) => void; operators: { value: LookupOperator; label: string }[] }) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value as LookupOperator)}
      className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold px-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 w-full"
    >
      {operators.map(op => (
        <option key={op.value} value={op.value}>{op.label}</option>
      ))}
    </select>
  );
}

function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      type="text"
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder ?? 'E.g. SD802524X02'}
      className="h-9 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs px-3 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
    />
  );
}

function SelectInput({ value, onChange, options, placeholder }: {
  value: string; onChange: (v: string) => void; options: string[]; placeholder?: string;
}) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="h-9 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs px-3 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500"
    >
      <option value="">{placeholder ?? 'Select...'}</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

function DateInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="datetime-local"
      value={value}
      onChange={e => onChange(e.target.value)}
      className="h-9 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs px-3 focus:outline-none focus:ring-2 focus:ring-sky-500"
    />
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function LookupToolView({ onToast, dbName }: Props) {
  // ── DB / Table state ────────────────────────────────────────────────────────
  const [databases, setDatabases]     = useState<string[]>([]);
  const [currentDb, setCurrentDb]     = useState<string>(dbName || '');
  const [selectedDb, setSelectedDb]   = useState<string>('');
  const [tables, setTables]           = useState<LookupTableInfo[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [selectedSchema, setSelectedSchema] = useState<string>('dbo');
  const [loadingDbs, setLoadingDbs]   = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);

  // ── Filters ─────────────────────────────────────────────────────────────────
  const [topRows, setTopRows]         = useState<number>(1000);
  const [filters, setFilters]         = useState<FilterRow[]>(DEFAULT_FILTERS());
  const [statusOptions, setStatusOptions] = useState<string[]>([]);
  const [modeloOptions, setModeloOptions] = useState<string[]>([]);

  // ── Query result ─────────────────────────────────────────────────────────────
  const [result, setResult]           = useState<LookupQueryResult | null>(null);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [page, setPage]               = useState(0);

  // ── Sort ────────────────────────────────────────────────────────────────────
  const [sortCol, setSortCol]         = useState<string>('');
  const [sortDir, setSortDir]         = useState<SortDir>('DESC');

  // ── Query preview modal ──────────────────────────────────────────────────────
  const [showQueryModal, setShowQueryModal] = useState(false);
  const [copied, setCopied] = useState(false);

  // ── Internal refs ────────────────────────────────────────────────────────────
  const distinctCache = useRef<Map<string, { status: string[]; model: string[] }>>(new Map());
  const queryAbortRef = useRef<AbortController | null>(null);

  // ── Load databases on mount ──────────────────────────────────────────────────
  useEffect(() => {
    setLoadingDbs(true);
    ApiService.getLookupDatabases()
      .then(res => {
        setDatabases(res.databases);
        setCurrentDb(res.current);
        const init = res.current || res.databases[0] || '';
        setSelectedDb(init);
      })
      .catch(() => {
        setSelectedDb(dbName || '');
      })
      .finally(() => setLoadingDbs(false));
  }, [dbName]);

  // ── Load tables when DB changes ──────────────────────────────────────────────
  useEffect(() => {
    if (!selectedDb) return;
    setLoadingTables(true);
    setTables([]);
    setSelectedTable('');
    setStatusOptions([]);
    setModeloOptions([]);
    distinctCache.current.clear();
    ApiService.getLookupTables(selectedDb)
      .then(res => {
        setTables(res.tables);
        if (res.tables.length > 0) {
          const first = res.tables[0];
          setSelectedTable(first.table);
          setSelectedSchema(first.schema);
        }
      })
      .catch(err => onToast((err as Error).message, 'error'))
      .finally(() => setLoadingTables(false));
  }, [selectedDb, onToast]);

  // ── Load distinct values when table changes ──────────────────────────────────
  useEffect(() => {
    if (!selectedDb || !selectedTable) return;
    const cacheKey = `${selectedDb}.${selectedSchema}.${selectedTable}`;
    const cached = distinctCache.current.get(cacheKey);
    if (cached) {
      setStatusOptions(cached.status);
      setModeloOptions(cached.model);
      return;
    }
    Promise.allSettled([
      ApiService.getLookupDistinct(selectedDb, selectedTable, 'Status', selectedSchema),
      ApiService.getLookupDistinct(selectedDb, selectedTable, 'Model', selectedSchema),
    ]).then(([statusRes, modeloRes]) => {
      const status = statusRes.status === 'fulfilled' ? statusRes.value.values : [];
      const model  = modeloRes.status  === 'fulfilled' ? modeloRes.value.values  : [];
      distinctCache.current.set(cacheKey, { status, model });
      setStatusOptions(status);
      setModeloOptions(model);
    });
  }, [selectedDb, selectedTable, selectedSchema]);

  // ── Execute query ─────────────────────────────────────────────────────────────
  const handleExecute = useCallback(async () => {
    if (!selectedDb || !selectedTable) {
      onToast('Select a database and a table first.', 'error');
      return;
    }

    queryAbortRef.current?.abort();
    const ctrl = new AbortController();
    queryAbortRef.current = ctrl;

    setLoading(true);
    setError(null);
    try {
      const normDate = (v: string) => v.replace('T', ' ');
      const activeFilters: LookupFilter[] = filters
        .filter(f => f.value || (f.operator === 'BETWEEN' && f.value2))
        .map(f => {
          const col = FIXED_COLUMNS.find(c => c.key === f.column);
          if (col?.type === 'date') {
            return { column: f.column, operator: f.operator, value: normDate(f.value), value2: normDate(f.value2) };
          }
          return { column: f.column, operator: f.operator, value: f.value, value2: f.value2 };
        });

      const res = await ApiService.runLookupQuery({
        db: selectedDb,
        table: selectedTable,
        schema_name: selectedSchema,
        filters: activeFilters,
        order_by: sortCol || undefined,
        order_dir: sortCol ? (sortDir as 'ASC' | 'DESC') : undefined,
        top: topRows,
      }, ctrl.signal);
      setResult(res);
      setPage(0);
    } catch (err: unknown) {
      if ((err as Error).name === 'AbortError') return;
      const msg = (err as Error).message;
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedDb, selectedTable, selectedSchema, filters, sortCol, sortDir, topRows, onToast]);

  // ── Clear filters ─────────────────────────────────────────────────────────────
  const handleClear = useCallback(() => {
    setFilters(DEFAULT_FILTERS());
    setResult(null);
    setError(null);
  }, []);

  // ── Build SQL preview ─────────────────────────────────────────────────────────
  const buildPreviewQuery = useCallback(() => {
    const normDate = (v: string) => v.replace('T', ' ');
    const activeFilters = filters
      .filter(f => f.value || (f.operator === 'BETWEEN' && f.value2))
      .map(f => {
        const col = FIXED_COLUMNS.find(c => c.key === f.column);
        if (col?.type === 'date') {
          return { ...f, value: normDate(f.value), value2: normDate(f.value2) };
        }
        return f;
      });

    const db     = selectedDb    ? `[${selectedDb}]`    : '<database>';
    const schema = selectedSchema || 'dbo';
    const table  = selectedTable ? `[${selectedTable}]` : '<table>';

    let sql = `SELECT TOP ${topRows} *\nFROM ${db}.[${schema}].${table} WITH (NOLOCK)`;

    if (activeFilters.length > 0) {
      const clauses = activeFilters.map(f => {
        const col = `[${f.column}]`;
        if (f.operator === 'LIKE' || f.operator === 'NOT LIKE') return `${col} ${f.operator} '%${f.value}%'`;
        if (f.operator === 'BETWEEN') return `${col} BETWEEN '${f.value}' AND '${f.value2}'`;
        const isNum = /^\d+(\.\d+)?$/.test(f.value);
        return `${col} ${f.operator} ${isNum ? f.value : `'${f.value}'`}`;
      });
      sql += `\nWHERE\n  ${clauses.join('\n  AND ')}`;
    }

    if (sortCol) sql += `\nORDER BY [${sortCol}] ${sortDir || 'DESC'}`;

    return sql;
  }, [selectedDb, selectedSchema, selectedTable, topRows, filters, sortCol, sortDir]);

  const handleCopyQuery = useCallback(() => {
    navigator.clipboard.writeText(buildPreviewQuery()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }, [buildPreviewQuery]);

  // ── Update a single filter field ──────────────────────────────────────────────
  const updateFilter = useCallback((id: string, patch: Partial<FilterRow>) => {
    setFilters(prev => prev.map(f => f.id === id ? { ...f, ...patch } : f));
  }, []);

  // ── Column sort ───────────────────────────────────────────────────────────────
  const handleColSort = useCallback((col: string) => {
    setSortCol(col);
    setSortDir(prev => {
      if (sortCol !== col) return 'DESC';
      if (prev === 'DESC') return 'ASC';
      return 'DESC';
    });
  }, [sortCol]);

  // ── Export CSV ────────────────────────────────────────────────────────────────
  const handleExport = useCallback(() => {
    if (!result || result.rows.length === 0) {
      onToast('No data to export.', 'error');
      return;
    }
    const header = result.columns.join(',');
    const rows = result.rows.map(r =>
      result.columns.map(c => {
        const val = r[c] ?? '';
        return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
      }).join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedTable}_lookup.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [result, selectedTable, onToast]);

  // ── Table schema change ────────────────────────────────────────────────────────
  const handleTableChange = useCallback((val: string) => {
    const found = tables.find(t => t.table === val);
    setSelectedTable(val);
    setSelectedSchema(found?.schema ?? 'dbo');
    setResult(null);
    setError(null);
  }, [tables]);

  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 overflow-hidden">

      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-slate-900 dark:bg-slate-700 rounded-2xl flex items-center justify-center shadow-md shrink-0">
            <Search className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-50">Lookup Tool</h1>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Advanced SQL record query
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* DB indicator */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
              {currentDb || dbName || '—'}
            </span>
          </div>
          {/* Export */}
          <button
            onClick={handleExport}
            disabled={!result || result.rows.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* ── Scrollable body ──────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
      <div className="max-w-screen-2xl mx-auto px-6 py-5 space-y-4">

        {/* ── DB + Table selectors ──────────────────────────────────────────── */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 flex flex-col sm:flex-row gap-4">
          {/* Database */}
          <div className="flex-1">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
              Database
            </label>
            <div className="relative">
              <Database className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <select
                value={selectedDb}
                onChange={e => setSelectedDb(e.target.value)}
                disabled={loadingDbs}
                className="w-full h-10 pl-8 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer disabled:opacity-60"
              >
                {databases.length === 0 && <option value={selectedDb}>{selectedDb || 'Loading...'}</option>}
                {databases.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="flex-1">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
              Table
            </label>
            <div className="relative">
              <Table2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <select
                value={selectedTable}
                onChange={e => handleTableChange(e.target.value)}
                disabled={loadingTables || tables.length === 0}
                className="w-full h-10 pl-8 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer disabled:opacity-60"
              >
                {tables.length === 0 && <option value="">{loadingTables ? 'Loading tables...' : 'Select table'}</option>}
                {tables.map(t => (
                  <option key={`${t.schema}.${t.table}`} value={t.table}>
                    {t.schema !== 'dbo' ? `${t.schema}.${t.table}` : t.table}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* ── Filters card ──────────────────────────────────────────────────── */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5">
          {/* Card header */}
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-sky-50 dark:bg-sky-900/40 flex items-center justify-center">
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              </div>
              <div>
                <p className="text-sm font-black tracking-tight text-slate-800 dark:text-slate-100">Query Filters</p>
                <p className="text-[10px] text-slate-400 font-semibold">All active filters are combined with AND</p>
              </div>
            </div>
            <button
              onClick={handleClear}
              className="flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Clear filters
            </button>
          </div>

          {/* Filter grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {FIXED_COLUMNS.map(col => {
              const f = filters.find(r => r.id === col.key)!;
              const ops = col.type === 'date' ? DATE_OPERATORS : TEXT_OPERATORS;
              return (
                <div key={col.key} className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    {col.label}
                  </label>
                  <div className="flex gap-2">
                    <div className="w-36 shrink-0">
                      <OperatorSelect
                        value={f.operator}
                        onChange={op => updateFilter(f.id, { operator: op, value: '', value2: '' })}
                        operators={ops}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      {col.type === 'select' && col.key === 'Status' ? (
                        <SelectInput
                          value={f.value}
                          onChange={v => updateFilter(f.id, { value: v })}
                          options={statusOptions}
                          placeholder="Select status"
                        />
                      ) : col.type === 'select' && col.key === 'Model' ? (
                        <SelectInput
                          value={f.value}
                          onChange={v => updateFilter(f.id, { value: v })}
                          options={modeloOptions}
                          placeholder="Select model"
                        />
                      ) : col.type === 'date' ? (
                        <div className="space-y-1.5">
                          <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                            <input
                              type="datetime-local"
                              value={f.value}
                              onChange={e => updateFilter(f.id, { value: e.target.value })}
                              className="h-9 w-full pl-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs px-3 focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                          </div>
                          <AnimatePresence>
                            {f.operator === 'BETWEEN' && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                className="overflow-hidden"
                              >
                                <div className="relative">
                                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                                  <input
                                    type="datetime-local"
                                    value={f.value2}
                                    onChange={e => updateFilter(f.id, { value2: e.target.value })}
                                    className="h-9 w-full pl-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs px-3 focus:outline-none focus:ring-2 focus:ring-sky-500"
                                  />
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      ) : (
                        <TextInput
                          value={f.value}
                          onChange={v => updateFilter(f.id, { value: v })}
                          placeholder={`E.g. ${col.key === 'StationID' ? 'SD802524X02' : col.key === 'PLCID' ? 'PLC-COL-A-02' : col.key === 'Serial' ? '65242213924541' : col.key}`}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Execute button + TOP selector */}
          <div className="flex items-center justify-end gap-3 mt-5">
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 whitespace-nowrap">
                Top
              </label>
              <select
                value={topRows}
                onChange={e => setTopRows(Number(e.target.value))}
                className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold px-3 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              >
                {TOP_OPTIONS.map(n => (
                  <option key={n} value={n}>{n.toLocaleString()} rows</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 whitespace-nowrap">
                Order
              </label>
              <select
                value={sortDir ?? 'DESC'}
                onChange={e => setSortDir(e.target.value as SortDir)}
                className="h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold px-3 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              >
                <option value="DESC">DESC</option>
                <option value="ASC">ASC</option>
              </select>
            </div>
            <button
              onClick={() => setShowQueryModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all"
            >
              <Eye className="w-3.5 h-3.5" />
              View SQL
            </button>
            {loading ? (
              <button
                onClick={() => queryAbortRef.current?.abort()}
                className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white rounded-full px-6 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                Stop
              </button>
            ) : (
              <button
                onClick={handleExecute}
                disabled={!selectedTable}
                className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white rounded-full px-6 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Search className="w-4 h-4" />
                Run query
              </button>
            )}
          </div>
        </div>

        {/* ── Results ──────────────────────────────────────────────────────── */}
        <div className="flex flex-col xl:flex-row gap-4">

          {/* Results table */}
          <div className="flex-1 min-w-0 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            {/* Results header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
                  <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                </div>
                <div>
                  <p className="text-sm font-black tracking-tight text-slate-800 dark:text-slate-100">Results</p>
                  {result && (
                    <p className="text-[10px] text-slate-400 font-semibold">
                      {result.total.toLocaleString()} record{result.total !== 1 ? 's' : ''} found
                    </p>
                  )}
                </div>
              </div>
              {result && (
                <button
                  onClick={() => handleColSort(sortCol || 'Timestamp')}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all"
                >
                  <ChevronsUpDown className="w-3 h-3" />
                  {sortDir === 'DESC' ? 'Newest first' : 'Oldest first'}
                </button>
              )}
            </div>

            {/* Table body */}
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col items-center justify-center py-20 gap-3">
                  <Loader2 className="w-8 h-8 text-sky-500 animate-spin" />
                  <p className="text-xs font-semibold text-slate-400">Running query...</p>
                </motion.div>
              ) : error ? (
                <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col items-center justify-center py-20 gap-3">
                  <AlertCircle className="w-8 h-8 text-rose-500" />
                  <p className="text-xs font-semibold text-rose-600 max-w-sm text-center">{error}</p>
                </motion.div>
              ) : !result ? (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col items-center justify-center py-20 gap-3">
                  <Search className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-semibold text-slate-400">
                    Set up the filters and run the query
                  </p>
                </motion.div>
              ) : result.rows.length === 0 ? (
                <motion.div key="no-rows" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col items-center justify-center py-20 gap-3">
                  <Database className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-semibold text-slate-400">No records for the applied filters</p>
                </motion.div>
              ) : (
                <motion.div key="table" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-max select-text">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40">
                          {result.columns.map(col => (
                            <th
                              key={col}
                              onClick={() => handleColSort(col)}
                              className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 cursor-pointer hover:text-slate-700 dark:hover:text-slate-200 whitespace-nowrap group"
                            >
                              <span className="flex items-center gap-1">
                                {col}
                                {sortCol === col
                                  ? sortDir === 'DESC'
                                    ? <ChevronDown className="w-3 h-3 text-sky-500" />
                                    : <ChevronUp className="w-3 h-3 text-sky-500" />
                                  : <ChevronsUpDown className="w-3 h-3 opacity-0 group-hover:opacity-40 transition-opacity" />
                                }
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {result.rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((row, ri) => (
                          <tr
                            key={ri}
                            className="border-b border-slate-50 dark:border-slate-700/50 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors"
                          >
                            {result.columns.map(col => {
                              const val = row[col];
                              const isStation = col === 'StationID';
                              const isStatus = col === 'Status';
                              const isModelo = col === 'Model';

                              return (
                                <td key={col} className="px-4 py-2.5 whitespace-nowrap max-w-55">
                                  {isStation ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">
                                      {val ?? '—'}
                                    </span>
                                  ) : isStatus ? (
                                    <StatusBadge value={val} />
                                  ) : isModelo ? (
                                    <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400">{val ?? '—'}</span>
                                  ) : (
                                    <span className="text-slate-600 dark:text-slate-300 truncate block max-w-50" title={val ?? ''}>
                                      {val ?? <span className="text-slate-300 dark:text-slate-600">—</span>}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {result.rows.length > PAGE_SIZE && (
                    <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-700">
                      <span className="text-[11px] font-semibold text-slate-400">
                        {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, result.rows.length)} de {result.rows.length.toLocaleString()}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setPage(p => p - 1)}
                          disabled={page === 0}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 px-2">
                          {page + 1} / {Math.ceil(result.rows.length / PAGE_SIZE)}
                        </span>
                        <button
                          onClick={() => setPage(p => p + 1)}
                          disabled={(page + 1) * PAGE_SIZE >= result.rows.length}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

        </div>
      </div>
      </div>

      {/* ── Query preview modal ──────────────────────────────────────────────── */}
      <AnimatePresence>
        {showQueryModal && (
          <motion.div
            key="query-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
            onClick={() => setShowQueryModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-2xl bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-neutral-800 flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="shrink-0 px-10 pt-7 pb-6 border-b border-slate-100 dark:border-neutral-800 flex items-start justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500 mb-1">
                    Lookup Tool
                  </p>
                  <p className="text-[20px] font-bold text-slate-900 dark:text-neutral-100 tracking-tight">
                    Preview SQL
                  </p>
                </div>
                <button
                  onClick={() => setShowQueryModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="px-10 py-8">
                <p className="text-[11px] font-semibold text-slate-400 dark:text-neutral-500 mb-3">
                  Query generated with the current filters and sorting
                </p>
                <div className="rounded-2xl border border-slate-200 dark:border-neutral-700 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-neutral-800 border-b border-slate-200 dark:border-neutral-700">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-neutral-500">SQL Server</span>
                    <button
                      onClick={handleCopyQuery}
                      className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-neutral-500 hover:text-slate-600 dark:hover:text-neutral-300 transition-colors"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="bg-neutral-950 px-5 py-4 text-[12px] font-mono text-emerald-300 leading-relaxed overflow-x-auto whitespace-pre select-text">
                    {buildPreviewQuery()}
                  </pre>
                </div>
              </div>

              {/* Footer */}
              <div className="shrink-0 px-10 py-5 border-t border-slate-100 dark:border-neutral-800 flex justify-end">
                <button
                  onClick={() => setShowQueryModal(false)}
                  className="bg-[#0B192C] hover:bg-sky-600 text-white px-6 py-2.5 rounded-xl text-[12px] font-semibold transition-all active:scale-95"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Status badge helper ────────────────────────────────────────────────────────

function StatusBadge({ value }: { value: string | null }) {
  if (!value) return <span className="text-slate-300 dark:text-slate-600">—</span>;
  const v = value.toUpperCase();
  if (v === 'OK' || v === 'PASS') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{value}
      </span>
    );
  }
  if (v === 'ERROR' || v === 'FAIL') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />{value}
      </span>
    );
  }
  if (v === 'PENDING' || v === 'WAIT') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />{value}
      </span>
    );
  }
  return <span className="text-slate-600 dark:text-slate-300 text-[11px]">{value}</span>;
}

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Server, Database, Table2, ChevronRight, Loader2, CheckCircle2, AlertCircle, Copy, Check } from 'lucide-react';
import { ApiService } from '../../data/datasources/api';
import { RecordPullSource } from '../../domain/entities';

// ── SQL syntax highlighter ────────────────────────────────────────────────────
const SQL_KEYWORDS = /\b(INSERT|INTO|VALUES|SELECT|FROM|OUTPUT|DECLARE|TABLE|DEFAULT|NULL|GO|WHERE|AND|OR|AS|SET|UPDATE|DELETE|WITH|NOLOCK|SCOPE_IDENTITY)\b/gi;

function SqlHighlight({ code }: { code: string }) {
  const lines = code.split('\n');
  return (
    <>
      {lines.map((line, li) => {
        // Tokenize: comments, strings, brackets, keywords, numbers, rest
        const tokens: { text: string; type: string }[] = [];
        let rest = line;
        while (rest.length > 0) {
          // comment
          const comment = rest.match(/^(--.*)/);
          if (comment) { tokens.push({ text: comment[1], type: 'comment' }); break; }
          // string literal
          const str = rest.match(/^('(?:[^']|'')*')/);
          if (str) { tokens.push({ text: str[1], type: 'string' }); rest = rest.slice(str[1].length); continue; }
          // bracketed identifier
          const brk = rest.match(/^(\[[^\]]*\])/);
          if (brk) { tokens.push({ text: brk[1], type: 'bracket' }); rest = rest.slice(brk[1].length); continue; }
          // number
          const num = rest.match(/^(\b\d+\b)/);
          if (num) { tokens.push({ text: num[1], type: 'number' }); rest = rest.slice(num[1].length); continue; }
          // keyword
          const kw = rest.match(/^([A-Z_][A-Z0-9_]*)/i);
          if (kw) {
            const word = kw[1];
            const isKw = SQL_KEYWORDS.test(word);
            SQL_KEYWORDS.lastIndex = 0;
            tokens.push({ text: word, type: isKw ? 'keyword' : 'ident' });
            rest = rest.slice(word.length);
            continue;
          }
          tokens.push({ text: rest[0], type: 'plain' });
          rest = rest.slice(1);
        }
        const COLOR: Record<string, string> = {
          keyword: '#0369A1',  // sky-700
          string:  '#15803D',  // green-700
          bracket: '#6D28D9',  // violet-700
          number:  '#B45309',  // amber-700
          comment: '#94A3B8',  // slate-400 italic
          ident:   '#334155',  // slate-700
          plain:   '#475569',  // slate-600
        };
        return (
          <span key={li}>
            {tokens.map((t, ti) => (
              <span
                key={ti}
                style={{
                  color: COLOR[t.type] ?? COLOR.plain,
                  fontStyle: t.type === 'comment' ? 'italic' : undefined,
                }}
              >
                {t.text}
              </span>
            ))}
            {'\n'}
          </span>
        );
      })}
    </>
  );
}

interface Props {
  onClose: () => void;
  onSuccess: (source: RecordPullSource) => void;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  defaultServer?: string;
  defaultUser?: string;
  defaultPassword?: string;
  defaultDriver?: string;
}

const DRIVERS = [
  'ODBC Driver 17 for SQL Server',
  'ODBC Driver 18 for SQL Server',
  'SQL Server Native Client 11.0',
];

function buildNameDataString(count: number): string {
  const parts: string[] = [];
  for (let i = 0; i <= count; i++) {
    const idx = String(i).padStart(3, '0');
    parts.push(
      `IIF(NAME${idx} IS NULL AND Data${idx} IS NULL, '', ` +
      `COALESCE(dbo.udf_RemoveControlChars_V2(NAME${idx}), '') + ',' + ` +
      `COALESCE(dbo.udf_RemoveControlChars_V2(Data${idx}), '') + ',')`
    );
  }
  return parts.join(' + ');
}

function buildInsertQuery(
  server: string, database: string, schema: string, table: string,
  count: number, nameDataStr: string,
): string {
  const esc = (v: string) => v.replace(/'/g, "''");
  const colStr = nameDataStr ? `'${esc(nameDataStr)}'` : 'NULL';
  return `INSERT INTO [NexTrace].[dbo].[RecordPullSources]
    ([Server]
    ,[Database]
    ,[Schema]
    ,[Table]
    ,[IsStatus]
    ,[IsNameData]
    ,[NumNameDataColumns]
    ,[NameDataColumnsString]
    ,[Username]
    ,[Password]
    ,[External])
VALUES
    ('${esc(server)}'    -- Server        (e.g. MXQRQRO-MD03)
    ,'${esc(database)}'  -- Database      (e.g. FordP375_BSI)
    ,'${esc(schema)}'    -- Schema        (e.g. dbo)
    ,'${esc(table)}'     -- Table         (e.g. _status_backup)
    ,1                   -- IsStatus      1 = Name000,Data000/...
    ,0                   -- IsNameData    0 = Name/Data
    ,${count}            -- NumNameDataColumns  (last col Data${String(count - 1).padStart(3, '0')} → enter ${count})
    ,${colStr}           -- NameDataColumnsString
    ,''                  -- Username      (external remote server)
    ,''                  -- Password      (external remote server)
    ,0                   -- External      0=Internal/linked | 1=External
    )
GO`;
}

export default function LinkSourceWizardModal({ onClose, onSuccess, onToast, defaultServer, defaultUser, defaultPassword, defaultDriver }: Props) {
  // Credentials come silently from the parent — never shown to the user
  const server   = defaultServer   ?? '';
  const user     = defaultUser     ?? '';
  const password = defaultPassword ?? '';
  const driver   = defaultDriver   ?? DRIVERS[0];

  const [step, setStep] = React.useState<1 | 2>(1);

  // Step 1 state
  const [loadingDbs, setLoadingDbs]       = React.useState(true);
  const [dbsError,   setDbsError]         = React.useState('');
  const [databases,  setDatabases]        = React.useState<string[]>([]);
  const [selectedDb, setSelectedDb]       = React.useState('');
  const [tables,     setTables]           = React.useState<{ schema: string; table: string }[]>([]);
  const [loadingTables, setLoadingTables] = React.useState(false);
  const [selectedTable, setSelectedTable] = React.useState('');

  // Step 2 state
  const [resolvedServerName, setResolvedServerName] = React.useState('');
  const [nameColCount, setNameColCount] = React.useState<number | null>(null);
  const [nameDataString, setNameDataString] = React.useState('');
  const [insertQuery, setInsertQuery] = React.useState('');
  const [loadingCols, setLoadingCols] = React.useState(false);
  const [colsError, setColsError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [copiedField, setCopiedField] = React.useState<'namedata' | 'insert' | null>(null);

  const selectedTableObj = React.useMemo(() =>
    tables.find(t => `${t.schema}.${t.table}` === selectedTable) ?? null,
    [tables, selectedTable]
  );

  const canProceedStep1 = selectedDb !== '' && selectedTable !== '';

  // Auto-fetch databases using saved credentials on mount
  React.useEffect(() => {
    const fetch = async () => {
      setLoadingDbs(true);
      setDbsError('');
      try {
        const res = await ApiService.getRemoteDatabases({ server, user, password, driver });
        if (!res.success) {
          setDbsError(res.message ?? 'No se pudieron obtener las bases de datos del servidor.');
          return;
        }
        setDatabases(res.databases);
        if (res.databases.length === 0)
          setDbsError('No se encontraron bases de datos accesibles en el servidor configurado.');
      } catch (err: any) {
        setDbsError(err.message ?? 'Error de conexión con el servidor configurado.');
      } finally {
        setLoadingDbs(false);
      }
    };
    fetch();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load tables when a database is selected
  const handleSelectDb = async (db: string) => {
    setSelectedDb(db);
    setSelectedTable('');
    setTables([]);
    setLoadingTables(true);
    try {
      const res = await ApiService.getRemoteTables({ server, database: db, user, password, driver });
      if (!res.success) {
        onToast(res.message ?? 'Error al cargar tablas', 'error');
        return;
      }
      setTables(res.tables);
    } catch (err: any) {
      onToast(err.message ?? 'Error cargando tablas', 'error');
    } finally {
      setLoadingTables(false);
    }
  };

  // Proceed to Step 2 — resolve server name + discover NAME columns
  const handleGoToStep2 = async () => {
    if (!canProceedStep1 || !selectedTableObj) return;
    setStep(2);
    setColsError('');
    setNameColCount(null);
    setNameDataString('');
    setInsertQuery('');
    setResolvedServerName('');
    setLoadingCols(true);
    try {
      const [srvRes, colRes] = await Promise.all([
        ApiService.getRemoteServerName({ server: server.trim(), database: selectedDb, user, password, driver }),
        ApiService.getRemoteNameColumns({
          server: server.trim(), database: selectedDb,
          schema_name: selectedTableObj.schema, table: selectedTableObj.table,
          user, password, driver,
        }),
      ]);

      const srvName = srvRes.success ? srvRes.server_name : server.trim();
      setResolvedServerName(srvName);

      if (!colRes.success) {
        setColsError(colRes.message ?? 'Error al analizar columnas');
        return;
      }
      const ndStr = colRes.count > 0 ? buildNameDataString(colRes.count) : '';
      setNameColCount(colRes.count);
      setNameDataString(ndStr);
      setInsertQuery(buildInsertQuery(srvName, selectedDb, selectedTableObj.schema, selectedTableObj.table, colRes.count, ndStr));
    } catch (err: any) {
      setColsError(err.message ?? 'Error analizando columnas');
    } finally {
      setLoadingCols(false);
    }
  };

  const handleSave = async () => {
    if (!selectedTableObj || nameColCount === null) return;
    setSaving(true);
    const srvName = resolvedServerName || server.trim();
    try {
      const res = await ApiService.createRecordPullSource({
        server: srvName,
        database: selectedDb,
        schema_name: selectedTableObj.schema,
        table: selectedTableObj.table,
        num_name_cols: nameColCount,
        name_data_cols_string: nameDataString,
      });
      onToast(`Fuente vinculada correctamente (ID: ${res.id})`, 'success');
      onSuccess({
        ID: res.id,
        Server: srvName,
        Database: selectedDb,
        Schema: selectedTableObj.schema,
        Table: selectedTableObj.table,
        IsStatus: true,
        IsNameData: false,
        NumNameDataColumns: nameColCount,
        Username: null,
        External: false,
      });
      onClose();
    } catch (err: any) {
      onToast(err.message ?? 'Error al guardar', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (field: 'namedata' | 'insert') => {
    const text = field === 'namedata' ? nameDataString : insertQuery;
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[9200] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(11,25,44,0.55)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 14 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        onClick={e => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-xl overflow-hidden flex flex-col"
        style={{ maxHeight: '90vh' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            {/* Step pills */}
            <div className="flex items-center gap-1.5">
              {[1, 2].map(n => (
                <div
                  key={n}
                  className="flex items-center justify-center w-6 h-6 rounded-full text-[10px] font-black transition-all"
                  style={{
                    backgroundColor: step === n ? '#0284C7' : step > n ? '#0B192C' : '#F1F5F9',
                    color: step >= n ? 'white' : '#94A3B8',
                  }}
                >
                  {step > n ? <Check style={{ width: 10, height: 10 }} /> : n}
                </div>
              ))}
            </div>
            <div>
              <p className="text-xs font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {step === 1 ? 'Servidor y Tabla' : 'Análisis de Columnas'}
              </p>
              <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                {step === 1 ? 'Vincular nueva fuente de datos — Paso 1 de 2' : 'Vincular nueva fuente de datos — Paso 2 de 2'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-90"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                {/* Server info pill — read-only */}
                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-xl">
                  <Server className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest shrink-0">Servidor</span>
                  <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 truncate">{server || '—'}</span>
                </div>

                {/* Loading / error states */}
                {loadingDbs && (
                  <div className="flex items-center gap-2 text-sky-600 text-xs font-semibold py-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Obteniendo bases de datos del servidor…
                  </div>
                )}
                {dbsError && (
                  <div className="flex items-start gap-2 text-rose-600 bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 rounded-xl p-3">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold">{dbsError}</p>
                  </div>
                )}

                {/* Database selection */}
                {!loadingDbs && databases.length > 0 && (
                  <div className="space-y-2 p-4 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5" /> Seleccionar base de datos
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
                      {databases.map(db => (
                        <button
                          key={db}
                          type="button"
                          onClick={() => handleSelectDb(db)}
                          className="text-left py-2 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-between gap-1"
                          style={{
                            backgroundColor: selectedDb === db ? '#EFF6FF' : 'white',
                            borderColor: selectedDb === db ? '#0284C7' : '#E2E8F0',
                            color: selectedDb === db ? '#0284C7' : '#334155',
                          }}
                        >
                          <span className="truncate">{db}</span>
                          {loadingTables && selectedDb === db && (
                            <Loader2 className="w-3 h-3 animate-spin shrink-0 opacity-60" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Table selection */}
                {tables.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-2 p-4 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-100 dark:border-slate-800"
                  >
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Table2 className="w-3.5 h-3.5" /> Seleccionar tabla
                    </p>
                    <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                      {tables.map(t => {
                        const val = `${t.schema}.${t.table}`;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setSelectedTable(val)}
                            className="w-full text-left py-2 px-3 rounded-xl text-xs border transition-all flex items-center gap-2"
                            style={{
                              backgroundColor: selectedTable === val ? '#EFF6FF' : 'white',
                              borderColor: selectedTable === val ? '#0284C7' : '#E2E8F0',
                              color: selectedTable === val ? '#0284C7' : '#334155',
                            }}
                          >
                            <span className="font-mono text-[10px] text-slate-400 shrink-0">{t.schema}</span>
                            <span className="font-bold">{t.table}</span>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                {/* Summary */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Server', value: resolvedServerName || server },
                    { label: 'Database', value: selectedDb },
                    { label: 'Table', value: selectedTable },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-xl p-3">
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{label}</p>
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-1 truncate" title={value}>{value}</p>
                    </div>
                  ))}
                </div>

                {/* NAME columns analysis */}
                <div className="p-4 bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-3">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    Análisis de columnas NAME
                  </p>

                  {loadingCols && (
                    <div className="flex items-center gap-2 text-sky-600 text-xs font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analizando columnas NAME000–NAMEXXX…
                    </div>
                  )}

                  {colsError && (
                    <div className="flex items-start gap-2 text-rose-600 bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40 rounded-xl p-3">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p className="text-xs font-semibold">{colsError}</p>
                    </div>
                  )}

                  {nameColCount !== null && !loadingCols && (
                    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                      {/* Result badge */}
                      <div className="flex items-center gap-3">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                        <div>
                          <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                            {nameColCount} columnas NAME encontradas
                          </p>
                          <p className="text-[10px] text-slate-400 font-semibold">
                            {nameColCount > 0
                              ? `NAME000 – NAME${String(nameColCount).padStart(3, '0')} · NumNameDataColumns = ${nameColCount}`
                              : 'Sin columnas NAME en esta tabla'}
                          </p>
                        </div>
                      </div>

                      {/* NameDataColumnsString */}
                      {nameColCount > 0 && nameDataString && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                              NameDataColumnsString
                            </p>
                            <button
                              type="button"
                              onClick={() => handleCopy('namedata')}
                              className="flex items-center gap-1 text-[10px] font-bold text-sky-600 hover:text-sky-700 transition-colors"
                            >
                              {copiedField === 'namedata' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              {copiedField === 'namedata' ? 'Copiado' : 'Copiar'}
                            </button>
                          </div>
                          <div
                            className="rounded-xl p-3 overflow-x-auto max-h-32 overflow-y-auto border"
                            style={{ backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }}
                          >
                            <pre className="text-[10px] font-mono text-slate-600 whitespace-pre-wrap break-all leading-relaxed">
                              {nameDataString}
                            </pre>
                          </div>
                        </div>
                      )}

                      {/* INSERT query preview — syntax highlighted */}
                      {insertQuery && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                              Query INSERT generado
                            </p>
                            <button
                              type="button"
                              onClick={() => handleCopy('insert')}
                              className="flex items-center gap-1 text-[10px] font-bold text-sky-600 hover:text-sky-700 transition-colors"
                            >
                              {copiedField === 'insert' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              {copiedField === 'insert' ? 'Copiado' : 'Copiar'}
                            </button>
                          </div>
                          <div
                            className="rounded-xl px-4 py-3 overflow-x-auto max-h-56 overflow-y-auto"
                            style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0' }}
                          >
                            <pre className="text-[10px] font-mono leading-relaxed whitespace-pre-wrap">
                              <SqlHighlight code={insertQuery} />
                            </pre>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={step === 1 ? onClose : () => setStep(1)}
            className="text-xs font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 px-4 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
          >
            {step === 1 ? 'Cancelar' : '← Atrás'}
          </button>
          <div className="flex items-center gap-2">
            {step === 1 ? (
              <button
                type="button"
                onClick={handleGoToStep2}
                disabled={!canProceedStep1}
                className="bg-[#0B192C] hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2 cursor-pointer"
              >
                Siguiente
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || loadingCols || nameColCount === null}
                className="bg-[#0B192C] hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {saving ? 'Guardando…' : 'Confirmar y Guardar'}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

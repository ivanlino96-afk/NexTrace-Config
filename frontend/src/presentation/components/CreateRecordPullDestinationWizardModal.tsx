import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronRight, ChevronLeft, MapPin, Check, Loader2, Copy, ClipboardCheck, Search } from 'lucide-react';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';

interface Props {
  onClose: () => void;
  onSuccess: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

const TOTAL_STEPS = 2;

export default function CreateRecordPullDestinationWizardModal({ onClose, onSuccess, onToast }: Props) {
  const [step, setStep] = React.useState(1);
  const [saving, setSaving] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const [serverName, setServerName] = React.useState('');
  const [database, setDatabase] = React.useState('');
  const [loadingTables, setLoadingTables] = React.useState(false);
  const [availableSchemas, setAvailableSchemas] = React.useState<string[]>([]);
  const [tablesBySchema, setTablesBySchema] = React.useState<Record<string, string[]>>({});
  const [schema, setSchema] = React.useState('');
  const [table, setTable] = React.useState('');

  React.useEffect(() => {
    ApiService.getNextraceServerName()
      .then(name => setServerName(name))
      .catch(() => setServerName('(unknown)'));
  }, []);

  const handleLoadTables = async () => {
    if (!database.trim()) return;
    setLoadingTables(true);
    setAvailableSchemas([]);
    setTablesBySchema({});
    setSchema('');
    setTable('');
    try {
      const res = await ApiService.getLookupTables(database.trim());
      const bySchema: Record<string, string[]> = {};
      for (const row of res.tables) {
        if (!bySchema[row.schema]) bySchema[row.schema] = [];
        bySchema[row.schema].push(row.table);
      }
      setTablesBySchema(bySchema);
      setAvailableSchemas(Object.keys(bySchema).sort());
    } catch (err: any) {
      onToast(err.message ?? 'Error loading tables', 'error');
    } finally {
      setLoadingTables(false);
    }
  };

  const tablesForSchema = schema ? (tablesBySchema[schema] ?? []) : [];

  const canProceed = React.useMemo(() => {
    if (step === 1) return database.trim().length > 0 && schema.length > 0 && table.length > 0;
    return true;
  }, [step, database, schema, table]);

  const sqlPreview = React.useMemo(() => {
    const esc = (s: string) => s.replace(/'/g, "''");
    return `INSERT INTO [NexTrace].[dbo].[RecordPullDestinations]
  ([Server], [Database], [Schema], [Table])
VALUES
  ('${esc(serverName)}', '${esc(database)}', '${esc(schema)}', '${esc(table)}');`;
  }, [serverName, database, schema, table]);

  const handleSave = async () => {
    if (!database.trim() || !schema || !table) return;
    setSaving(true);
    try {
      await ApiService.createRecordPullDestination({
        server: serverName,
        database: database.trim(),
        schema_name: schema,
        table,
      });
      onToast('Record Pull Destination created successfully', 'success');
      onSuccess();
      onClose();
    } catch (err: any) {
      onToast(err.message ?? 'Error creating the destination', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/40 flex items-center justify-center">
              <MapPin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">New destination</p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">Record Pull Destination</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress bar */}
        <div className="px-6 pt-4 flex items-center gap-1.5">
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${i + 1 <= step ? 'bg-sky-500' : 'bg-slate-200 dark:bg-slate-700'}`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="px-6 py-5 min-h-[340px]">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-4"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step 1 of {TOTAL_STEPS} — Select destination
                </p>

                {/* Server (read-only) */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Server</label>
                  <div className="w-full rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 font-mono">
                    {serverName || <span className="animate-pulse">Loading…</span>}
                  </div>
                </div>

                {/* Database input + load button */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Database</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={database}
                      onChange={e => setDatabase(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleLoadTables()}
                      placeholder="E.g. NexTrace_CD6"
                      className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleLoadTables}
                      disabled={!database.trim() || loadingTables}
                      className="bg-[#0B192C] hover:bg-slate-800 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none shrink-0"
                    >
                      {loadingTables ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      Load
                    </button>
                  </div>
                </div>

                {/* Schema dropdown */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Schema</label>
                  <select
                    value={schema}
                    onChange={e => { setSchema(e.target.value); setTable(''); }}
                    disabled={availableSchemas.length === 0}
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <option value="">
                      {availableSchemas.length === 0 ? '— Load a database first —' : '— Select schema —'}
                    </option>
                    {availableSchemas.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                {/* Table dropdown */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Table</label>
                  <select
                    value={table}
                    onChange={e => setTable(e.target.value)}
                    disabled={!schema || tablesForSchema.length === 0}
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <option value="">
                      {!schema ? '— Select a schema first —' : '— Select table —'}
                    </option>
                    {tablesForSchema.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-4"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step 2 of {TOTAL_STEPS} — Review and confirm
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Server', value: serverName || '—' },
                    { label: 'Database', value: database || '—' },
                    { label: 'Schema', value: schema || '—' },
                    { label: 'Table', value: table || '—' },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-0.5">{label}</p>
                      <p className="text-xs text-slate-900 dark:text-slate-100 font-semibold truncate font-mono">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="bg-[#0B192C] px-3 py-2 flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-rose-400" />
                    <div className="w-2 h-2 rounded-full bg-amber-400" />
                    <div className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="ml-2 text-[10px] font-mono text-slate-400 flex-1">INSERT preview</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(sqlPreview).then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        });
                      }}
                      className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg transition-all cursor-pointer text-slate-400 hover:text-white hover:bg-white/10 active:scale-90"
                      title="Copy SQL"
                    >
                      {copied
                        ? <><ClipboardCheck className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Copied</span></>
                        : <><Copy className="w-3 h-3" /><span>Copy</span></>
                      }
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono text-emerald-400 bg-slate-950 px-4 py-3 overflow-x-auto leading-relaxed">
                    {sqlPreview}
                  </pre>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep(s => s - 1) : onClose())}
            className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            {step === 1 ? 'Cancel' : 'Back'}
          </button>

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              disabled={!canProceed}
              onClick={() => setStep(s => s + 1)}
              className="bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {saving ? 'Saving…' : 'Confirm and Save'}
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

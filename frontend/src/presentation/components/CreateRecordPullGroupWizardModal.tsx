import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronRight, ChevronLeft, Layers, Check, Loader2, Copy, ClipboardCheck } from 'lucide-react';
import { RecordPullDestination, RecordPullSource } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';

interface Props {
  pullSources: RecordPullSource[];
  pullDestinations: RecordPullDestination[];
  onClose: () => void;
  onSuccess: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

interface FormState {
  description: string;
  dataFunctions: string;
  numRecsPull: string;
  sourceId: number | '';
  destinationId: number | '';
  freqSec: string;
}

const TOTAL_STEPS = 3;

export default function CreateRecordPullGroupWizardModal({ pullSources, pullDestinations, onClose, onSuccess, onToast }: Props) {
  const [step, setStep] = React.useState(1);
  const [saving, setSaving] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [form, setForm] = React.useState<FormState>({
    description: '',
    dataFunctions: '',
    numRecsPull: '',
    sourceId: '',
    destinationId: '',
    freqSec: '60',
  });

  const selectedSource = pullSources.find(s => s.ID === form.sourceId);
  const selectedDestination = pullDestinations.find(d => d.ID === form.destinationId);

  const canProceed = React.useMemo(() => {
    if (step === 1) {
      return (
        form.description.trim().length > 0 &&
        /^[\d,]+$/.test(form.dataFunctions.trim()) &&
        /^\d+$/.test(form.numRecsPull.trim()) &&
        form.numRecsPull.trim().length > 0
      );
    }
    if (step === 2) {
      return (
        form.sourceId !== '' &&
        form.destinationId !== '' &&
        /^\d+$/.test(form.freqSec) && Number(form.freqSec) > 0
      );
    }
    return true;
  }, [step, form]);

  const sqlPreview = React.useMemo(() => {
    const desc = form.description.replace(/'/g, "''");
    return `INSERT INTO [NexTrace].[dbo].[RecordPullGroups]
  ([Description], [DataFunctions], [NumRecsPull],
   [SourceID], [DestinationID], [Enabled],
   [FreqSec], [useModel])
VALUES
  ('${desc}', '${form.dataFunctions}', '${form.numRecsPull}',
   ${form.sourceId === '' ? 'NULL' : form.sourceId}, ${form.destinationId === '' ? 'NULL' : form.destinationId}, 0,
   ${form.freqSec || '60'}, 0);`;
  }, [form]);

  const handleDataFunctionsChange = (val: string) => {
    setForm(f => ({ ...f, dataFunctions: val.replace(/[^\d,]/g, '') }));
  };

  const handleSave = async () => {
    if (form.sourceId === '' || form.destinationId === '') return;
    setSaving(true);
    try {
      await ApiService.createRecordPullGroup({
        description: form.description.trim(),
        data_functions: form.dataFunctions.trim(),
        num_recs_pull: form.numRecsPull.trim(),
        source_id: form.sourceId as number,
        freq_sec: Number(form.freqSec),
        destination_id: form.destinationId as number,
      });
      onToast('Record Pull Group created successfully', 'success');
      onSuccess();
      onClose();
    } catch (err: any) {
      onToast(err.message ?? 'Error creating the group', 'error');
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
              <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">New group</p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">Record Pull Group</h2>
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
        <div className="px-6 py-5 min-h-[280px]">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-4"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step 1 of {TOTAL_STEPS} — Description and functions
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Description</label>
                  <textarea
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="E.g. Production status pull line 1"
                    maxLength={500}
                    rows={2}
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 resize-none transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    DataFunctions
                    <span className="ml-1 text-slate-300 normal-case font-normal">(comma-separated numbers)</span>
                  </label>
                  <input
                    type="text"
                    value={form.dataFunctions}
                    onChange={e => handleDataFunctionsChange(e.target.value)}
                    placeholder="E.g. 1,2,3,5"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all"
                  />
                  {form.dataFunctions.length > 0 && !/^[\d,]+$/.test(form.dataFunctions) && (
                    <p className="text-[10px] text-rose-500 font-semibold">Only numbers and commas are allowed.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">NumRecsPull</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.numRecsPull}
                    onChange={e => setForm(f => ({ ...f, numRecsPull: e.target.value.replace(/\D/g, '') }))}
                    placeholder="E.g. 100"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all"
                  />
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
                  Step 2 of {TOTAL_STEPS} — Source and frequency
                </p>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Source ID
                    <span className="ml-1 text-slate-300 normal-case font-normal">(RecordPullSources)</span>
                  </label>
                  {pullSources.length === 0 ? (
                    <div className="text-[10px] text-rose-500 font-bold p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl">
                      No sources configured. Register one in Record Pull Sources first.
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                      {pullSources.map(src => (
                        <button
                          key={src.ID}
                          type="button"
                          onClick={() => setForm(f => ({ ...f, sourceId: src.ID }))}
                          className={`w-full flex items-center gap-3 px-3.5 py-3 text-left transition-all cursor-pointer ${
                            form.sourceId === src.ID
                              ? 'bg-sky-50 dark:bg-sky-950/30'
                              : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                            form.sourceId === src.ID
                              ? 'border-sky-500 bg-sky-500'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}>
                            {form.sourceId === src.ID && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {src.Database}
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">{src.Schema}.{src.Table}</span>
                            </p>
                            <p className="text-[10px] text-slate-400 font-semibold truncate">
                              {src.Server} · ID {src.ID}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Destination ID
                    <span className="ml-1 text-slate-300 normal-case font-normal">(RecordPullDestinations)</span>
                  </label>
                  {pullDestinations.length === 0 ? (
                    <div className="text-[10px] text-rose-500 font-bold p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl">
                      No destinations configured. Register one in Record Pull Destinations first.
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                      {pullDestinations.map(dst => (
                        <button
                          key={dst.ID}
                          type="button"
                          onClick={() => setForm(f => ({ ...f, destinationId: dst.ID }))}
                          className={`w-full flex items-center gap-3 px-3.5 py-3 text-left transition-all cursor-pointer ${
                            form.destinationId === dst.ID
                              ? 'bg-sky-50 dark:bg-sky-950/30'
                              : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                            form.destinationId === dst.ID
                              ? 'border-sky-500 bg-sky-500'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}>
                            {form.destinationId === dst.ID && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {dst.Database}
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">{dst.Schema}.{dst.Table}</span>
                            </p>
                            <p className="text-[10px] text-slate-400 font-semibold font-mono truncate">
                              {dst.Server} · ID {dst.ID}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    FreqSec
                    <span className="ml-1 text-slate-300 normal-case font-normal">(frequency in seconds)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.freqSec}
                    onChange={e => setForm(f => ({ ...f, freqSec: e.target.value.replace(/\D/g, '') }))}
                    placeholder="60"
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all"
                  />
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="space-y-4"
              >
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step 3 of {TOTAL_STEPS} — Review and confirm
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'SourceID', value: `${selectedSource?.Database ?? '—'} (ID ${form.sourceId})` },
                    { label: 'DestinationID', value: selectedDestination ? `${selectedDestination.Database} (ID ${form.destinationId})` : `ID ${form.destinationId}` },
                    { label: 'FreqSec', value: `${form.freqSec}s` },
                    { label: 'NumRecsPull', value: form.numRecsPull },
                    { label: 'Enabled', value: '0 (inactive)' },
                    { label: 'useModel', value: '0' },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 border border-slate-100 dark:border-slate-700">
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mb-0.5">{label}</p>
                      <p className="text-xs text-slate-900 dark:text-slate-100 font-semibold truncate">{value}</p>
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

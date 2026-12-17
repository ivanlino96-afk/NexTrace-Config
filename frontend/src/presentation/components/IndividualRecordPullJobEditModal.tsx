import { motion } from 'motion/react';
import { Database, Loader2, X } from 'lucide-react';
import type { IndividualRecordPullJob } from '../../domain/entities';
import { recordPullJobLabel } from '../../domain/recordPull';
import { useIndividualRecordPullJobEditor } from '../viewmodels/useIndividualRecordPullJobEditor';
import type { ToastType } from './Toast';

interface IndividualRecordPullJobEditModalProps {
  dbName: string;
  stationId: string;
  job: IndividualRecordPullJob;
  onUpdated: (job: IndividualRecordPullJob) => void;
  onClose: () => void;
  onToast: (message: string, type: ToastType) => void;
}

export default function IndividualRecordPullJobEditModal(props: IndividualRecordPullJobEditModalProps) {
  const { dbName, stationId, job, onClose } = props;
  const editor = useIndividualRecordPullJobEditor(props);
  const locked = editor.saving || !editor.isAdmin || editor.statusUnavailable;
  const sourceLocked = locked || editor.busy;
  const configuredSource = editor.configuredSource;
  const source = configuredSource?.source;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9300] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={event => { if (event.target === event.currentTarget && !editor.saving) onClose(); }}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="individual-record-pull-job-title"
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -15 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
              <Database className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="individual-record-pull-job-title" className="text-sm font-bold text-slate-900 dark:text-slate-100">Edit individual Record Pull</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{stationId} · {dbName}</p>
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} disabled={editor.saving} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </header>
        <form onSubmit={event => { event.preventDefault(); void editor.save(); }}>
          <div className="space-y-5 px-6 py-5">
            <section aria-labelledby="individual-record-pull-source" className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800">
              <h3 id="individual-record-pull-source" className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Configured source
              </h3>
              <div aria-live="polite" className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {source ? (
                  <>
                    <p className="break-all font-mono font-medium text-slate-800 dark:text-slate-200">
                      {source.Database}.{source.Schema}.{source.Table}
                    </p>
                    <p className="mt-1 break-all">Source ID {source.ID}{source.Server ? ` · ${source.Server}` : ''}</p>
                  </>
                ) : editor.source.status === 'loading' ? (
                  'Loading source…'
                ) : editor.source.status === 'error' ? (
                  'Could not read the configured source.'
                ) : configuredSource ? (
                  `Source ID ${configuredSource.sourceId} is unavailable.`
                ) : 'Record Pull group is unavailable.'}
              </div>
              {configuredSource && (
                <>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    LastRecID <span className="font-mono">{configuredSource.lastRecId ?? 'NULL'}</span>
                  </p>
                  {editor.isAdmin && (
                    <div className="mt-3 space-y-3">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Source
                        <select
                          value={editor.sourceId}
                          onChange={event => editor.selectSource(Number(event.target.value))}
                          disabled={sourceLocked || configuredSource.sources.length === 0}
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {!source && <option value={configuredSource.sourceId}>Unavailable source · ID {configuredSource.sourceId}</option>}
                          {configuredSource.sources.map(option => (
                            <option key={option.ID} value={option.ID}>
                              {option.Database}.{option.Schema}.{option.Table} · ID {option.ID}{option.Server ? ` · ${option.Server}` : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={editor.resetLastRecId}
                          onChange={event => editor.setResetLastRecId(event.target.checked)}
                          disabled={sourceLocked || !editor.canEditCursor}
                          aria-describedby="individual-record-pull-cursor"
                          className="h-4 w-4 accent-sky-600"
                        />
                        Reset LastRecID on save
                      </label>
                      <p id="individual-record-pull-cursor" className="text-xs text-slate-600 dark:text-slate-300">
                        {editor.busy ? 'Wait for the current run to finish before changing the source or cursor.'
                          : editor.resetLastRecId || configuredSource.lastRecId === null
                          ? 'The next pull starts from the beginning of the selected source.'
                          : editor.sourceChanged
                            ? 'The current LastRecID will be used in the new source.'
                            : 'The saved LastRecID is kept unless you reset it.'}
                      </p>
                    </div>
                  )}
                </>
              )}
            </section>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Records per pull
              <input
                type="text"
                inputMode="numeric"
                value={editor.records}
                onChange={event => editor.setRecords(event.target.value)}
                disabled={locked}
                aria-invalid={editor.invalidRecords}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-sky-600 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </label>
            {editor.invalidRecords && <p className="text-xs text-rose-700 dark:text-rose-300">Enter a whole number from 1 to 2,147,483,647.</p>}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800">
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">SQL Agent job</span>
                <span className="mt-1 block break-words text-xs text-slate-500 dark:text-slate-400">{job.job_name}</span>
                <span role="status" className="mt-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {editor.statusUnavailable ? 'Status unavailable' : recordPullJobLabel(editor.savedJob)}
                </span>
              </span>
              {editor.isAdmin && (
                <button type="button" disabled={locked} onClick={() => void editor.toggleJob()}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15253F] disabled:cursor-not-allowed disabled:opacity-50">
                  {(editor.action === 'enable' || editor.action === 'disable') && (
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  )}
                  {editor.action === 'disable' ? 'Disabling…' : editor.action === 'enable' ? 'Enabling…'
                    : editor.savedJob.enabled ? 'Disable job' : 'Enable job'}
                </button>
              )}
            </div>

            {!editor.isAdmin && <p className="text-xs text-slate-500 dark:text-slate-400">Administrator access is required to edit these settings.</p>}
            {editor.error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{editor.error}</p>}
          </div>
          <footer className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
            <button type="button" onClick={onClose} disabled={editor.saving} className="rounded-full bg-[#0B192C] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#15253F] disabled:opacity-50">
              {editor.isAdmin ? 'Cancel' : 'Close'}
            </button>
            {editor.isAdmin && (
              <button type="submit" disabled={!editor.canSave} className="flex items-center gap-2 rounded-full bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50">
                {editor.action === 'settings' && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {editor.action === 'settings' ? 'Saving…' : 'Save changes'}
              </button>
            )}
          </footer>
        </form>
      </motion.section>
    </motion.div>
  );
}

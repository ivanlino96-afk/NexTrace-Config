import { useCallback, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, Database, Loader2, Plus, Power, PowerOff, RefreshCw, X } from 'lucide-react';
import type { IndividualRecordPullJob } from '../../domain/entities';
import { recordPullJobLabel } from '../../domain/recordPull';
import { previewIndividualRecordPull, recordPullSourceName, useIndividualRecordPullSetup } from '../viewmodels/useIndividualRecordPullSetup';
import type { RecordPullStep } from '../viewmodels/useIndividualRecordPullSetup';
import DangerConfirmModal from './DangerConfirmModal';
import type { ToastType } from './Toast';

interface Props {
  dbName: string;
  stationOp: string;
  stationId: string;
  cellName: string | null;
  onClose: () => void;
  onSuccess: () => void;
  onJobUpdated: (job: IndividualRecordPullJob) => void;
  onEditJob: (job: IndividualRecordPullJob) => void;
  onConfirmSql: (sql: string, onConfirm: () => Promise<void>) => void;
  onToast: (msg: string, type: ToastType) => void;
}

const input = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const label = 'space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300';
const primary = 'inline-flex items-center justify-center gap-2 rounded-full bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-50';
const secondary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15253F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-50';
const motionState = { initial: { opacity: 0, y: 15 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -15 } };
const rateFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const stepInfo: Record<RecordPullStep, { label: string; title: string; description: string }> = {
  source: { label: 'Source', title: 'Choose the source', description: 'Select where this station’s records come from.' },
  job: { label: 'Job setup', title: 'Name the job', description: 'Edit the area to change the job name in SQL Server Agent.' },
  schedule: { label: 'Schedule', title: 'Set the schedule', description: 'Choose the batch size, first run time and interval.' },
  review: { label: 'Review', title: 'Review your configuration', description: 'Check the settings before creating the job.' },
};

export default function IndividualRecordPullWizardModal({
  dbName, stationOp, stationId, cellName, onClose, onSuccess, onJobUpdated, onEditJob, onConfirmSql, onToast,
}: Props) {
  const vm = useIndividualRecordPullSetup(dbName, stationId, cellName);
  const updatingJob = vm.updatingGroupId !== null;
  const [confirmMigration, setConfirmMigration] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useCallback((heading: HTMLHeadingElement | null) => {
    if (heading) {
      bodyRef.current?.scrollTo({ top: 0 });
      heading.focus({ preventScroll: true });
    }
  }, []);

  function review() {
    if (!vm.setup) return;
    onConfirmSql(previewIndividualRecordPull(vm.setup, vm.groupName), async () => {
      const result = await vm.save();
      if (result) {
        onToast('Individual Record Pull job created.', 'success');
        onSuccess();
      }
    });
  }

  async function toggleJob(job: IndividualRecordPullJob) {
    const updated = await vm.toggleJob(job);
    if (!updated) return;
    onJobUpdated(updated);
    onToast(updated.enabled ? 'SQL Agent job enabled.' : 'SQL Agent job disabled.', 'success');
  }

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={event => { if (event.target === event.currentTarget && !vm.saving && !updatingJob) onClose(); }}
    >
      <motion.section
        {...motionState}
        role="dialog" aria-modal="true" aria-label="Configure individual Record Pull"
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700 sm:px-6">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[#0B192C] dark:text-white">Configure individual Record Pull</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {stationId} · OP {stationOp} · {dbName}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={vm.saving || updatingJob} aria-label="Close"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 disabled:opacity-50 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div ref={bodyRef} className="min-h-32 overflow-y-auto px-5 py-4 sm:px-6">
          <AnimatePresence mode="wait">
            {!vm.snapshot ? (
              <motion.div key="load" {...motionState} className="space-y-3" role="status">
                {vm.error ? (
                  <>
                    <p className="text-sm text-rose-700 dark:text-rose-300">{vm.error}</p>
                    <button type="button" className={secondary} onClick={vm.refresh}>Retry</button>
                  </>
                ) : (
                  <p className="flex items-center gap-2 py-3 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    {vm.refreshing ? 'Refreshing station jobs…' : 'Loading station jobs…'}
                  </p>
                )}
              </motion.div>
            ) : vm.overview ? (
              <motion.div key="overview" {...motionState}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Jobs by source</h3>
                  <button type="button" onClick={vm.refresh} aria-label="Refresh job status" disabled={updatingJob}
                    className="inline-flex items-center gap-1.5 rounded-lg p-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-600 disabled:opacity-50 dark:text-sky-300 dark:hover:bg-slate-800">
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                </div>
                {vm.statusUnavailable && <p role="status" className="mb-3 text-xs text-slate-600 dark:text-slate-300">SQL Agent status is temporarily unavailable.</p>}
                {vm.error && <p role="alert" className="mb-3 text-xs text-rose-700 dark:text-rose-300">{vm.error}</p>}
                {vm.assignments.length ? (
                  <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
                    {vm.assignments.map(assignment => {
                      const { group, source, job, individualArea, stationCount } = assignment;
                      const individualJob = job && individualArea
                        ? { ...job, groupId: group.ID, recordsPerPull: String(group.NumRecsPull ?? '') } : null;
                      const isUpdating = vm.updatingGroupId === group.ID;
                      const toggle = individualJob?.enabled
                        ? { label: 'Disable job', progress: 'Disabling…', Icon: PowerOff, className: secondary }
                        : { label: 'Enable job', progress: 'Enabling…', Icon: Power, className: primary };
                      return (
                        <li key={group.ID} className="flex flex-wrap items-center gap-3 px-3 py-3">
                          <div className="min-w-0 flex-1 basis-64">
                            <p className="break-all text-sm font-semibold text-slate-900 dark:text-white">
                              {recordPullSourceName(source, group.SourceID)}
                            </p>
                            <p className="mt-0.5 break-all text-xs text-slate-500 dark:text-slate-400">
                              {individualArea ? 'Individual' : 'Shared'} · {job?.job_name ?? group.Description} · Group {group.ID}
                            </p>
                          </div>
                          <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (job?.running && !vm.statusUnavailable
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                            {vm.statusUnavailable ? 'Status unavailable' : recordPullJobLabel(job)}
                          </span>
                          {individualArea && (individualJob ? (
                            <div className="flex flex-wrap gap-2">
                              <AnimatePresence initial={false}>
                                {vm.isAdmin && (
                                  <motion.button type="button" {...motionState} exit={{ opacity: 0, pointerEvents: 'none' }}
                                    onClick={() => void toggleJob(individualJob)} className={toggle.className}
                                    aria-label={toggle.label + ' ' + individualJob.job_name} aria-busy={isUpdating}
                                    disabled={updatingJob || vm.statusUnavailable}>
                                    {isUpdating
                                      ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                      : <toggle.Icon className="h-4 w-4" aria-hidden="true" />}
                                    {isUpdating ? toggle.progress : toggle.label}
                                  </motion.button>
                                )}
                              </AnimatePresence>
                              <button type="button" onClick={() => onEditJob(individualJob)} disabled={updatingJob}
                                  className={secondary} aria-label={'Edit ' + individualJob.job_name}>
                                <Database className="h-4 w-4" aria-hidden="true" /> Edit
                              </button>
                            </div>
                          ) : stationCount === 1 && (
                            <button type="button" onClick={() => vm.resume(assignment)} className={secondary} disabled={updatingJob}>Create job</button>
                          ))}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    This station has no Record Pull groups for {dbName}.
                  </p>
                )}
              </motion.div>
            ) : (
              <motion.div key="wizard" {...motionState} className="space-y-5">
                <ol aria-label="Setup progress" className="grid grid-cols-2 gap-2 sm:flex">
                  {vm.steps.map((step, index) => {
                    const active = index === vm.stepIndex;
                    const completed = index < vm.stepIndex;
                    return (
                      <li key={step} className="min-w-0 flex-1">
                        <button type="button" aria-current={active ? 'step' : undefined}
                          disabled={!completed || vm.saving} onClick={() => vm.goBackTo(step)}
                          className={'flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold focus-visible:outline-2 focus-visible:outline-sky-600 ' + (active
                            ? 'border-sky-600 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200'
                            : 'border-slate-200 text-slate-600 enabled:hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:enabled:hover:bg-slate-800')}>
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/75 text-slate-600 dark:bg-slate-800 dark:text-slate-200" aria-hidden="true">
                            {completed ? <Check className="h-3.5 w-3.5" /> : index + 1}
                          </span>
                          <span>{stepInfo[step].label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>

                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={vm.step} {...motionState} className="space-y-4">
                    <div>
                      <h3 tabIndex={-1} ref={headingRef} className="text-base font-bold text-[#0B192C] outline-none dark:text-white">
                        {stepInfo[vm.step].title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{stepInfo[vm.step].description}</p>
                    </div>

                    {vm.step === 'source' && (
                      <>
                        <label className={label}>
                          <span>Source</span>
                          <select value={vm.form.sourceId} onChange={event => vm.selectSource(Number(event.target.value))} className={input}>
                            <option value={0}>Choose a source</option>
                            {vm.sourceOptions.map(source => (
                              <option key={source.ID} value={source.ID}>{recordPullSourceName(source, source.ID)} · #{source.ID}</option>
                            ))}
                          </select>
                        </label>
                        {!!vm.shared.length && (
                          <label className={label}>
                            <span>Shared assignment</span>
                            <select value={vm.form.migrateId}
                              onChange={event => vm.setForm(form => ({ ...form, migrateId: Number(event.target.value) }))} className={input}>
                              <option value={0}>Keep existing assignments</option>
                              {vm.shared.map(item => (
                                <option key={item.station.ID} value={item.station.ID}
                                  disabled={item.stationCount < 2 || item.job?.enabled || item.job?.running || item.job?.queued}>
                                  {'Migrate from ' + item.group.Description + (item.stationCount < 2
                                    ? ' · last station' : item.job?.enabled || item.job?.running || item.job?.queued ? ' · pause shared job first' : '')}
                                </option>
                              ))}
                            </select>
                            <span className="block font-normal text-slate-500 dark:text-slate-400">
                              Migration removes this station from the selected shared group after the new job is created.
                            </span>
                          </label>
                        )}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className={label}>
                            <span>DataFunctions</span>
                            <input className={input} value={vm.form.dataFunctions}
                              onChange={event => vm.setForm(form => ({ ...form, dataFunctions: event.target.value }))} />
                          </label>
                          <label className={label}>
                            <span>Initial LastRecID</span>
                            <input className={input} inputMode="numeric" placeholder="Start at the beginning" value={vm.form.cursor}
                              onChange={event => vm.setForm(form => ({ ...form, cursor: event.target.value }))} />
                          </label>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">The job reads records after the initial LastRecID. Leave it blank to start at the beginning of this source.</p>
                        <p className="text-sm text-slate-500 dark:text-slate-400">Destination <span className="font-semibold text-slate-700 dark:text-slate-200">{dbName}</span></p>
                      </>
                    )}

                    {vm.step === 'job' && (
                      <>
                        <label className={label}>
                          <span>Area</span>
                          <input className={input} maxLength={50} value={vm.form.area} aria-invalid={vm.nameInUse}
                            onChange={event => vm.setForm(form => ({ ...form, area: event.target.value }))} />
                        </label>
                        {vm.form.area.trim() && (
                          <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
                            <p className="text-xs text-slate-500 dark:text-slate-400">SQL Agent job name</p>
                            <p className="mt-1 break-all text-sm font-semibold text-slate-900 dark:text-slate-100">{vm.generatedJobName}</p>
                          </div>
                        )}
                        {vm.nameInUse && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">A job already uses this name. Choose a different area for this source.</p>}
                        {vm.existing && (
                          <p className="text-sm text-slate-500 dark:text-slate-400">Existing group <span className="font-semibold text-slate-700 dark:text-slate-200">{vm.groupName}</span></p>
                        )}
                      </>
                    )}

                    {vm.step === 'schedule' && (
                      <>
                        {!vm.existing && (
                          <label className={label}>
                            <span>Records per pull</span>
                            <input className={input} inputMode="numeric" value={vm.form.recordsPerPull}
                              onChange={event => vm.setForm(form => ({ ...form, recordsPerPull: event.target.value }))} />
                          </label>
                        )}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className={label}>
                            <span>Interval (seconds)</span>
                            <input className={input} type="number" min={10} max={86399} value={vm.form.interval}
                              onChange={event => vm.setForm(form => ({ ...form, interval: event.target.value }))} />
                          </label>
                          <label className={label}>
                            <span>Start time (SQL Server)</span>
                            <input className={input} type="time" value={vm.form.startTime}
                              onChange={event => vm.setForm(form => ({ ...form, startTime: event.target.value }))} />
                          </label>
                        </div>
                        {vm.recordsPerMinute !== null && (
                          <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-200">
                            Configured rate <strong>{vm.recordsPerMinute < 0.01 ? '< 0.01' : rateFormat.format(vm.recordsPerMinute)} records/min</strong>
                          </p>
                        )}
                      </>
                    )}

                    {vm.step === 'review' && (
                      <>
                        <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700 sm:grid-cols-2">
                          {[
                            ['Source', recordPullSourceName(vm.source, vm.form.sourceId)],
                            ['Destination', dbName],
                            ['Job name', vm.generatedJobName],
                            ['Group', vm.groupName],
                            ['Records per pull', rateFormat.format(Number(vm.form.recordsPerPull))],
                            ['DataFunctions', vm.form.dataFunctions],
                            ['Initial LastRecID', vm.form.cursor || 'Beginning of source'],
                            ['Schedule', 'Every ' + vm.form.interval + ' s from ' + vm.form.startTime + ' (SQL Server)'],
                            ['Shared assignment', vm.migration ? 'Migrate from ' + vm.migration.group.Description : 'Keep existing assignments'],
                            ['Initial status', 'Disabled'],
                          ].map(([name, detail]) => (
                            <div key={name}>
                              <dt className="text-xs text-slate-500 dark:text-slate-400">{name}</dt>
                              <dd className="mt-0.5 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{detail}</dd>
                            </div>
                          ))}
                        </dl>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Enable one job per station at a time to avoid overlapping pulls.</p>
                      </>
                    )}
                    {vm.error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{vm.error}</p>}
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {vm.snapshot && (
          <footer className="flex flex-wrap justify-between gap-3 border-t border-slate-200 px-5 py-4 dark:border-slate-700 sm:px-6">
            {vm.overview ? (
              <>
                <button type="button" className={secondary} onClick={onClose} disabled={updatingJob}>Close</button>
                <button type="button" className={primary} disabled={!vm.sourceOptions.length || updatingJob} onClick={vm.startNew}>
                  <Plus className="h-4 w-4" /> Add source job
                </button>
              </>
            ) : (
              <>
                <button type="button" className={secondary} onClick={vm.back} disabled={vm.saving}>
                  <ChevronLeft className="h-4 w-4" /> Back
                </button>
                {vm.step === 'review' ? (
                  <button type="button" className={primary} disabled={!vm.setup || vm.saving}
                    onClick={() => vm.migration ? setConfirmMigration(true) : review()}>
                    {vm.saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Review SQL
                  </button>
                ) : (
                  <button type="button" className={primary} disabled={!vm.canContinue || vm.saving} onClick={vm.next}>
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
          </footer>
        )}
      </motion.section>

      <DangerConfirmModal isOpen={confirmMigration && !!vm.migration} onClose={() => setConfirmMigration(false)}
        title="Migrate station assignment" itemLabel={stationId}
        consequence={'The shared group ' + (vm.migration?.group.Description ?? '') + ' will stop pulling this station after the individual job is created.'}
        onConfirm={async () => { setConfirmMigration(false); review(); }} />
    </motion.div>
  );
}

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, ChevronRight, ChevronLeft, Check, Loader2, Copy, ClipboardCheck,
  CheckCircle2, XCircle, RotateCcw, Wand2, AlertTriangle, Layers,
} from 'lucide-react';
import { RecordPullGroup, RecordPullStation, RecordPullSource, RecordPullDestination } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { ToastType } from './Toast';
import DangerConfirmModal from './DangerConfirmModal';

interface Props {
  stationOp: string;
  stationId: string;
  onClose: () => void;
  onSuccess: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

type Status = 'new' | 'shared' | 'dedicated_needs_job' | 'complete';
type Phase = 'loading' | 'wizard' | 'executing' | 'success' | 'error';
type ExecStep = 'group' | 'station' | 'job';

interface FormState {
  area: string;
  dataFunctions: string;
  numRecsPull: string;
  freqSec: string;
  sourceId: number | '';
  destinationId: number | '';
  jobEnabled: boolean;
  scheduleInterval: string;
  scheduleStartTime: string;
}

const DEFAULT_FORM: FormState = {
  area: '',
  dataFunctions: '10,12',
  numRecsPull: '5000',
  freqSec: '60',
  sourceId: '',
  destinationId: '',
  jobEnabled: true,
  scheduleInterval: '30',
  scheduleStartTime: '00:00',
};

function deriveAreaGuess(description: string): string {
  // Already-dedicated group used as a template (e.g. "Nxt_Shaft_SD802468X01") — strip the
  // trailing StationID too, not just the "Nxt_" prefix, or the guess doubles up the old StationID.
  const dedicatedMatch = description.match(/^Nxt_(.+)_SD\w+$/);
  if (dedicatedMatch) return dedicatedMatch[1];
  const prefixes = ['Nxt_', 'Nextrace_CD6_', 'Nextrace_'];
  for (const p of prefixes) {
    if (description.startsWith(p)) return description.slice(p.length);
  }
  return description;
}

function toStartTimeInt(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 10000 + (m || 0) * 100;
}

function buildJobSqlPreview(jobName: string, groupId: number | string, interval: string, startTime: string, enabled: boolean): string {
  const freqSubdayInterval = parseInt(interval) || 30;
  const startTimeInt = toStartTimeInt(startTime);
  const jn = jobName.replace(/'/g, "''");
  const enabledVal = enabled ? 1 : 0;

  return `USE msdb;
GO
DECLARE @jobId BINARY(16)

IF NOT EXISTS (
  SELECT name FROM msdb.dbo.syscategories
  WHERE name = N'Data Collector' AND category_class = 1
)
  EXEC msdb.dbo.sp_add_category
    @class = N'JOB', @type = N'LOCAL', @name = N'Data Collector'

EXEC msdb.dbo.sp_add_job
  @job_name    = N'${jn}',
  @enabled     = ${enabledVal},
  @category_name = N'Data Collector',
  @job_id      = @jobId OUTPUT

EXEC msdb.dbo.sp_add_jobstep
  @job_id           = @jobId,
  @step_name        = N'${jn} - Step 1',
  @step_id          = 1,
  @on_success_action = 1,
  @on_fail_action   = 2,
  @subsystem        = N'TSQL',
  @command          = N'EXECUTE NexTrace.dbo.sp_Pre_Proc_Pull_Recs_By_RecID
  @Input_RecordPullGroupsID = ${groupId};',
  @database_name    = N'NexTrace'

EXEC msdb.dbo.sp_add_jobschedule
  @job_id               = @jobId,
  @name                 = N'${jn} - Schedule',
  @enabled              = 1,
  @freq_type            = 4,
  @freq_interval        = 1,
  @freq_subday_type     = 2,
  @freq_subday_interval = ${freqSubdayInterval},
  @active_start_time    = ${startTimeInt}

EXEC msdb.dbo.sp_add_jobserver
  @job_id = @jobId, @server_name = N'(local)'
GO`;
}

export default function IndividualRecordPullWizardModal({ stationOp, stationId, onClose, onSuccess, onToast }: Props) {
  const [phase, setPhase] = React.useState<Phase>('loading');
  const [status, setStatus] = React.useState<Status | null>(null);
  const [step, setStep] = React.useState(1);
  const [copied, setCopied] = React.useState(false);

  const [groups, setGroups] = React.useState<RecordPullGroup[]>([]);
  const [stations, setStations] = React.useState<RecordPullStation[]>([]);
  const [sources, setSources] = React.useState<RecordPullSource[]>([]);
  const [destinations, setDestinations] = React.useState<RecordPullDestination[]>([]);
  const [jobStatus, setJobStatus] = React.useState<Record<string, { job_name: string; enabled: boolean }>>({});

  const [existingStation, setExistingStation] = React.useState<RecordPullStation | null>(null);
  const [currentGroup, setCurrentGroup] = React.useState<RecordPullGroup | null>(null);

  const [form, setForm] = React.useState<FormState>(DEFAULT_FORM);

  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
  const [deleteDone, setDeleteDone] = React.useState(false);
  const [showAbandonWarning, setShowAbandonWarning] = React.useState(false);

  const [createdGroupId, setCreatedGroupId] = React.useState<number | null>(null);
  const [createdStationRowId, setCreatedStationRowId] = React.useState<number | null>(null);
  const [execProgress, setExecProgress] = React.useState<ExecStep[]>([]);
  const [errorMsg, setErrorMsg] = React.useState('');
  const [errorStep, setErrorStep] = React.useState<ExecStep | null>(null);

  // Load current Record Pull state for this StationID
  React.useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    Promise.all([
      ApiService.getRecordPullGroups(),
      ApiService.getRecordPullStations(),
      ApiService.getRecordPullSources(),
      ApiService.getRecordPullDestinations(),
      ApiService.getRecordPullGroupsJobStatus(),
    ]).then(([g, s, src, dest, js]) => {
      if (cancelled) return;
      setGroups(g);
      setStations(s);
      setSources(src);
      setDestinations(dest);
      setJobStatus(js);

      const foundStation = s.find(st => st.StationID === stationId) ?? null;
      setExistingStation(foundStation);

      if (!foundStation) {
        setStatus('new');
        setCurrentGroup(null);
      } else {
        const group = g.find(gr => gr.ID === foundStation.RecordPullGroupsID) ?? null;
        setCurrentGroup(group);
        const isDedicated = !!group && new RegExp(`^Nxt_.+_${stationId}$`).test(group.Description);
        if (isDedicated && group) {
          const hasJob = js[String(group.ID)] != null;
          setStatus(hasJob ? 'complete' : 'dedicated_needs_job');
          const m = group.Description.match(new RegExp(`^Nxt_(.+)_${stationId}$`));
          setForm(f => ({ ...f, area: m ? m[1] : deriveAreaGuess(group.Description) }));
        } else if (group) {
          setStatus('shared');
          setForm(f => ({
            ...f,
            area: deriveAreaGuess(group.Description),
            dataFunctions: group.DataFunctions,
            numRecsPull: group.NumRecsPull,
            freqSec: String(group.FreqSec),
            sourceId: group.SourceID,
            destinationId: group.DestinationID,
          }));
        } else {
          setStatus('new');
        }
      }
      setPhase('wizard');
    }).catch(err => {
      if (cancelled) return;
      onToast(err.message ?? 'Error loading Record Pull state', 'error');
      onClose();
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationId]);

  const totalSteps = status === 'dedicated_needs_job' ? 2 : 3;
  const groupStep = status === 'dedicated_needs_job' ? -1 : 1;
  const jobStep = status === 'dedicated_needs_job' ? 1 : 2;
  const reviewStep = status === 'dedicated_needs_job' ? 2 : 3;

  function applyTemplate(group: RecordPullGroup) {
    setForm(f => ({
      ...f,
      area: deriveAreaGuess(group.Description),
      dataFunctions: group.DataFunctions,
      numRecsPull: group.NumRecsPull,
      freqSec: String(group.FreqSec),
      sourceId: group.SourceID,
      destinationId: group.DestinationID,
    }));
  }

  const groupDescription = `Nxt_${form.area}_${stationId}`;
  const jobName = `RecPullGroup_${form.area}_${stationId}`;

  const canProceedGroupStep = React.useMemo(() => {
    if (status === 'shared' && !deleteDone) return false;
    return (
      form.area.trim().length > 0 &&
      form.sourceId !== '' &&
      form.destinationId !== '' &&
      /^[\d,]+$/.test(form.dataFunctions.trim()) &&
      /^\d+$/.test(form.numRecsPull.trim())
    );
  }, [status, deleteDone, form]);

  const canProceedJobStep = React.useMemo(() => {
    return form.area.trim().length > 0 &&
      /^\d+$/.test(form.scheduleInterval) && Number(form.scheduleInterval) > 0 &&
      /^\d{2}:\d{2}$/.test(form.scheduleStartTime);
  }, [form]);

  const sqlPreview = React.useMemo(() => {
    const parts: string[] = [];
    const jobGroupRef = status === 'dedicated_needs_job' ? (currentGroup?.ID ?? '<group ID>') : '<new group ID>';
    if (status === 'new' || status === 'shared') {
      if (status === 'shared' && currentGroup) {
        parts.push(`-- 0) Already done: station removed from shared group ${currentGroup.Description} (ID ${currentGroup.ID})`);
      }
      const desc = groupDescription.replace(/'/g, "''");
      parts.push(`-- 1) Create dedicated group
INSERT INTO [NexTrace].[dbo].[RecordPullGroups]
  ([Description], [DataFunctions], [NumRecsPull],
   [SourceID], [DestinationID], [Enabled],
   [FreqSec], [useModel])
VALUES
  ('${desc}', '${form.dataFunctions}', '${form.numRecsPull}',
   ${form.sourceId === '' ? 'NULL' : form.sourceId}, ${form.destinationId === '' ? 'NULL' : form.destinationId}, 0,
   ${form.freqSec || '60'}, 0);`);
      parts.push(`-- 2) Register station under new group
INSERT INTO [NexTrace].[dbo].[RecordPullStations]
    ([RecordPullGroupsID], [StationID], [Enabled])
VALUES
    (<new group ID>, '${stationId}', 1);`);
    }
    parts.push(`-- 3) Create SQL Agent job\n${buildJobSqlPreview(jobName, jobGroupRef, form.scheduleInterval, form.scheduleStartTime, form.jobEnabled)}`);
    return parts.join('\n\n');
  }, [status, groupDescription, form, stationId, jobName, currentGroup]);

  async function runExecution() {
    setPhase('executing');
    try {
      let groupId = createdGroupId ?? (status === 'dedicated_needs_job' ? currentGroup!.ID : null);

      if (groupId === null) {
        try {
          const res = await ApiService.createRecordPullGroup({
            description: groupDescription,
            data_functions: form.dataFunctions.trim(),
            num_recs_pull: form.numRecsPull.trim(),
            source_id: form.sourceId as number,
            freq_sec: Number(form.freqSec),
            destination_id: form.destinationId as number,
          });
          groupId = res.id;
          setCreatedGroupId(res.id);
          setExecProgress(p => [...p, 'group']);
        } catch (err: any) {
          setErrorStep('group');
          setErrorMsg(err.message ?? 'Error creating Record Pull Group');
          setPhase('error');
          return;
        }
      }

      if (createdStationRowId === null && status !== 'dedicated_needs_job') {
        try {
          const res = await ApiService.createRecordPullStation({
            group_id: groupId,
            station_id: stationId,
            enabled: true,
          });
          setCreatedStationRowId(res.id);
          setExecProgress(p => [...p, 'station']);
        } catch (err: any) {
          setErrorStep('station');
          setErrorMsg(err.message ?? 'Error registering Record Pull Station');
          setPhase('error');
          return;
        }
      }

      try {
        await ApiService.createAgentJob({
          job_name: jobName,
          group_id: groupId,
          freq_subday_type: 2,
          freq_subday_interval: Number(form.scheduleInterval),
          start_time_int: toStartTimeInt(form.scheduleStartTime),
          enabled: form.jobEnabled,
        });
        setExecProgress(p => [...p, 'job']);
      } catch (err: any) {
        setErrorStep('job');
        setErrorMsg(err.message ?? 'Error creating SQL Agent Job');
        setPhase('error');
        return;
      }

      setPhase('success');
      onToast('Individual Record Pull setup complete', 'success');
    } catch (err: any) {
      setErrorMsg(err.message ?? 'Unexpected error');
      setPhase('error');
    }
  }

  function handleCopy() {
    navigator.clipboard.writeText(sqlPreview).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // Station was already removed from its shared group but no new group/job exists yet —
  // closing now leaves it orphaned (nothing pulls its records).
  const wouldOrphanStation = deleteDone && createdGroupId === null && phase !== 'success';

  function requestClose() {
    if (wouldOrphanStation) {
      setShowAbandonWarning(true);
    } else {
      onClose();
    }
  }

  const inputClass =
    'w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder-slate-300 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-all';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && phase !== 'executing' && requestClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg overflow-hidden flex flex-col"
        style={{ maxHeight: '90vh' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-center">
              <Wand2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">OP {stationOp} · {stationId}</p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">Individual Record Pull Setup</h2>
            </div>
          </div>
          <button
            onClick={phase !== 'executing' ? requestClose : undefined}
            disabled={phase === 'executing'}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress bar */}
        {phase === 'wizard' && status !== 'complete' && (
          <div className="px-6 pt-4 flex items-center gap-1.5 shrink-0">
            {Array.from({ length: totalSteps }, (_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${i + 1 <= step ? 'bg-indigo-500' : 'bg-slate-200 dark:bg-slate-700'}`}
              />
            ))}
          </div>
        )}

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto flex-1">
          <AnimatePresence mode="wait">
            {phase === 'loading' && (
              <motion.div key="loading" className="flex items-center justify-center gap-2 text-slate-400 py-10">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-xs font-semibold">Checking current Record Pull state…</span>
              </motion.div>
            )}

            {phase === 'wizard' && status === 'complete' && currentGroup && (
              <motion.div key="complete" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-5 h-5" />
                  <p className="text-sm font-bold">Already fully configured</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 border border-slate-100 dark:border-slate-700 space-y-1">
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Group</p>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{currentGroup.Description} (ID {currentGroup.ID})</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 border border-slate-100 dark:border-slate-700 space-y-1">
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">SQL Agent Job</p>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{jobStatus[String(currentGroup.ID)]?.job_name}</p>
                </div>
              </motion.div>
            )}

            {phase === 'wizard' && status !== 'complete' && step === groupStep && (status === 'new' || status === 'shared') && (
              <motion.div key="step-group" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.15 }} className="space-y-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step {step} of {totalSteps} — Group and station
                </p>

                {status === 'shared' && currentGroup && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-3 space-y-2">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="w-4 h-4" />
                      <p className="text-xs font-bold">Currently under a shared group</p>
                    </div>
                    <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
                      {currentGroup.Description} (ID {currentGroup.ID}) · {stations.filter(s => s.RecordPullGroupsID === currentGroup.ID).length} stations
                    </p>
                    {!deleteDone ? (
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(true)}
                        className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white transition-all cursor-pointer"
                      >
                        Migrate (remove from shared group)
                      </button>
                    ) : (
                      <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Removed from shared group
                      </p>
                    )}
                  </div>
                )}

                {(status === 'new' || deleteDone) && (
                  <>
                    {status === 'new' && (
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Template group</label>
                        <div className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                          {[...groups].sort((a, b) => b.ID - a.ID).map(g => (
                            <button
                              key={g.ID}
                              type="button"
                              onClick={() => applyTemplate(g)}
                              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                                form.sourceId === g.SourceID && form.destinationId === g.DestinationID
                                  ? 'bg-indigo-50 dark:bg-indigo-950/30'
                                  : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <Layers className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{g.Description}</p>
                                <p className="text-[10px] text-slate-400 font-mono">ID {g.ID} · SRC {g.SourceID} · DST {g.DestinationID}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        Area
                        <span className="ml-1 text-slate-300 normal-case font-normal">used in Description &amp; Job name</span>
                      </label>
                      <input
                        type="text"
                        value={form.area}
                        onChange={e => setForm(f => ({ ...f, area: e.target.value }))}
                        placeholder="E.g. Shaft"
                        className={inputClass}
                      />
                      <p className="text-[10px] font-mono text-slate-400">{groupDescription}</p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        Source
                        <span className="ml-1 text-slate-300 normal-case font-normal">
                          {status === 'shared' ? 'taken from the shared group — change if needed' : 'required'}
                        </span>
                      </label>
                      <div className="max-h-28 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                        {sources.length === 0 ? (
                          <p className="text-[10px] text-amber-600 font-bold p-2.5">No sources found.</p>
                        ) : sources.map(src => (
                          <button
                            key={src.ID}
                            type="button"
                            onClick={() => setForm(f => ({ ...f, sourceId: src.ID }))}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-all cursor-pointer ${
                              form.sourceId === src.ID ? 'bg-indigo-50 dark:bg-indigo-950/30' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {src.Database}
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">{src.Schema}.{src.Table}</span>
                              </p>
                              <p className="text-[10px] text-slate-400 font-mono">{src.Server} · ID {src.ID}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        Destination
                        <span className="ml-1 text-slate-300 normal-case font-normal">
                          {status === 'shared' ? 'taken from the shared group — change if needed' : 'required'}
                        </span>
                      </label>
                      <div className="max-h-28 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                        {destinations.length === 0 ? (
                          <p className="text-[10px] text-amber-600 font-bold p-2.5">No destinations found.</p>
                        ) : destinations.map(dst => (
                          <button
                            key={dst.ID}
                            type="button"
                            onClick={() => setForm(f => ({ ...f, destinationId: dst.ID }))}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-all cursor-pointer ${
                              form.destinationId === dst.ID ? 'bg-indigo-50 dark:bg-indigo-950/30' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {dst.Database}
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">{dst.Schema}.{dst.Table}</span>
                              </p>
                              <p className="text-[10px] text-slate-400 font-mono">{dst.Server} · ID {dst.ID}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">DataFunctions</label>
                        <input
                          type="text"
                          value={form.dataFunctions}
                          onChange={e => setForm(f => ({ ...f, dataFunctions: e.target.value.replace(/[^\d,]/g, '') }))}
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">NumRecsPull</label>
                        <input
                          type="text"
                          value={form.numRecsPull}
                          onChange={e => setForm(f => ({ ...f, numRecsPull: e.target.value.replace(/\D/g, '') }))}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">FreqSec</label>
                      <input
                        type="text"
                        value={form.freqSec}
                        onChange={e => setForm(f => ({ ...f, freqSec: e.target.value.replace(/\D/g, '') }))}
                        className={inputClass}
                      />
                    </div>
                  </>
                )}
              </motion.div>
            )}

            {phase === 'wizard' && status !== 'complete' && step === jobStep && (
              <motion.div key="step-job" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.15 }} className="space-y-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step {step} of {totalSteps} — SQL Agent job
                </p>

                {status === 'dedicated_needs_job' && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Area</label>
                    <input
                      type="text"
                      value={form.area}
                      onChange={e => setForm(f => ({ ...f, area: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                )}

                <p className="text-[10px] font-mono text-slate-400">{jobName}</p>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Interval (seconds)</label>
                    <input
                      type="text"
                      value={form.scheduleInterval}
                      onChange={e => setForm(f => ({ ...f, scheduleInterval: e.target.value.replace(/\D/g, '') }))}
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Start time</label>
                    <input
                      type="time"
                      value={form.scheduleStartTime}
                      onChange={e => setForm(f => ({ ...f, scheduleStartTime: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Job status on creation</label>
                  <div className="flex gap-2">
                    {([true, false] as const).map(val => (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, jobEnabled: val }))}
                        className={`flex-1 px-4 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          form.jobEnabled === val
                            ? val
                              ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400'
                              : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400'
                            : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        {val ? '1 — Enabled' : '0 — Disabled'}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {phase === 'wizard' && status !== 'complete' && step === reviewStep && (
              <motion.div key="step-review" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.15 }} className="space-y-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Step {step} of {totalSteps} — Review and confirm
                </p>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="bg-[#0B192C] px-3 py-2 flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-rose-400" />
                    <div className="w-2 h-2 rounded-full bg-amber-400" />
                    <div className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="ml-2 text-[10px] font-mono text-slate-400 flex-1">SQL preview</span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg transition-all cursor-pointer text-slate-400 hover:text-white hover:bg-white/10 active:scale-90"
                    >
                      {copied
                        ? <><ClipboardCheck className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Copied</span></>
                        : <><Copy className="w-3 h-3" /><span>Copy</span></>}
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono text-emerald-400 bg-slate-950 px-4 py-3 overflow-x-auto max-h-64 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                    {sqlPreview}
                  </pre>
                </div>
              </motion.div>
            )}

            {phase === 'executing' && (
              <motion.div key="executing" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="flex flex-col items-center gap-6 py-6">
                <motion.div
                  animate={{ scale: [1, 1.07, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-16 h-16 rounded-3xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-center shadow-lg"
                >
                  <Wand2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                </motion.div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">Running setup…</p>
                <div className="w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-2">
                    <Loader2 className="w-3 h-3 text-emerald-400 animate-spin" />
                    <span className="text-[9px] font-mono text-slate-500 flex-1">NexTrace · Record Pull · msdb</span>
                  </div>
                  <div className="bg-slate-950 px-4 py-3 space-y-1.5 min-h-18">
                    {(['group', 'station', 'job'] as ExecStep[])
                      .filter(s => s !== 'station' || status !== 'dedicated_needs_job')
                      .map(s => (
                        <p key={s} className="text-[10px] font-mono leading-relaxed">
                          {execProgress.includes(s)
                            ? <span className="text-emerald-400"><span className="text-emerald-600">✓</span> {s} → OK</span>
                            : <span className="text-sky-400"><span className="text-slate-600">▸</span> {s}…</span>}
                        </p>
                      ))}
                  </div>
                </div>
              </motion.div>
            )}

            {phase === 'success' && (
              <motion.div key="success" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="flex flex-col items-center gap-5 py-6">
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center"
                >
                  <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                </motion.div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">Setup complete</p>
                  <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{groupDescription}</p>
                  <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{jobName}</p>
                </div>
              </motion.div>
            )}

            {phase === 'error' && (
              <motion.div key="error" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="flex flex-col items-center gap-5 py-4">
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-950/30 flex items-center justify-center"
                >
                  <XCircle className="w-8 h-8 text-rose-500" />
                </motion.div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">Error at step: {errorStep}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    Already completed: {execProgress.join(', ') || 'none'}
                  </p>
                </div>
                <p className="w-full bg-rose-950/10 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl px-4 py-3 text-[10px] font-mono text-rose-600 dark:text-rose-400 leading-relaxed">
                  {errorMsg}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 shrink-0">
          {phase === 'wizard' && status === 'complete' && (
            <button type="button" onClick={onClose} className="ml-auto bg-indigo-600 hover:bg-indigo-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer">
              Close
            </button>
          )}

          {phase === 'wizard' && status !== 'complete' && (
            <>
              <button
                type="button"
                onClick={() => (step > 1 ? setStep(s => s - 1) : requestClose())}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                {step === (status === 'dedicated_needs_job' ? 1 : 1) ? 'Cancel' : 'Back'}
              </button>

              {step < totalSteps ? (
                <button
                  type="button"
                  disabled={step === groupStep ? !canProceedGroupStep : !canProceedJobStep}
                  onClick={() => setStep(s => s + 1)}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={runExecution}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Confirm and Execute
                </button>
              )}
            </>
          )}

          {phase === 'executing' && (
            <p className="text-[10px] text-slate-400 font-semibold mx-auto">Processing, please wait…</p>
          )}

          {phase === 'success' && (
            <button
              type="button"
              onClick={() => { onSuccess(); onClose(); }}
              className="ml-auto bg-indigo-600 hover:bg-indigo-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
            >
              Close
            </button>
          )}

          {phase === 'error' && (
            <>
              <button
                type="button"
                onClick={runExecution}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Retry
              </button>
              <button
                type="button"
                onClick={onClose}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
              >
                Close
              </button>
            </>
          )}
        </div>
      </motion.div>

      {showDeleteConfirm && existingStation && (
        <DangerConfirmModal
          isOpen={showDeleteConfirm}
          onClose={() => setShowDeleteConfirm(false)}
          title="Remove station from shared group"
          itemLabel={stationId}
          consequence="This stops this station's records from flowing through the shared group's job. It will be re-registered under its own dedicated group next."
          confirmWord="DELETE"
          onConfirm={async () => {
            await ApiService.deleteRecordPullStation(existingStation.ID);
            setDeleteDone(true);
            setShowDeleteConfirm(false);
          }}
        />
      )}

      {showAbandonWarning && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && setShowAbandonWarning(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-amber-200 dark:border-amber-900/40 w-full max-w-sm overflow-hidden"
          >
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-5 h-5" />
                <p className="text-sm font-bold">Setup not finished</p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {stationId} was already removed from its shared group, but the new dedicated group/station/job was never created. Nothing will pull its records until this setup finishes.
              </p>
            </div>
            <div className="px-5 pb-5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowAbandonWarning(false)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-4 py-2 text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-full px-4 py-2 text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                Close anyway
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </motion.div>
  );
}

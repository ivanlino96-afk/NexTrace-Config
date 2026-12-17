import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, BriefcaseBusiness, ChevronRight, ChevronLeft, Copy, ClipboardCheck,
  Loader2, CheckCircle2, XCircle, RotateCcw, Power, ChevronDown, Search, Layers,
} from 'lucide-react';
import { RecordPullGroup } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';
import { captureInitialRecordPullCounts } from '../viewmodels/useRecordPullPendingByStation';
import { ToastType } from './Toast';

type Phase = 'input' | 'preview' | 'executing' | 'success' | 'error';
type ScheduleType = 'once' | 'seconds' | 'minutes' | 'hours';

interface Props {
  pullGroups: RecordPullGroup[];
  onClose: () => void;
  onToast: (msg: string, type: ToastType) => void;
}

interface Form {
  jobName: string;
  groupId: number | '';
  scheduleType: ScheduleType;
  interval: string;
  startTime: string;
  enabled: boolean;
}

const FREQ_SUBDAY_MAP: Record<ScheduleType, number> = {
  once: 1,
  seconds: 2,
  minutes: 4,
  hours: 8,
};

const SCHEDULE_OPTIONS: [ScheduleType, string][] = [
  ['once',    'Once a day'],
  ['seconds', 'Every N seconds'],
  ['minutes', 'Every N minutes'],
  ['hours',   'Every N hours'],
];

interface GroupDropdownProps {
  groups: RecordPullGroup[];
  value: number | '';
  onChange: (id: number | '') => void;
  disabled?: boolean;
}

function GroupDropdown({ groups, value, onChange, disabled }: GroupDropdownProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef   = React.useRef<HTMLDivElement>(null);
  const [panelStyle, setPanelStyle] = React.useState<React.CSSProperties>({});

  React.useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        !triggerRef.current?.contains(e.target as Node) &&
        !panelRef.current?.contains(e.target as Node)
      ) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function handleOpen() {
    if (!triggerRef.current || disabled) return;
    const r = triggerRef.current.getBoundingClientRect();
    setPanelStyle({ position: 'fixed', top: r.bottom + 6, left: r.left, width: r.width, zIndex: 9999 });
    setOpen(true);
    setSearch('');
  }

  const selected = value !== '' ? groups.find(g => g.ID === value) : null;
  const filtered = groups.filter(g =>
    g.Description.toLowerCase().includes(search.toLowerCase()) ||
    String(g.ID).includes(search)
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={open ? () => setOpen(false) : handleOpen}
        disabled={disabled}
        className={`w-full flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? 'border-sky-500 ring-2 ring-sky-500/20 bg-white dark:bg-slate-800'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-sky-400'
        }`}
      >
        {selected ? (
          <div className="flex items-center gap-2.5 min-w-0 truncate">
            <span className="shrink-0 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40">
              ID {selected.ID}
            </span>
            <span className="truncate text-slate-900 dark:text-slate-100">{selected.Description}</span>
          </div>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">Select group…</span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 ml-2 transition-transform duration-200 ${
          open ? 'rotate-180 text-sky-500' : 'text-slate-400'
        }`} />
      </button>

      {open && (
        <div ref={panelRef} style={panelStyle} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
          {groups.length > 4 && (
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <Search className="w-3 h-3 text-slate-400 shrink-0" />
              <input
                autoFocus
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by name or ID…"
                className="flex-1 bg-transparent text-xs text-slate-700 dark:text-slate-200 outline-none placeholder-slate-400"
                onClick={e => e.stopPropagation()}
              />
            </div>
          )}
          <div className="overflow-y-auto max-h-52 p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <p className="text-[10px] text-slate-400 text-center py-4">No results</p>
            ) : filtered.map(g => (
              <button
                key={g.ID}
                type="button"
                onClick={() => { onChange(g.ID); setOpen(false); }}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  value === g.ID
                    ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-center shrink-0">
                  <Layers className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`text-xs font-bold truncate ${value === g.ID ? 'text-sky-700 dark:text-sky-300' : 'text-slate-800 dark:text-slate-200'}`}>
                    {g.Description}
                  </p>
                  <p className="text-[9px] font-mono text-slate-400 mt-0.5">
                    ID {g.ID}
                    {g.FreqSec ? ` · ${g.FreqSec}s` : ''}
                  </p>
                </div>
                {value === g.ID && (
                  <div className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function toStartTimeInt(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 10000 + (m || 0) * 100;
}

function buildSqlPreview(form: Form): string {
  const groupId            = form.groupId || 0;
  const freqSubdayType     = FREQ_SUBDAY_MAP[form.scheduleType];
  const freqSubdayInterval = form.scheduleType === 'once' ? 0 : parseInt(form.interval) || 30;
  const startTimeInt       = toStartTimeInt(form.startTime);
  const jn                 = (form.jobName || '<job_name>').replace(/'/g, "''");
  const enabledVal         = form.enabled ? 1 : 0;
  const schedLabel         = form.scheduleType === 'once'
    ? `una vez al día a las ${form.startTime || '00:00'}`
    : `cada ${form.interval || '30'} ${form.scheduleType} desde ${form.startTime || '00:00'}`;

  return `USE msdb;
GO
DECLARE @jobId BINARY(16)

-- Crear categoría si no existe
IF NOT EXISTS (
  SELECT name FROM msdb.dbo.syscategories
  WHERE name = N'Data Collector' AND category_class = 1
)
  EXEC msdb.dbo.sp_add_category
    @class = N'JOB', @type = N'LOCAL', @name = N'Data Collector'

-- Crear job (enabled = ${enabledVal})
EXEC msdb.dbo.sp_add_job
  @job_name    = N'${jn}',
  @enabled     = ${enabledVal},
  @category_name = N'Data Collector',
  @job_id      = @jobId OUTPUT

-- Step: ejecuta SP con grupo ID = ${groupId}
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

-- Schedule: ${schedLabel}
EXEC msdb.dbo.sp_add_jobschedule
  @job_id               = @jobId,
  @name                 = N'${jn} - Schedule',
  @enabled              = 1,
  @freq_type            = 4,
  @freq_interval        = 1,
  @freq_subday_type     = ${freqSubdayType},
  @freq_subday_interval = ${freqSubdayInterval},
  @active_start_time    = ${startTimeInt}

EXEC msdb.dbo.sp_add_jobserver
  @job_id = @jobId, @server_name = N'(local)'
GO`;
}

export default function CreateAgentJobModal({ pullGroups, onClose, onToast }: Props) {
  const [phase, setPhase]         = React.useState<Phase>('input');
  const [form, setForm]           = React.useState<Form>({
    jobName:      '',
    groupId:      '',
    scheduleType: 'seconds',
    interval:     '30',
    startTime:    '00:00',
    enabled:      true,
  });
  const [errorMsg, setErrorMsg]           = React.useState('');
  const [copied, setCopied]               = React.useState(false);
  const [createdJobName, setCreatedJobName] = React.useState('');

  const sqlPreview = React.useMemo(() => buildSqlPreview(form), [form]);
  const canProceed = form.jobName.trim() !== '' && form.groupId !== '';

  function handleCopy() {
    navigator.clipboard.writeText(sqlPreview).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleCreate() {
    const groupId = form.groupId;
    if (groupId === '') return;
    setPhase('executing');
    try {
      const result = await ApiService.createAgentJob({
        job_name:             form.jobName.trim(),
        group_id:             groupId,
        freq_subday_type:     FREQ_SUBDAY_MAP[form.scheduleType],
        freq_subday_interval: form.scheduleType === 'once' ? 0 : parseInt(form.interval) || 30,
        start_time_int:       toStartTimeInt(form.startTime),
        enabled:              form.enabled,
      });
      if (result.success) void captureInitialRecordPullCounts(groupId);
      setCreatedJobName(result.job_name);
      setPhase('success');
      onToast(`Job "${result.job_name}" created successfully`, 'success');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unknown error');
      setPhase('error');
    }
  }

  const inputClass =
    'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all';

  const isExecuting = phase === 'executing';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && !isExecuting && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-xl overflow-hidden flex flex-col"
        style={{ maxHeight: '90vh' }}
        onClick={e => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-black flex items-center justify-center shrink-0">
              <BriefcaseBusiness className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                SQL Server Agent · Record Pull Groups
              </p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">
                Create SQL Agent Job
              </h2>
            </div>
          </div>
          <button
            onClick={!isExecuting ? onClose : undefined}
            disabled={isExecuting}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="overflow-y-auto flex-1">
          <AnimatePresence mode="wait">

            {/* Input */}
            {phase === 'input' && (
              <motion.div
                key="input"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="px-6 py-5 space-y-5"
              >
                {/* Job Name */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    Job Name
                    <span className="ml-1.5 font-normal normal-case text-slate-400">required</span>
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={form.jobName}
                    onChange={e => setForm(f => ({ ...f, jobName: e.target.value }))}
                    placeholder="E.g. RecPullGroup9-CD6"
                    className={inputClass}
                  />
                </div>

                {/* Group */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    Record Pull Group
                    <span className="ml-1.5 font-normal normal-case text-slate-400">ID used in the step</span>
                  </label>
                  <GroupDropdown
                    groups={pullGroups}
                    value={form.groupId}
                    onChange={id => setForm(f => ({ ...f, groupId: id }))}
                  />
                </div>

                {/* Schedule */}
                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    Execution frequency
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {SCHEDULE_OPTIONS.map(([type, label]) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, scheduleType: type }))}
                        className={`rounded-xl px-3 py-2.5 text-xs font-bold transition-all border cursor-pointer ${
                          form.scheduleType === type
                            ? 'bg-sky-600 border-sky-600 text-white shadow-md'
                            : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className={`grid gap-3 ${form.scheduleType !== 'once' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {form.scheduleType !== 'once' && (
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                          Interval ({form.scheduleType})
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={form.interval}
                          onChange={e => setForm(f => ({ ...f, interval: e.target.value }))}
                          className={inputClass}
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                        Start time
                      </label>
                      <input
                        type="time"
                        value={form.startTime}
                        onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Enabled toggle */}
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    Status on creation
                    <span className="ml-1.5 font-normal normal-case text-slate-400">
                      sp_add_job @enabled
                    </span>
                  </label>
                  <div className="flex gap-2">
                    {([true, false] as const).map(val => (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, enabled: val }))}
                        disabled={isExecuting}
                        className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          form.enabled === val
                            ? val
                              ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-400'
                              : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-600 dark:text-rose-400'
                            : 'bg-white dark:bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className={`w-3 h-3 rounded-full border-2 flex items-center justify-center transition-all ${
                          form.enabled === val
                            ? val ? 'border-emerald-500 bg-emerald-500' : 'border-rose-500 bg-rose-500'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}>
                          {form.enabled === val && <div className="w-1 h-1 rounded-full bg-white" />}
                        </div>
                        {val ? '1 — Enabled' : '0 — Disabled'}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    {form.enabled
                      ? 'The job will run according to the configured schedule.'
                      : 'The job will be created paused. Enable it manually from SSMS when needed.'}
                  </p>
                </div>
              </motion.div>
            )}

            {/* Preview */}
            {phase === 'preview' && (
              <motion.div
                key="preview"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="px-6 py-5 space-y-4"
              >
                <div className="flex items-center gap-3">
                  <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                    form.enabled
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400'
                  }`}>
                    <Power className="w-2.5 h-2.5 inline mr-1" />
                    @enabled = {form.enabled ? 1 : 0}
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    Group ID <span className="font-mono text-slate-600 dark:text-slate-300">{form.groupId}</span>
                    {' · '}
                    {form.scheduleType === 'once'
                      ? `Once a day ${form.startTime}`
                      : `Every ${form.interval} ${form.scheduleType}`}
                  </span>
                </div>

                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                    <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span className="ml-1.5 text-[9px] font-mono text-slate-500 flex-1">
                      msdb · sp_add_job · sp_add_jobstep · sp_add_jobschedule
                    </span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex items-center gap-1 bg-slate-700 hover:bg-slate-600 text-white rounded-lg px-2 py-1 text-[9px] font-bold transition-all"
                    >
                      {copied
                        ? <ClipboardCheck className="w-2.5 h-2.5" />
                        : <Copy className="w-2.5 h-2.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono text-emerald-400 bg-slate-950 px-4 py-4 overflow-x-auto max-h-80 leading-relaxed whitespace-pre">
                    {sqlPreview}
                  </pre>
                </div>
              </motion.div>
            )}

            {/* Executing */}
            {phase === 'executing' && (
              <motion.div
                key="executing"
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
                  <BriefcaseBusiness className="w-8 h-8 text-white" />
                </motion.div>

                <div className="text-center space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Creating SQL Server Agent Job…
                  </p>
                  <p className="text-[10px] text-slate-400 font-semibold">
                    Running SPs in <span className="font-mono text-slate-600 dark:text-slate-300">msdb</span>
                  </p>
                </div>

                <div className="w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-2">
                    <Loader2 className="w-3 h-3 text-emerald-400 animate-spin" />
                    <span className="text-[9px] font-mono text-slate-500 flex-1">msdb · SQL Server Agent</span>
                  </div>
                  <div className="bg-slate-950 px-4 py-3 space-y-1.5">
                    <p className="text-[10px] font-mono text-slate-500 leading-relaxed">
                      <span className="text-slate-600">▸</span>{' '}
                      <span className="text-sky-400">sp_add_job</span>
                      {' '}@job_name=<span className="text-amber-400">'{form.jobName}'</span>
                      {', '}@enabled=<span className="text-amber-400">{form.enabled ? 1 : 0}</span>
                    </p>
                    <p className="text-[10px] font-mono text-slate-600 leading-relaxed">
                      <span className="text-slate-700">▸</span>{' '}
                      <span className="text-sky-400">sp_add_jobstep</span>
                      {' '}@command=<span className="text-slate-500">EXECUTE NexTrace.dbo.sp_Pre_Proc…</span>
                    </p>
                    <p className="text-[10px] font-mono text-slate-600 leading-relaxed">
                      <span className="text-slate-700">▸</span>{' '}
                      <span className="text-sky-400">sp_add_jobschedule</span>
                      {' · '}
                      <span className="text-slate-500">
                        {form.scheduleType === 'once'
                          ? `once daily @ ${form.startTime}`
                          : `every ${form.interval} ${form.scheduleType}`}
                      </span>
                    </p>
                    <p className="text-[10px] font-mono text-slate-600 leading-relaxed">
                      <span className="text-slate-700">▸</span>{' '}
                      <span className="text-sky-400">sp_add_jobserver</span>
                      {' '}@server_name=<span className="text-amber-400">'(local)'</span>
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Success */}
            {phase === 'success' && (
              <motion.div
                key="success"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.15 }}
                className="px-6 py-10 flex flex-col items-center gap-5"
              >
                <motion.div
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                  className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center"
                >
                  <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                </motion.div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">Job created successfully</p>
                  <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">{createdJobName}</p>
                </div>
                <div className="w-full rounded-xl overflow-hidden border border-emerald-100 dark:border-emerald-900/30 bg-emerald-50 dark:bg-emerald-950/20">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span className="text-[9px] font-mono text-slate-500">msdb · sysjobs</span>
                  </div>
                  <div className="px-4 py-3 space-y-1">
                    <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                      Job registered in SQL Server Agent
                    </p>
                    <p className="text-[10px] font-mono text-slate-500">
                      @enabled = {form.enabled ? '1 → will run on schedule' : '0 → created disabled'}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Error */}
            {phase === 'error' && (
              <motion.div
                key="error"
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
                  <p className="text-sm font-black text-slate-900 dark:text-slate-100">Error creating job</p>
                  <p className="text-[10px] text-slate-400 font-semibold">Job: <span className="font-mono text-slate-600 dark:text-slate-300">{form.jobName}</span></p>
                </div>

                <div className="w-full rounded-xl overflow-hidden border border-rose-100 dark:border-rose-900/30 bg-rose-50 dark:bg-rose-950/20">
                  <div className="bg-[#0B192C] px-3 py-1.5 flex items-center gap-1.5">
                    <XCircle className="w-3 h-3 text-rose-400" />
                    <span className="text-[9px] font-mono text-slate-500">error · msdb · sp_add_job</span>
                  </div>
                  <p className="px-4 py-3 text-[10px] font-mono text-rose-600 dark:text-rose-400 leading-relaxed wrap-break-word">
                    {errorMsg}
                  </p>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

        {/* ── Footer ── */}
        <div className="px-6 pb-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          {phase === 'input' && (
            <>
              <button type="button" onClick={onClose}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
              >
                Cancel
              </button>
              <button type="button" onClick={() => setPhase('preview')} disabled={!canProceed}
                className="bg-black hover:bg-neutral-900 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none"
              >
                View SQL
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
          {phase === 'preview' && (
            <>
              <button type="button" onClick={() => setPhase('input')}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Back
              </button>
              <button type="button" onClick={handleCreate}
                className="bg-black hover:bg-neutral-900 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                Create Job
              </button>
            </>
          )}
          {phase === 'executing' && (
            <p className="text-[10px] text-slate-400 font-semibold mx-auto">
              Processing, please wait…
            </p>
          )}
          {phase === 'success' && (
            <button type="button" onClick={onClose}
              className="ml-auto bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
            >
              Close
            </button>
          )}
          {phase === 'error' && (
            <>
              <button type="button" onClick={() => setPhase('preview')}
                className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Try again
              </button>
              <button type="button" onClick={onClose}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
              >
                Close
              </button>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

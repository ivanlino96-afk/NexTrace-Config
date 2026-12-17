import { useEffect, useMemo, useRef, useState } from 'react';
import { configureIndividualRecordPullUseCase, updateIndividualRecordPullJobUseCase } from '../../di';
import type { IndividualRecordPullJob, IndividualRecordPullJobSetup, RecordPullSource } from '../../domain/entities';
import type { RecordPullSetup } from '../../domain/repositories';
import { individualRecordPullGroupName, individualRecordPullJobName, MAX_RECORDS_PER_PULL, recordPullAreaFromCell, recordPullAssignmentsByStation, recordPullStationKey, type RecordPullStationAssignment } from '../../domain/recordPull';
import { useAuth } from '../context/AuthContext';
import { captureInitialRecordPullCounts } from './useRecordPullPendingByStation';

interface Form {
  area: string;
  sourceId: number;
  dataFunctions: string;
  recordsPerPull: string;
  interval: string;
  startTime: string;
  cursor: string;
  migrateId: number;
  existingGroupId?: number;
}

export type RecordPullStep = 'source' | 'job' | 'schedule' | 'review';

const STEPS: readonly RecordPullStep[] = ['source', 'job', 'schedule', 'review'];

const EMPTY_FORM: Form = {
  area: '', sourceId: 0, dataFunctions: '10,12', recordsPerPull: '1000',
  interval: '30', startTime: '00:00', cursor: '', migrateId: 0,
};

export function recordPullSourceName(source: RecordPullSource | undefined, sourceId: number) {
  return source ? `${source.Database}.${source.Schema}.${source.Table}` : `Source #${sourceId}`;
}

function formFromAssignment(assignment: RecordPullStationAssignment, resume = false): Form {
  const { group, individualArea } = assignment;
  return {
    ...EMPTY_FORM,
    area: individualArea ?? group.Description.replace(/^(?:Nxt_|Nextrace_CD6_|Nextrace_)/i, '').replace(/_Part\d+$/i, ''),
    sourceId: group.SourceID,
    dataFunctions: group.DataFunctions || EMPTY_FORM.dataFunctions,
    recordsPerPull: String(group.NumRecsPull ?? EMPTY_FORM.recordsPerPull),
    cursor: group.LastRecID == null ? '' : String(group.LastRecID),
    existingGroupId: resume ? group.ID : undefined,
  };
}

function integerInRange(value: string, low: number, high: number) {
  return /^\d+$/.test(value) && Number(value) >= low && Number(value) <= high;
}

function sqlLiteral(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

export function previewIndividualRecordPull(setup: IndividualRecordPullJobSetup, groupName: string) {
  const groupId = setup.existing_group_id ?? '@groupId';
  const [hour, minute] = setup.start_time.split(':').map(Number);
  const createGroup = setup.existing_group_id === undefined ? [
    'DECLARE @groupId int;',
    'DECLARE @Inserted TABLE (ID int);',
    'INSERT INTO NexTrace.dbo.RecordPullGroups (Description, SourceID, DestinationID, DataFunctions, NumRecsPull, FreqSec, Enabled, useModel, LastRecID)',
    'OUTPUT INSERTED.ID INTO @Inserted',
    `VALUES (${sqlLiteral(groupName)}, ${setup.source_id}, ${setup.destination_id}, ${sqlLiteral(setup.data_functions)}, ${setup.records_per_pull}, ${setup.interval_seconds}, 0, 0, ${setup.initial_cursor ?? 'NULL'});`,
    'SELECT @groupId = ID FROM @Inserted;',
    'INSERT INTO NexTrace.dbo.RecordPullStations (RecordPullGroupsID, StationID, Enabled)',
    `VALUES (@groupId, ${sqlLiteral(setup.station_id)}, 1);`,
    '-- If the group trigger created a numeric job, leave it disabled for trigger compatibility.',
    'DECLARE @legacyJobId uniqueidentifier, @legacyStepId int;',
    "SELECT @legacyJobId = job_id FROM msdb.dbo.sysjobs WHERE name = CONCAT('RecPullGroup_', @groupId);",
    'IF @legacyJobId IS NOT NULL',
    'BEGIN',
    "  DECLARE @expectedCommand nvarchar(max) = CONCAT('EXECUTE NexTrace.dbo.sp_Pre_Proc_Pull_Recs_By_RecID ', @groupId);",
    "  DECLARE @expectedNamedCommand nvarchar(max) = CONCAT('EXECUTE NexTrace.dbo.sp_Pre_Proc_Pull_Recs_By_RecID @Input_RecordPullGroupsID = ', @groupId);",
    '  SELECT @legacyStepId = step_id FROM msdb.dbo.sysjobsteps WHERE job_id = @legacyJobId',
    "    AND subsystem = 'TSQL' AND RTRIM(REPLACE(command, ';', '')) IN (@expectedCommand, @expectedNamedCommand);",
    '  IF @legacyStepId IS NULL OR (SELECT COUNT(*) FROM msdb.dbo.sysjobsteps WHERE job_id = @legacyJobId) <> 1',
    "    THROW 51000, 'The generated Record Pull job has unexpected steps.', 1;",
    '  EXEC msdb.dbo.sp_update_job @job_id = @legacyJobId, @enabled = 0;',
    "  EXEC msdb.dbo.sp_update_jobstep @job_id = @legacyJobId, @step_id = @legacyStepId, @command = N'PRINT ''This compatibility job transfers no records.'';';",
    'END;',
  ] : [];
  return [
    'BEGIN TRANSACTION;',
    ...createGroup,
    'DECLARE @jobId uniqueidentifier;',
    `DECLARE @jobName sysname = ${sqlLiteral(individualRecordPullJobName(setup.area, setup.station_id))};`,
    "DECLARE @stepName sysname = CONCAT(@jobName, ' - Step 1'), @scheduleName sysname = CONCAT(@jobName, ' - Schedule');",
    `EXEC msdb.dbo.sp_add_job @job_name = @jobName, @enabled = 0, @category_name = N'Data Collector', @job_id = @jobId OUTPUT;`,
    `DECLARE @command nvarchar(max) = CONCAT('EXECUTE NexTrace.dbo.sp_Pre_Proc_Pull_Recs_By_RecID @Input_RecordPullGroupsID = ', ${groupId}, ';');`,
    `EXEC msdb.dbo.sp_add_jobstep @job_id = @jobId, @step_name = @stepName, @on_success_action = 1, @on_fail_action = 2, @subsystem = N'TSQL', @command = @command, @database_name = N'NexTrace';`,
    `EXEC msdb.dbo.sp_add_jobschedule @job_id = @jobId, @name = @scheduleName, @enabled = 1, @freq_type = 4, @freq_interval = 1, @freq_subday_type = 2, @freq_subday_interval = ${setup.interval_seconds}, @active_start_time = ${hour * 10000 + minute * 100};`,
    `EXEC msdb.dbo.sp_add_jobserver @job_id = @jobId, @server_name = N'(local)';`,
    ...(setup.migrate_assignment_id === undefined ? [] : [
      `DELETE FROM NexTrace.dbo.RecordPullStations WHERE ID = ${setup.migrate_assignment_id} AND StationID = ${sqlLiteral(setup.station_id)};`,
    ]),
    'COMMIT TRANSACTION;',
  ].join('\n');
}

export function useIndividualRecordPullSetup(dbName: string, stationId: string, cellName: string | null) {
  const { isAdmin } = useAuth();
  const [snapshot, setSnapshot] = useState<RecordPullSetup | null>(null);
  const [overview, setOverview] = useState(true);
  const [step, setStep] = useState<RecordPullStep>('source');
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [updatingGroupId, setUpdatingGroupId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const submitting = useRef(false);
  const updating = useRef(false);
  const pendingCountGroup = useRef<number | null>(null);
  const loaded = snapshot !== null;

  useEffect(() => {
    const controller = new AbortController();
    configureIndividualRecordPullUseCase.load(controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setSnapshot(result);
        setStatusUnavailable(false);
        if (pendingCountGroup.current !== null) {
          const groupId = pendingCountGroup.current;
          pendingCountGroup.current = null;
          void captureInitialRecordPullCounts(groupId);
        }
      }
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load Record Pull.');
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!overview || !loaded || updatingGroupId !== null) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refreshStatus() {
      try {
        const jobStatus = await configureIndividualRecordPullUseCase.getJobStatus(controller.signal);
        if (!controller.signal.aborted) {
          setSnapshot(current => current && { ...current, jobStatus });
          setStatusUnavailable(false);
        }
      } catch {
        if (!controller.signal.aborted) setStatusUnavailable(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refreshStatus, 4000);
      }
    }
    timer = setTimeout(refreshStatus, 4000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [overview, loaded, revision, updatingGroupId]);

  const assignments = useMemo(() => snapshot
    ? recordPullAssignmentsByStation(snapshot, dbName).get(recordPullStationKey(stationId)) ?? []
    : [], [snapshot, dbName, stationId]);
  const shared = assignments.filter(item => !item.individualArea);
  const sourceOptions = snapshot?.sources.filter(source => !assignments.some(item =>
    item.individualArea && item.group.SourceID === source.ID && item.group.ID !== form.existingGroupId)) ?? [];
  const defaultDestination = snapshot?.destinations.find(item => item.Database.trim().toLowerCase() === dbName.trim().toLowerCase());
  const sameSource = shared.find(item => item.group.SourceID === form.sourceId);
  const existing = assignments.find(item => item.group.ID === form.existingGroupId);
  const migration = shared.find(item => item.station.ID === form.migrateId);
  const groupName = existing?.group.Description ?? individualRecordPullGroupName(form.area, stationId);
  const destination = existing?.group.DestinationID ?? sameSource?.group.DestinationID ?? defaultDestination?.ID;
  const source = sourceOptions.find(item => item.ID === form.sourceId);
  const generatedJobName = individualRecordPullJobName(form.area, stationId);
  const nameInUse = assignments.some(item => item.job?.job_name.toLowerCase() === generatedJobName.toLowerCase());
  const sourceValid = !!source && destination !== undefined && (form.migrateId === 0 || !!migration) &&
    /^\d+(?:\s*,\s*\d+)*$/.test(form.dataFunctions.trim()) && form.dataFunctions.trim().length <= 100 &&
    (form.cursor === '' || integerInRange(form.cursor, 0, MAX_RECORDS_PER_PULL));
  const jobValid = form.area.trim().length > 0 && form.area.trim().length <= 50 && !nameInUse &&
    generatedJobName.length <= 117 && /^[A-Za-z0-9_-]{1,50}$/.test(stationId);
  const scheduleValid = integerInRange(form.recordsPerPull, 1, MAX_RECORDS_PER_PULL) &&
    integerInRange(form.interval, 10, 86_399) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(form.startTime);
  const setup: IndividualRecordPullJobSetup | null = sourceValid && jobValid && scheduleValid ? {
    station_id: stationId,
    area: form.area.trim(),
    source_id: form.sourceId,
    destination_id: destination,
    data_functions: form.dataFunctions.trim(),
    records_per_pull: Number(form.recordsPerPull),
    interval_seconds: Number(form.interval),
    start_time: form.startTime,
    initial_cursor: form.cursor === '' ? undefined : Number(form.cursor),
    migrate_assignment_id: migration?.station.ID,
    existing_group_id: existing?.group.ID,
  } : null;
  const steps = existing ? STEPS.slice(1) : STEPS;
  const stepIndex = steps.indexOf(step);
  const canContinue = step === 'source' ? sourceValid : step === 'job' ? jobValid : scheduleValid;
  const recordsPerMinute = scheduleValid && integerInRange(form.recordsPerPull, 1, MAX_RECORDS_PER_PULL)
    ? 60 * Number(form.recordsPerPull) / Number(form.interval) : null;

  function suggestArea(sourceId: number) {
    const cellArea = recordPullAreaFromCell(cellName);
    const individualArea = assignments.find(item => item.individualArea)?.individualArea;
    const area = cellArea || individualArea || (shared[0] ? formFromAssignment(shared[0]).area : '');
    const currentName = individualRecordPullJobName(area, stationId);
    const selectedSource = snapshot?.sources.find(item => item.ID === sourceId);
    if (!area || !selectedSource || !assignments.some(item => item.job?.job_name.toLowerCase() === currentName.toLowerCase())) return area;
    const sourceLabel = `${selectedSource.Database} ${selectedSource.Table}`;
    const suffix = /final_?assy|final_?assembly/i.test(sourceLabel) ? 'Final Assembly'
      : /jackets/i.test(sourceLabel) ? 'Jackets' : selectedSource.Database.replaceAll('_', ' ').slice(0, 24);
    return `${area.slice(0, Math.max(1, 49 - suffix.length)).trimEnd()} ${suffix}`;
  }

  function startNew() {
    const template = shared.find(item => sourceOptions.some(source => source.ID === item.group.SourceID));
    const sourceId = template?.group.SourceID ?? sourceOptions[0]?.ID ?? 0;
    setForm({ ...(template ? formFromAssignment(template) : EMPTY_FORM), sourceId, area: suggestArea(sourceId) });
    setError(null);
    setStep('source');
    setOverview(false);
  }

  function resume(assignment: RecordPullStationAssignment) {
    setForm({ ...formFromAssignment(assignment, true), area: suggestArea(assignment.group.SourceID) });
    setError(null);
    setStep('job');
    setOverview(false);
  }

  function selectSource(sourceId: number) {
    const original = shared.find(item => item.group.SourceID === sourceId);
    const family = shared[0]?.group;
    const sibling = family && snapshot?.groups.find(group => group.SourceID === sourceId && group.DestinationID === family.DestinationID &&
      group.Description.replace(/_Part\d+$/i, '') === family.Description.replace(/_Part\d+$/i, ''));
    setForm(current => ({
      ...current, sourceId,
      area: current.area === suggestArea(current.sourceId) ? suggestArea(sourceId) : current.area,
      dataFunctions: original?.group.DataFunctions || sibling?.DataFunctions || EMPTY_FORM.dataFunctions,
      cursor: original?.group.LastRecID == null ? '' : String(original.group.LastRecID),
      migrateId: 0,
    }));
  }

  function refresh() {
    setError(null);
    setSnapshot(null);
    setRevision(value => value + 1);
  }

  async function toggleJob(job: IndividualRecordPullJob) {
    if (!isAdmin || statusUnavailable || updating.current) return null;
    updating.current = true;
    setUpdatingGroupId(job.groupId);
    setError(null);
    try {
      const result = await updateIndividualRecordPullJobUseCase.execute(dbName, stationId, job, { enabled: !job.enabled });
      setSnapshot(current => current && {
        ...current,
        jobStatus: { ...current.jobStatus, [job.groupId]: result.job },
      });
      if (result.error) {
        setError(result.error);
        return null;
      }
      return result.job;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change the Record Pull job status.');
      return null;
    } finally {
      updating.current = false;
      setUpdatingGroupId(null);
    }
  }

  async function save() {
    if (!setup || submitting.current) return null;
    submitting.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await configureIndividualRecordPullUseCase.create(setup);
      pendingCountGroup.current = result.group_id;
      setForm(EMPTY_FORM);
      setOverview(true);
      refresh();
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the individual job.');
      return null;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return {
    snapshot, overview, form, setForm, assignments, shared, source, sourceOptions, existing, migration, isAdmin,
    groupName, generatedJobName, nameInUse, recordsPerMinute, setup, saving, error, statusUnavailable,
    refreshing: revision > 0 && snapshot === null,
    step, steps, stepIndex, canContinue, startNew, resume, selectSource, refresh, save, updatingGroupId, toggleJob,
    next: () => { if (canContinue && steps[stepIndex + 1]) setStep(steps[stepIndex + 1]); },
    goBackTo: (target: RecordPullStep) => { if (steps.includes(target) && steps.indexOf(target) < stepIndex) setStep(target); },
    back: () => {
      if (stepIndex > 0) {
        setStep(steps[stepIndex - 1]);
      } else {
        setError(null);
        setOverview(true);
        setForm(EMPTY_FORM);
      }
    },
  };
}

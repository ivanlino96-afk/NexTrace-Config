import { useEffect, useRef, useState } from 'react';
import { configureIndividualRecordPullUseCase, getIndividualRecordPullSourceUseCase, updateIndividualRecordPullJobUseCase } from '../../di';
import type { IndividualRecordPullJob } from '../../domain/entities';
import { MAX_RECORDS_PER_PULL } from '../../domain/recordPull';
import { useAuth } from '../context/AuthContext';
import type { ToastType } from '../components/Toast';

interface EditorOptions {
  dbName: string;
  stationId: string;
  job: IndividualRecordPullJob;
  onUpdated: (job: IndividualRecordPullJob) => void;
  onClose: () => void;
  onToast: (message: string, type: ToastType) => void;
}

type SourceLookup =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; value: Awaited<ReturnType<typeof getIndividualRecordPullSourceUseCase.execute>> };

type SaveAction = 'settings' | 'enable' | 'disable';

export function useIndividualRecordPullJobEditor({ dbName, stationId, job, onUpdated, onClose, onToast }: EditorOptions) {
  const { isAdmin } = useAuth();
  const [savedJob, setSavedJob] = useState(job);
  const [records, setRecords] = useState(job.recordsPerPull);
  const [action, setAction] = useState<SaveAction | null>(null);
  const saving = action !== null;
  const [error, setError] = useState<string | null>(null);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const [source, setSource] = useState<SourceLookup>({ status: 'loading' });
  const [selectedSourceId, setSelectedSourceId] = useState<number | null>(null);
  const [resetLastRecId, setResetLastRecId] = useState(false);
  const savingRef = useRef(false);
  const rawRecords = records.trim();
  const recordsPerPull = Number(rawRecords);
  const recordsChanged = rawRecords !== savedJob.recordsPerPull.trim();
  const busy = !!(savedJob.running || savedJob.queued);
  const configuredSource = source.status === 'ready' ? source.value : null;
  const sourceId = selectedSourceId ?? configuredSource?.sourceId;
  const sourceChanged = selectedSourceId !== null && selectedSourceId !== configuredSource?.sourceId;
  const canEditCursor = Boolean(configuredSource?.sources.some(option => option.ID === sourceId));
  const sourceChange = configuredSource && canEditCursor && (sourceChanged || resetLastRecId) ? {
    expectedSourceId: configuredSource.sourceId,
    sourceId: sourceChanged ? selectedSourceId : undefined,
    resetLastRecId,
  } : undefined;
  const invalidRecords = recordsChanged && (!/^\d+$/.test(rawRecords) || recordsPerPull < 1 || recordsPerPull > MAX_RECORDS_PER_PULL);
  const canSave = isAdmin && !saving && !statusUnavailable && !invalidRecords &&
    (recordsChanged || Boolean(sourceChange)) && !(sourceChange && busy);

  useEffect(() => {
    const controller = new AbortController();
    setSource({ status: 'loading' });
    getIndividualRecordPullSourceUseCase.execute(job.groupId, dbName, stationId, controller.signal).then(value => {
      if (!controller.signal.aborted) setSource({ status: 'ready', value });
    }).catch(() => {
      if (!controller.signal.aborted) setSource({ status: 'error' });
    });
    return () => controller.abort();
  }, [job.groupId, dbName, stationId]);

  useEffect(() => {
    if (saving) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refreshStatus() {
      try {
        const statuses = await configureIndividualRecordPullUseCase.getJobStatus(controller.signal);
        if (controller.signal.aborted) return;
        const status = statuses[job.groupId];
        const matching = status?.job_name === job.job_name;
        setStatusUnavailable(!matching);
        if (matching) setSavedJob(current => ({ ...current, ...status }));
      } catch {
        if (!controller.signal.aborted) setStatusUnavailable(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refreshStatus, 4000);
      }
    }
    void refreshStatus();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [job.groupId, job.job_name, saving]);

  function selectSource(id: number) {
    setSelectedSourceId(id);
    if (!configuredSource?.sources.some(option => option.ID === id)) setResetLastRecId(false);
  }

  async function apply(next: SaveAction) {
    if (savingRef.current || !isAdmin || statusUnavailable || (next === 'settings' && !canSave)) return;

    savingRef.current = true;
    setAction(next);
    setError(null);
    try {
      const result = await updateIndividualRecordPullJobUseCase.execute(dbName, stationId, savedJob, next === 'settings'
        ? { recordsPerPull: recordsChanged ? recordsPerPull : undefined, source: sourceChange }
        : { enabled: next === 'enable' });
      setSavedJob(result.job);
      onUpdated(result.job);
      if (!recordsChanged || (next === 'settings' && result.job.recordsPerPull === String(recordsPerPull))) {
        setRecords(result.job.recordsPerPull);
      }
      if (result.error) {
        setError(result.error);
        return;
      }
      if (next === 'settings') {
        onToast(`Individual Record Pull settings saved for ${stationId}.`, 'success');
        onClose();
      } else {
        onToast(result.job.enabled ? 'SQL Agent job enabled.' : 'SQL Agent job disabled.', 'success');
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save Record Pull settings.');
    } finally {
      savingRef.current = false;
      setAction(null);
    }
  }

  return {
    isAdmin, records, setRecords, savedJob, busy, action, saving, statusUnavailable, error, source, configuredSource,
    sourceId, selectSource, sourceChanged, canEditCursor, resetLastRecId, setResetLastRecId,
    invalidRecords, canSave, save: () => apply('settings'), toggleJob: () => apply(savedJob.enabled ? 'disable' : 'enable'),
  };
}

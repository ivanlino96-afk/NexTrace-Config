import { useCallback, useEffect, useState } from 'react';
import { getIndividualRecordPullJobsUseCase } from '../../di';
import type { IndividualRecordPullJob } from '../../domain/entities';
import { recordPullStationKey } from '../../domain/recordPull';

interface JobSnapshot {
  dbName: string;
  jobs: ReadonlyMap<string, readonly IndividualRecordPullJob[]>;
}

const EMPTY_JOBS: JobSnapshot['jobs'] = new Map();

export function useIndividualRecordPullJobs(dbName: string, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<JobSnapshot | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const updateJob = useCallback((stationId: string, job: IndividualRecordPullJob) => {
    setSnapshot(current => {
      if (current?.dbName !== dbName) return current;
      const jobs = new Map<string, readonly IndividualRecordPullJob[]>(current.jobs);
      const stationKey = recordPullStationKey(stationId);
      jobs.set(stationKey, (jobs.get(stationKey) ?? []).map(item => item.groupId === job.groupId ? job : item));
      return { dbName, jobs };
    });
  }, [dbName]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    getIndividualRecordPullJobsUseCase.execute(dbName).then(jobs => {
      if (!cancelled) setSnapshot({ dbName, jobs });
    }).catch(() => {
      if (!cancelled) setSnapshot(null);
    });
    return () => { cancelled = true; };
  }, [dbName, enabled, revision]);

  return { jobs: snapshot?.dbName === dbName ? snapshot.jobs : EMPTY_JOBS, refresh, updateJob };
}

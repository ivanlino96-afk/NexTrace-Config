import type { RecordPullDestination, RecordPullGroup, RecordPullGroupJobStatus } from './entities';

export const PROCESS_DATABASES = ['XRS', 'CD6', 'GM', 'BMW'] as const;
export type ProcessDatabase = typeof PROCESS_DATABASES[number];
export type ProcessDatabaseFilter = 'all' | ProcessDatabase;

export function processDatabaseFamilies(names: readonly string[]): ProcessDatabase[] {
  const tokens = new Set(names.flatMap(name => name.toUpperCase().split(/[^A-Z0-9]+/).map(token =>
    token.replace(/^(?:NEXTRACE|NXT)/, ''),
  )));
  if (tokens.has('CD6MANUAL') || tokens.has('CD6POWER')) tokens.add('CD6');
  return PROCESS_DATABASES.filter(database => tokens.has(database));
}

export function recordPullDatabasesByJob(
  groups: RecordPullGroup[],
  destinations: RecordPullDestination[],
  statuses: Record<string, RecordPullGroupJobStatus>,
) {
  const byDestination = new Map(destinations.map(destination => [destination.ID, destination.Database]));
  const jobs = new Map<string, Set<string>>();
  for (const group of groups) {
    const job = statuses[group.ID];
    const database = byDestination.get(group.DestinationID);
    if (!job?.job_name || !database) continue;
    const key = job.job_name.toUpperCase();
    const databases = jobs.get(key) ?? new Set<string>();
    databases.add(database);
    jobs.set(key, databases);
  }
  return new Map([...jobs].map(([job, databases]) => [job, [...databases]]));
}

export function processJobFamilies(jobName: string, databasesByJob: ReadonlyMap<string, readonly string[]>): ProcessDatabase[] {
  return processDatabaseFamilies(databasesByJob.get(jobName.toUpperCase()) ?? [jobName]);
}

import type { ParserCompletionSample, RecordPullDestination, RecordPullGroup, RecordPullGroupJobStatus } from './entities';

export const PROCESS_DATABASES = ['XRS', 'CD6', 'GM', 'BMW'] as const;
export type ProcessDatabase = typeof PROCESS_DATABASES[number];
export type ProcessDatabaseFilter = 'all' | ProcessDatabase;

const PARSER_RATE_WINDOW_MS = 60_000;
export const PARSER_SAMPLE_MAX_GAP_MS = 15_000;

export interface ParserRateReading {
  counters: { at: number; completed: number }[];
  rate: number | null;
}

export function measureParserRate(
  previous: ParserRateReading | undefined, sample: ParserCompletionSample | null | undefined,
): ParserRateReading {
  const at = Date.parse(sample?.sampled_at ?? '');
  if (!sample || !Number.isFinite(at) || !Number.isSafeInteger(sample.completed_count) || sample.completed_count < 0) {
    return { counters: [], rate: null };
  }

  const reading = { at, completed: sample.completed_count };
  const last = previous?.counters.at(-1);
  if (!previous || !last || at < last.at || at - last.at > PARSER_SAMPLE_MAX_GAP_MS || reading.completed < last.completed) {
    return { counters: [reading], rate: null };
  }
  if (at === last.at) return previous;

  const counters = [...previous.counters, reading].filter(s => at - s.at <= PARSER_RATE_WINDOW_MS + PARSER_SAMPLE_MAX_GAP_MS);
  const baseline = counters.filter(s => at - s.at >= PARSER_RATE_WINDOW_MS).at(-1);
  const rate = baseline ? (reading.completed - baseline.completed) * PARSER_RATE_WINDOW_MS / (at - baseline.at) : null;
  return { counters, rate };
}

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

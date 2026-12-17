import type { RecordPullGroup, RecordPullGroupJobStatus, RecordPullSource, RecordPullStation } from './entities';
import type { RecordPullSetup } from './repositories';

export const MAX_RECORDS_PER_PULL = 2_147_483_647;

export interface RecordPullPendingByGroup {
  groupId: number;
  description: string;
  pending: number | null;
  total: number | null;
}

export function recordPullProgressPercent({ pending, total }: RecordPullPendingByGroup): number | null {
  if (pending === null) return null;
  if (pending === 0) return 100;
  if (total === null || total < pending) return null;
  return Math.min(99.9, ((total - pending) / total) * 100);
}

export function recordPullStationKey(stationId: string | null): string {
  return stationId?.trim().toUpperCase() ?? '';
}

export function getIndividualRecordPullArea(description: string, stationId: string): string | null {
  const name = description.trimEnd();
  const key = recordPullStationKey(stationId);
  const suffix = `_${key}`;
  if (!key || !name.toUpperCase().endsWith(suffix)) return null;

  const area = name.slice(0, -suffix.length).trim();
  return (/^Nxt_/i.test(area) ? area.slice(4).replace(/_S\d+(?:_G\d+)?$/i, '') : area) || null;
}

export function individualRecordPullGroupName(area: string, stationId: string): string {
  return `${area.trim()}_${stationId}`;
}

export function individualRecordPullJobName(area: string, stationId: string): string {
  return `RecPullGroup_${individualRecordPullGroupName(area, stationId)}`;
}

export function recordPullAreaFromCell(cellName: string | null | undefined): string {
  const name = cellName?.trim().replace(/\s+/g, ' ') ?? '';
  if (name !== name.toUpperCase()) return name;
  return name.split(' ').map(word => word.length <= 3 || /\d/.test(word)
    ? word : word.charAt(0) + word.slice(1).toLowerCase()).join(' ');
}

export interface RecordPullStationAssignment {
  group: RecordPullGroup;
  station: RecordPullStation;
  source: RecordPullSource | undefined;
  job: RecordPullGroupJobStatus | undefined;
  individualArea: string | null;
  stationCount: number;
}

export function recordPullAssignmentsByStation(setup: RecordPullSetup, dbName: string) {
  const destinationIds = new Set(setup.destinations.filter(item =>
    item.Database.trim().toLowerCase() === dbName.trim().toLowerCase()).map(item => item.ID));
  const groups = new Map(setup.groups.filter(group => destinationIds.has(group.DestinationID)).map(group => [group.ID, group]));
  const sources = new Map(setup.sources.map(source => [source.ID, source]));
  const stationCounts = new Map<number, number>();
  const byStation = new Map<string, RecordPullStationAssignment[]>();
  for (const station of setup.stations) {
    const id = station.RecordPullGroupsID;
    stationCounts.set(id, (stationCounts.get(id) ?? 0) + 1);
  }
  for (const station of setup.stations) {
    const group = groups.get(station.RecordPullGroupsID);
    const key = recordPullStationKey(station.StationID);
    if (!group || !key) continue;
    const assignments = byStation.get(key) ?? [];
    if (assignments.some(item => item.group.ID === group.ID)) continue;
    const stationCount = stationCounts.get(group.ID) ?? 0;
    const individualArea = stationCount === 1 ? getIndividualRecordPullArea(group.Description, station.StationID) : null;
    assignments.push({ group, station, stationCount, individualArea, source: sources.get(group.SourceID), job: setup.jobStatus[group.ID] });
    byStation.set(key, assignments);
  }
  return byStation;
}

export function recordPullJobLabel(job: RecordPullGroupJobStatus | undefined): string {
  if (!job) return 'No job';
  if (job.running) return job.enabled ? 'Running' : 'Disabled · finishing run';
  if (job.queued) return job.enabled ? 'Queued' : 'Disabled · run queued';
  return job.enabled ? 'Enabled · idle' : 'Disabled';
}


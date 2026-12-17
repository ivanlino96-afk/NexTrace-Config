import assert from 'node:assert/strict';
import type { RecordPullDestination, RecordPullGroup, RecordPullStation } from '../src/domain/entities';
import { getIndividualRecordPullArea, individualRecordPullGroupName, individualRecordPullJobName, recordPullAreaFromCell, recordPullAssignmentsByStation, recordPullJobLabel, recordPullProgressPercent } from '../src/domain/recordPull';
import { GetIndividualRecordPullJobsUseCase, GetRecordPullPendingByStationUseCase, UpdateIndividualRecordPullJobUseCase } from '../src/domain/usecases';

const destination = (ID: number, Database: string): RecordPullDestination => ({
  ID, Database, Server: 'Test', Schema: 'dbo', Table: 'TA_BUFFER_TABLE',
});
const group = (ID: number, DestinationID: number): RecordPullGroup => ({
  ID, DestinationID, Description: `Group ${ID}`, SourceID: 1, DataFunctions: '',
  NumRecsPull: '1000', FreqSec: 60, Enabled: true, useModel: false, LastRecID: 100, LastRunTime: null,
});
const station = (ID: number, RecordPullGroupsID: number, StationID: string): RecordPullStation => ({
  ID, RecordPullGroupsID, StationID, Enabled: true,
});

const requestedGroups: number[] = [];
const useCase = new GetRecordPullPendingByStationUseCase({
  async getRecordPullRouting() {
    return {
      destinations: [destination(1, 'NexTrace_GM'), destination(2, 'NexTrace_CD6')],
      groups: [group(1, 1), group(2, 1), group(3, 2), group(4, 1)],
      stations: [
        station(1, 1, 'SD000000001'),
        station(2, 1, 'SD000000002'),
        station(3, 1, 'sd000000002'),
        station(4, 2, 'SD000000001'),
        station(5, 3, 'SD000000003'),
      ],
    };
  },
  async getRecordPullPendingCounts(groupId) {
    requestedGroups.push(groupId);
    if (groupId === 2) throw new Error('Source unavailable');
    return [{ StationID: ' sd000000001 ', Pending: 1200, Total: 2000 }];
  },
});

const result = await useCase.execute('nextrace_gm', new AbortController().signal);
assert.deepEqual(requestedGroups, [1, 2]);
assert.deepEqual(result.get('SD000000001'), [
  { groupId: 1, description: 'Group 1', pending: 1200, total: 2000 },
  { groupId: 2, description: 'Group 2', pending: null, total: null },
]);
assert.deepEqual(result.get('SD000000002'), [
  { groupId: 1, description: 'Group 1', pending: 0, total: null },
]);
assert.equal(result.has('SD000000003'), false);

requestedGroups.length = 0;
const initial = await useCase.executeForGroup(3);
assert.equal(initial?.dbName, 'NexTrace_CD6');
assert.deepEqual(requestedGroups, [3]);
assert.deepEqual([...initial!.byStation.keys()], ['SD000000003']);
assert.equal(await useCase.executeForGroup(99), null);

const sharedStation = 'SD000000001';
const multipleSources = {
  destinations: [destination(1, 'NexTrace_CD6'), destination(2, 'NexTrace_GM')],
  sources: [],
  groups: [group(1, 1),
    { ...group(2, 1), Description: `Nxt_ManualA_${sharedStation}` },
    { ...group(3, 1), SourceID: 2, Description: `Column Assembly Manual A_${sharedStation}` },
    { ...group(4, 2), Description: `Nxt_Other_${sharedStation}` }],
  stations: [station(1, 1, sharedStation), station(2, 1, 'SD000000002'),
    station(3, 2, sharedStation), station(4, 3, sharedStation), station(5, 4, sharedStation)],
  jobStatus: {
    '1': { job_name: 'Shared', enabled: false },
    '2': { job_name: 'Jackets', enabled: true, running: true },
    '3': { job_name: 'Final Assembly', enabled: true, running: false },
  },
};
const assignments = recordPullAssignmentsByStation(multipleSources, 'nextrace_cd6').get(sharedStation);
assert.deepEqual(assignments?.map(entry => entry.group.ID), [1, 2, 3]);
assert.deepEqual(assignments?.map(entry => recordPullJobLabel(entry.job)), ['Disabled', 'Running', 'Enabled · idle']);
assert.equal(recordPullJobLabel({ job_name: 'Jackets', enabled: false, running: true }), 'Disabled · finishing run');
const jobLookup = new GetIndividualRecordPullJobsUseCase({ async getRecordPullSetup() { return multipleSources; } });
const individualJobs = (await jobLookup.execute('nextrace_cd6')).get(sharedStation) ?? [];
assert.deepEqual(individualJobs.map(job => job.groupId), [2, 3]);
const changes: string[] = [];
const editSecond = new UpdateIndividualRecordPullJobUseCase({
  async setRecordsPerPull() {},
  async setRecordPullJobEnabled(jobName, enabled) {
    changes.push(jobName);
    return { job_name: jobName, enabled, running: true, queued: false };
  },
  async updateIndividualRecordPullSource() { throw new Error('Unused'); },
}, jobLookup);
const confirmedDisabled = await editSecond.execute('nextrace_cd6', sharedStation, individualJobs[1], { enabled: false });
assert.deepEqual(changes, ['Final Assembly']);
assert.equal(confirmedDisabled.job.enabled, false);
assert.equal(recordPullJobLabel(confirmedDisabled.job), 'Disabled · finishing run');
assert.equal(recordPullAreaFromCell('COLUMN ASSEMBLY MANUAL C'), 'Column Assembly Manual C');
assert.equal(recordPullAreaFromCell('CD6 BMW MANUAL'), 'CD6 BMW Manual');
assert.equal(individualRecordPullJobName(recordPullAreaFromCell('COLUMN ASSEMBLY MANUAL C'), 'SD803085X02'),
  'RecPullGroup_Column Assembly Manual C_SD803085X02');
const groupName = individualRecordPullGroupName('Column Assembly Manual C', 'SD803085X02');
assert.equal(groupName, 'Column Assembly Manual C_SD803085X02');
assert.equal(getIndividualRecordPullArea(groupName, 'sd803085x02'), 'Column Assembly Manual C');
assert.equal(getIndividualRecordPullArea('Nxt_Column Assembly Manual C_S1_G22_SD803085X02', 'SD803085X02'), 'Column Assembly Manual C');
assert.equal(getIndividualRecordPullArea('Nextrace_CD6_ManualC_Part1', 'SD803085X02'), null);
assert.deepEqual(requestedGroups, [3]);

const knownCounts = { groupId: 1, description: 'Group 1', pending: 1200, total: 2000 };
assert.equal(recordPullProgressPercent(knownCounts), 40);
assert.equal(recordPullProgressPercent({ ...knownCounts, pending: 0, total: 0 }), 100);
assert.equal(recordPullProgressPercent({ ...knownCounts, pending: 1, total: 10_000 }), 99.9);
assert.equal(recordPullProgressPercent({ ...knownCounts, pending: 2000 }), 0);
assert.equal(recordPullProgressPercent({ ...knownCounts, total: null }), null);
assert.equal(recordPullProgressPercent({ ...knownCounts, pending: null }), null);

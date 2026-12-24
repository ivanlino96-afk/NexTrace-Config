import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository, IIndexHealthRepository, IFixAdvisorRepository } from '../repositories';
import type { WizardAnalysisStatus, ZeroDataCleanupScope, EmptyHeaderBufferScope, EmptyHeaderBufferPreview } from '../entities';
import type { PlcHeaderMarker, PlcHeaderSampleLookup } from '../plcHeaderEdit';
import { matchPlcHeaderLayouts } from '../plcHeaderMatch';
import {
  LineCell,
  AssemblyDef,
  LineGroup,
  LineOperation,
  DbConfig,
  ServerHealthSnapshot,
  ParseJobProgress,
  IndividualRecordPullJob,
  RecordPullGroup,
  RecordPullStation,
  DashboardMetrics,
  DashboardKpiMetrics,
  DashboardKpiSnapshotDiff,
  StationReadyState,
  MappingAuditState,
  MappedHeadersResponse,
  TraceBufferByStation,
  GroupComponents,
  TraceMappingRow,
  IndexHealthSnapshot,
  FixRecommendationRequest,
  FixRecommendation,
  FixAdvisorStatus
} from '../entities';
import type { IndividualRecordPullJobSetup } from '../entities';
import { MAX_RECORDS_PER_PULL, recordPullAssignmentsByStation, recordPullStationKey, type RecordPullPendingByGroup } from '../recordPull';

export class GetMetricsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(): Promise<DashboardMetrics> {
    return this.repo.getMetrics();
  }
}

export class GetCellsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(): Promise<LineCell[]> {
    return this.repo.getCells();
  }
}

export class CreateCellUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(name: string): Promise<LineCell> {
    return this.repo.createCell(name);
  }
}

export class GetAssembliesUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(): Promise<AssemblyDef[]> {
    return this.repo.getAssemblies();
  }
}

export class CreateAssemblyUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return this.repo.createAssembly(assembly);
  }
}

export class UpdateAssemblyUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(id: number, assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return this.repo.updateAssembly(id, assembly);
  }
}

export class GetGroupComponentsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(groupId: number): Promise<GroupComponents> {
    return this.repo.getGroupComponents(groupId);
  }
}

export class GetGroupsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(): Promise<LineGroup[]> {
    return this.repo.getGroups();
  }
}

export class CreateGroupUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(group: Omit<LineGroup, 'id'>): Promise<LineGroup> {
    return this.repo.createGroup(group);
  }
}

export class GetOperationsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(): Promise<LineOperation[]> {
    return this.repo.getOperations();
  }
}

export class CreateOperationUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation> {
    return this.repo.createOperation(operation);
  }
}

export class DeleteOperationUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(id: number): Promise<void> {
    return this.repo.deleteOperation(id);
  }
}

export class PrepareBackendRestartUseCase {
  constructor(private readonly repo: IDbConfigRepository) {}

  async execute(signal: AbortSignal) {
    const drains = await this.repo.getActiveDrains(signal);
    return drains.filter(drain => !drain.interrupted && !drain.paused);
  }
}

export class GetDbConfigUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(): Promise<DbConfig> {
    return this.repo.getConfig();
  }
}

export class GetServerHealthUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(signal: AbortSignal): Promise<ServerHealthSnapshot> {
    return this.repo.getServerHealth(signal);
  }
}

export class GetProcessMonitorUseCase {
  constructor(private repo: Pick<IDbConfigRepository, 'getProcessMonitor' | 'getRecordPullJobDatabases'>) {}

  execute(includeHistory: boolean, signal: AbortSignal) {
    return this.repo.getProcessMonitor(includeHistory, signal);
  }

  getJobDatabases(signal: AbortSignal) {
    return this.repo.getRecordPullJobDatabases(signal);
  }
}

export class GetIndividualRecordPullJobsUseCase {
  constructor(private repo: Pick<IDbConfigRepository, 'getRecordPullSetup'>) {}

  async execute(dbName: string): Promise<ReadonlyMap<string, readonly IndividualRecordPullJob[]>> {
    const assignments = recordPullAssignmentsByStation(await this.repo.getRecordPullSetup(), dbName);
    const jobsByStation = new Map<string, IndividualRecordPullJob[]>();
    for (const [station, entries] of assignments) {
      jobsByStation.set(station, entries.flatMap(({ group, job, individualArea }) => job && individualArea
        ? [{ ...job, groupId: group.ID, recordsPerPull: String(group.NumRecsPull ?? '') }]
        : []));
    }

    return jobsByStation;
  }
}

export class ConfigureIndividualRecordPullUseCase {
  constructor(private repo: Pick<IDbConfigRepository, 'getRecordPullSetup' | 'getRecordPullJobStatus' | 'createIndividualRecordPullJob'>) {}

  load(signal?: AbortSignal) {
    return this.repo.getRecordPullSetup(signal);
  }

  getJobStatus(signal?: AbortSignal) {
    return this.repo.getRecordPullJobStatus(signal);
  }

  create(setup: IndividualRecordPullJobSetup) {
    return this.repo.createIndividualRecordPullJob(setup);
  }
}

export class GetIndividualRecordPullSourceUseCase {
  constructor(private repo: Pick<IDbConfigRepository, 'getRecordPullSetup'>) {}

  async execute(groupId: number, dbName: string, stationId: string, signal?: AbortSignal) {
    const setup = await this.repo.getRecordPullSetup(signal);
    const assignments = recordPullAssignmentsByStation(setup, dbName).get(recordPullStationKey(stationId)) ?? [];
    const group = assignments.find(item => item.group.ID === groupId && item.individualArea)?.group;
    if (!group) return null;
    const assignedSources = new Set(assignments.filter(item => item.individualArea && item.group.ID !== groupId)
      .map(item => item.group.SourceID));
    return {
      sourceId: group.SourceID,
      source: setup.sources.find(item => item.ID === group.SourceID) ?? null,
      sources: setup.sources.filter(item => item.ID === group.SourceID || !assignedSources.has(item.ID)),
      lastRecId: group.LastRecID,
    };
  }
}

export class GetRecordPullPendingByStationUseCase {
  constructor(private repo: Pick<IDbConfigRepository, 'getRecordPullRouting' | 'getRecordPullPendingCounts'>) {}

  async execute(dbName: string, signal?: AbortSignal): Promise<ReadonlyMap<string, readonly RecordPullPendingByGroup[]>> {
    const { groups, stations, destinations } = await this.repo.getRecordPullRouting(signal);
    const database = dbName.trim().toLowerCase();
    const destinationIds = new Set(destinations.filter(destination => destination.Database.toLowerCase() === database)
      .map(destination => destination.ID));
    return this.readGroups(groups.filter(group => destinationIds.has(group.DestinationID)), stations, signal);
  }

  async executeForGroup(groupId: number) {
    const { groups, stations, destinations } = await this.repo.getRecordPullRouting();
    const group = groups.find(item => item.ID === groupId);
    const destination = destinations.find(item => item.ID === group?.DestinationID);
    if (!group || !destination) return null;
    return {
      dbName: destination.Database,
      byStation: await this.readGroups([group], stations),
    };
  }

  private async readGroups(groups: RecordPullGroup[], stations: RecordPullStation[], signal?: AbortSignal) {
    const stationKeysByGroup = new Map<number, Set<string>>();
    for (const station of stations) {
      const key = recordPullStationKey(station.StationID);
      if (!key) continue;
      const keys = stationKeysByGroup.get(station.RecordPullGroupsID) ?? new Set<string>();
      keys.add(key);
      stationKeysByGroup.set(station.RecordPullGroupsID, keys);
    }

    const configuredGroups = groups.filter(group => stationKeysByGroup.has(group.ID));
    const pendingByStation = new Map<string, RecordPullPendingByGroup[]>();
    // Each group query can scan a remote source. Cap concurrent scans.
    const batchSize = 3;
    for (let offset = 0; offset < configuredGroups.length; offset += batchSize) {
      signal?.throwIfAborted();
      const batch = configuredGroups.slice(offset, offset + batchSize);
      const results = await Promise.allSettled(batch.map(group => this.repo.getRecordPullPendingCounts(group.ID, signal)));
      for (const [index, group] of batch.entries()) {
        const result = results[index];
        const counts = result.status === 'fulfilled'
          ? new Map(result.value.map(row => [recordPullStationKey(row.StationID), row]))
          : null;
        for (const key of stationKeysByGroup.get(group.ID) ?? []) {
          const entries = pendingByStation.get(key) ?? [];
          const row = counts?.get(key);
          entries.push({
            groupId: group.ID,
            description: group.Description,
            pending: counts ? row?.Pending ?? 0 : null,
            total: row?.Total ?? null,
          });
          pendingByStation.set(key, entries);
        }
      }
    }
    signal?.throwIfAborted();
    return pendingByStation;
  }
}

export class UpdateIndividualRecordPullJobUseCase {
  constructor(
    private repo: Pick<IDbConfigRepository, 'setRecordsPerPull' | 'setRecordPullJobEnabled' | 'updateIndividualRecordPullSource'>,
    private jobs: GetIndividualRecordPullJobsUseCase,
  ) {}

  async execute(
    dbName: string,
    stationId: string,
    original: IndividualRecordPullJob,
    changes: {
      recordsPerPull?: number;
      enabled?: boolean;
      source?: { expectedSourceId: number; sourceId?: number; resetLastRecId: boolean };
    },
  ): Promise<{ job: IndividualRecordPullJob; error?: string }> {
    const { recordsPerPull, enabled } = changes;
    if (recordsPerPull !== undefined && (!Number.isInteger(recordsPerPull) || recordsPerPull < 1 || recordsPerPull > MAX_RECORDS_PER_PULL)) {
      throw new Error('Enter a valid number of records per pull.');
    }

    const latest = (await this.jobs.execute(dbName)).get(recordPullStationKey(stationId))
      ?.find(job => job.groupId === original.groupId && job.job_name === original.job_name);
    if (!latest) {
      throw new Error('This station’s Record Pull job has changed. Refresh Mapping Audit and reopen the editor.');
    }

    if (changes.source) {
      const result = await this.repo.updateIndividualRecordPullSource(latest.groupId, {
        destination_database: dbName,
        station_id: stationId,
        job_name: latest.job_name,
        expected_source_id: changes.source.expectedSourceId,
        source_id: changes.source.sourceId,
        reset_last_rec_id: changes.source.resetLastRecId,
        records_per_pull: recordsPerPull,
        job_enabled: enabled,
      });
      return { job: { ...latest, recordsPerPull: String(result.records_per_pull ?? ''), enabled: result.job_enabled } };
    }

    let job = latest;
    try {
      if (recordsPerPull !== undefined && String(recordsPerPull) !== job.recordsPerPull) {
        await this.repo.setRecordsPerPull(job.groupId, recordsPerPull);
        job = { ...job, recordsPerPull: String(recordsPerPull) };
      }
      if (enabled !== undefined && enabled !== job.enabled) {
        const confirmed = await this.repo.setRecordPullJobEnabled(job.job_name, enabled);
        job = { ...job, ...confirmed };
      }
      return { job };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save Record Pull settings.';
      const partial = job !== latest ? 'Records per pull saved. The job status could not be changed. ' : '';
      return { job, error: partial + message };
    }
  }
}

export class SaveDbConfigUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(config: DbConfig): Promise<void> {
    return this.repo.saveConfig(config);
  }
}

export class SwitchSiteUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(siteId: string): Promise<DbConfig> {
    return this.repo.switchSite(siteId);
  }
}

export class TestConnectionUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(config: DbConfig): Promise<boolean> {
    return this.repo.testConnection(config);
  }
}

export class DiscoverDatabasesUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(config: DbConfig): Promise<string[]> {
    return this.repo.discoverDatabases(config);
  }
}

export class WizardErrorAnalysisUseCase {
  constructor(private repo: ITraceAuditRepository) {}

  async previewQueuedEmptyTokenRepair(
    stationOp: number, dbName: string, signal: AbortSignal, onProgress: (scanned: number) => void,
  ) {
    let records = 0;
    let scanned = 0;
    let sql: string | null = null;
    let afterId = 0;
    let throughId: number | null = null;
    for (;;) {
      signal.throwIfAborted();
      const page = await this.repo.previewQueuedEmptyTokenRepairPage(stationOp, dbName, afterId, throughId, signal);
      signal.throwIfAborted();
      records += page.records;
      sql = page.sql ?? sql;
      if (page.scanned !== undefined) {
        scanned += page.scanned;
        onProgress(scanned);
      }
      const nextId = page.next_after_id;
      if (nextId == null) return { records, sql };
      if (nextId <= afterId || page.through_id === null || nextId >= page.through_id) {
        throw new Error('The pending records scan returned an invalid cursor. Try the analysis again.');
      }
      afterId = nextId;
      throughId = page.through_id;
    }
  }

  async scanEmptyHeaderBuffer(
    stationOp: number, dbName: string, scope: EmptyHeaderBufferScope,
    signal: AbortSignal, onProgress: (scanned: number) => void,
  ): Promise<EmptyHeaderBufferPreview> {
    let afterId = 0;
    let throughId: number | null = null;
    let scanned = 0;
    let sql: string | null = null;
    let incompatibleRecords = 0;
    const counts = new Map<number | null, number>();
    for (;;) {
      signal.throwIfAborted();
      const page = await this.repo.scanEmptyHeaderBufferPage(stationOp, dbName, scope, afterId, throughId, signal);
      signal.throwIfAborted();
      scanned += page.scanned;
      onProgress(scanned);
      sql = page.sql ?? sql;
      incompatibleRecords += page.incompatible_records ?? 0;
      for (const { error_code, records } of page.counts) {
        counts.set(error_code, (counts.get(error_code) ?? 0) + records);
      }
      if (page.next_after_id === null) break;
      if (page.through_id === null || page.next_after_id <= afterId || page.next_after_id >= page.through_id) {
        throw new Error('The buffer scan returned an invalid cursor. Run the analysis again.');
      }
      afterId = page.next_after_id;
      throughId = page.through_id;
    }
    return {
      counts: Array.from(counts, ([error_code, records]) => ({ error_code, records }))
        .sort((a, b) => (a.error_code ?? Infinity) - (b.error_code ?? Infinity)),
      incompatible_records: incompatibleRecords,
      sql,
    };
  }

  stationHeaderSamples(stationOp: number, stationId: string, dbName: string, signal: AbortSignal) {
    return this.repo.stationHeaderSamples(stationOp, stationId, dbName, signal);
  }

  previewPlcHeaderRepair(stationOp: number, sampleId: number, dbName: string, signal: AbortSignal, verifyBuffer = false) {
    return this.repo.previewPlcHeaderRepair(stationOp, sampleId, dbName, signal, verifyBuffer);
  }

  previewZeroDataCleanup(scope: ZeroDataCleanupScope, signal: AbortSignal) {
    return this.repo.previewZeroDataCleanup(scope, signal);
  }

  scanPlcHeaderMarkers(stationOp: number, dbName: string, signal: AbortSignal, stationId?: string) {
    return this.repo.scanPlcHeaderMarkers(stationOp, dbName, signal, stationId);
  }

  getPlcHeaderSampleScope(selection: PlcHeaderSampleLookup, signal: AbortSignal) {
    return this.repo.getPlcHeaderSampleScope(selection, signal);
  }

  async findPlcHeaderMatches(stationOp: number, dbName: string, marker: PlcHeaderMarker, signal: AbortSignal) {
    const scan = await this.repo.scanPlcBufferLayouts(stationOp, dbName, marker, signal);
    return matchPlcHeaderLayouts(dbName, stationOp, marker, scan);
  }

  async runQueuedEmptyTokenRepair(sql: string): Promise<number> {
    const result = await this.repo.runQueuedEmptyTokenRepair(sql);
    if (!result.success) throw new Error('SQL execution failed.');
    return result.rows_affected;
  }

  getSummary(stationOp: number, dbName: string, signal: AbortSignal) {
    return this.repo.getWizardErrorSummary(stationOp, dbName, signal);
  }

  watch(
    stationOp: number, errorCode: number, dbName: string, runId: string,
    onStatus: (status: WizardAnalysisStatus) => void, signal: AbortSignal,
  ) {
    return this.repo.watchWizardAnalysis(stationOp, errorCode, dbName, runId, onStatus, signal);
  }
}

export class GetParseJobProgressUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(dbName: string, signal: AbortSignal): Promise<ParseJobProgress> {
    return this.repo.getParseJobProgress(dbName, signal);
  }
}

export class GetStationsByErrorUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(): Promise<TraceBufferByStation[]> {
    return this.repo.getStationsByError();
  }
}

export class GetStationsByErrorForDbUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(dbName: string): Promise<TraceBufferByStation[]> {
    return this.repo.getStationsByErrorForDb(dbName);
  }
}

export class GetMappingAuditStateUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(dbName: string): Promise<MappingAuditState> {
    return this.repo.getMappingAuditState(dbName);
  }
}

export class GetMappedHeadersUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(stationOp: number, dbName: string, signal: AbortSignal): Promise<MappedHeadersResponse> {
    return this.repo.getMappedHeaders(stationOp, dbName, signal);
  }
}

export class SetMappingAuditReadyUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(dbName: string, stationKey: string, mapped: boolean): Promise<MappingAuditState> {
    return this.repo.setMappingAuditReady(dbName, stationKey, mapped);
  }
}

export class ProcessPauseUseCase {
  constructor(private repo: ITraceAuditRepository) {}

  pauseDrain(runId: string): Promise<{ ok: boolean }> {
    return this.repo.pauseDrain(runId);
  }

  setAuditProcessPaused(runId: string, paused: boolean): Promise<{ ok: boolean }> {
    return this.repo.setAuditProcessPaused(runId, paused);
  }
}

export class GetTraceMappingForGroupUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(groupId: number, targetDb: string): Promise<TraceMappingRow[]> {
    return this.repo.getTraceMappingForGroup(groupId, targetDb);
  }
}

export class UpdateMappingRowUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(rowId: number, displayName: string, targetDb: string): Promise<{ status: string }> {
    return this.repo.updateMappingRowName(rowId, displayName, targetDb);
  }
}

export class DeleteMappingRowUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(rowId: number, targetDb: string): Promise<{ status: string }> {
    return this.repo.deleteMappingRow(rowId, targetDb);
  }
}

export class GetIndexHealthAlertsUseCase {
  constructor(private repo: IIndexHealthRepository) {}
  execute(): Promise<IndexHealthSnapshot> {
    return this.repo.getAlerts();
  }
}

export class GetFixRecommendationUseCase {
  constructor(private repo: IFixAdvisorRepository) {}
  execute(req: FixRecommendationRequest, signal?: AbortSignal): Promise<FixRecommendation> {
    return this.repo.getRecommendation(req, signal);
  }
}

export class RecordFixSuccessUseCase {
  constructor(private repo: IFixAdvisorRepository) {}
  execute(code: number, variant: string | null): Promise<{ recorded: boolean }> {
    return this.repo.recordSuccess(code, variant);
  }
}

export class GetFixAdvisorStatusUseCase {
  constructor(private repo: IFixAdvisorRepository) {}
  execute(signal?: AbortSignal): Promise<FixAdvisorStatus> {
    return this.repo.getStatus(signal);
  }
}

export class UpdateStationFieldsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(id: number, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }): Promise<LineOperation> {
    return this.repo.updateStationFields(id, data);
  }
}

export class UpdateGroupAssemblyUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(groupId: number, assemblyName: string): Promise<LineGroup> {
    return this.repo.updateGroupAssembly(groupId, assemblyName);
  }
}

export class UpdateGroupAsmFlagUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(groupId: number, value: number): Promise<LineGroup> {
    return this.repo.updateGroupAsmFlag(groupId, value);
  }
}

export class SubmitDashboardKpiSnapshotUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff> {
    return this.repo.submitDashboardKpiSnapshot(dbName, metrics);
  }
}

export class GetStationReadyStateUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(dbName: string): Promise<StationReadyState> {
    return this.repo.getStationReadyState(dbName);
  }
}

export class SetStationReadyUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(dbName: string, operationId: number, ready: boolean): Promise<StationReadyState> {
    return this.repo.setStationReady(dbName, operationId, ready);
  }
}

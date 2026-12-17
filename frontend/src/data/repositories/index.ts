import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository, IIndexHealthRepository, IFixAdvisorRepository } from '../../domain/repositories';
import type { RecordPullRouting, RecordPullSetup } from '../../domain/repositories';
import { ApiService } from '../datasources/api';
import type { IndividualRecordPullJobSetup, IndividualRecordPullSourceUpdate, WizardAnalysisStatus } from '../../domain/entities';
import {
  LineCell,
  AssemblyDef,
  LineGroup,
  LineOperation,
  DbConfig,
  ServerHealthSnapshot,
  ParseJobProgress,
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
} from '../../domain/entities';

export class HierarchyRepositoryImpl implements IHierarchyRepository {
  async getMetrics(): Promise<DashboardMetrics> {
    return ApiService.getMetrics();
  }

  async submitDashboardKpiSnapshot(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff> {
    return ApiService.submitDashboardKpiSnapshot(dbName, metrics);
  }

  async getStationReadyState(dbName: string): Promise<StationReadyState> {
    return ApiService.getStationReadyState(dbName);
  }

  async setStationReady(dbName: string, operationId: number, ready: boolean): Promise<StationReadyState> {
    return ApiService.setStationReady(dbName, operationId, ready);
  }

  async getCells(): Promise<LineCell[]> {
    return ApiService.getCells();
  }

  async createCell(name: string): Promise<LineCell> {
    return ApiService.createCell(name);
  }

  async getAssemblies(): Promise<AssemblyDef[]> {
    return ApiService.getAssemblies();
  }

  async createAssembly(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return ApiService.createAssembly(assembly);
  }

  async updateAssembly(id: number, assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return ApiService.updateAssembly(id, assembly);
  }

  async getGroupComponents(groupId: number): Promise<GroupComponents> {
    return ApiService.getGroupComponents(groupId);
  }

  async getGroups(): Promise<LineGroup[]> {
    return ApiService.getGroups();
  }

  async createGroup(group: Omit<LineGroup, 'id'>): Promise<LineGroup> {
    return ApiService.createGroup(group);
  }

  async getOperations(): Promise<LineOperation[]> {
    return ApiService.getOperations();
  }

  async createOperation(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation> {
    return ApiService.createOperation(operation);
  }

  async deleteOperation(id: number): Promise<void> {
    return ApiService.deleteOperation(id);
  }

  async updateStationFields(id: number, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }): Promise<LineOperation> {
    return ApiService.updateStationFields(id, data);
  }

  async updateGroupAssembly(groupId: number, assemblyName: string): Promise<LineGroup> {
    return ApiService.updateGroupAssembly(groupId, assemblyName);
  }

  async updateGroupAsmFlag(groupId: number, value: number): Promise<LineGroup> {
    return ApiService.updateGroupAsmFlag(groupId, value);
  }
}

export class DbConfigRepositoryImpl implements IDbConfigRepository {
  async getConfig(): Promise<DbConfig> {
    return ApiService.getDbConfig();
  }

  getServerHealth(signal: AbortSignal): Promise<ServerHealthSnapshot> {
    return ApiService.getServerHealth(signal);
  }

  getProcessMonitor(includeHistory: boolean, signal: AbortSignal) {
    return ApiService.getProcessMonitor(includeHistory, signal);
  }

  async getRecordPullRouting(signal?: AbortSignal): Promise<RecordPullRouting> {
    const [groups, stations, destinations] = await Promise.all([
      ApiService.getRecordPullGroups(signal),
      ApiService.getRecordPullStations(signal),
      ApiService.getRecordPullDestinations(signal),
    ]);
    return { groups, stations, destinations };
  }

  async getRecordPullSetup(signal?: AbortSignal): Promise<RecordPullSetup> {
    const [routing, sources, jobStatus] = await Promise.all([
      this.getRecordPullRouting(signal),
      ApiService.getRecordPullSources(signal),
      this.getRecordPullJobStatus(signal),
    ]);
    return { ...routing, sources, jobStatus };
  }

  getRecordPullJobStatus(signal?: AbortSignal) {
    return ApiService.getRecordPullGroupsJobStatus(signal);
  }

  createIndividualRecordPullJob(setup: IndividualRecordPullJobSetup) {
    return ApiService.createIndividualRecordPullJob(setup);
  }

  getRecordPullPendingCounts(groupId: number, signal?: AbortSignal) {
    return ApiService.getRecordPullPendingCounts(groupId, signal, true);
  }

  async setRecordsPerPull(groupId: number, recordsPerPull: number): Promise<void> {
    await ApiService.updateRecordPullGroup(groupId, { num_recs_pull: String(recordsPerPull) });
  }

  async setRecordPullJobEnabled(jobName: string, enabled: boolean) {
    const result = await ApiService.toggleAgentJob(jobName, enabled);
    if (!result.success || result.enabled !== enabled || result.job_name !== jobName) {
      throw new Error('SQL Agent did not confirm the job change.');
    }
    return { job_name: result.job_name, enabled: result.enabled, running: result.running, queued: result.queued };
  }

  updateIndividualRecordPullSource(groupId: number, payload: IndividualRecordPullSourceUpdate) {
    return ApiService.updateIndividualRecordPullSource(groupId, payload);
  }

  async saveConfig(config: DbConfig): Promise<void> {
    return ApiService.saveDbConfig(config);
  }

  async switchSite(siteId: string): Promise<DbConfig> {
    return ApiService.switchSite(siteId);
  }

  async testConnection(config: DbConfig): Promise<boolean> {
    const res = await ApiService.testDbConnection(config);
    return res.success;
  }

  async discoverDatabases(config: DbConfig): Promise<string[]> {
    const res = await ApiService.discoverDatabases(config);
    return res.databases;
  }
}

export class TraceAuditRepositoryImpl implements ITraceAuditRepository {
  previewQueuedEmptyTokenRepair(stationOp: number, dbName: string, signal: AbortSignal) {
    return ApiService.previewQueuedEmptyTokenRepair(stationOp, dbName, signal);
  }

  stationHeaderSamples(stationOp: number, stationId: string, dbName: string, signal: AbortSignal) {
    return ApiService.stationHeaderSamples(stationOp, stationId, dbName, signal);
  }

  previewPlcHeaderRepair(stationOp: number, sampleId: number, dbName: string, signal: AbortSignal, verifyBuffer = false) {
    return ApiService.previewPlcHeaderRepair(stationOp, sampleId, dbName, signal, verifyBuffer);
  }

  async countZeroDataCleanup(stationOp: number, dbName: string, filter: string, signal: AbortSignal) {
    const result = await ApiService.validateFix({ station_op: stationOp, error_code: 12, db_name: dbName, data_filter_sql: filter }, signal);
    return result.total;
  }

  runQueuedEmptyTokenRepair(sql: string) {
    return ApiService.runTraceAuditSql(sql);
  }

  getWizardErrorSummary(stationOp: number, dbName: string, signal: AbortSignal) {
    return ApiService.getWizardErrorSummary(stationOp, dbName, signal);
  }

  watchWizardAnalysis(
    stationOp: number, errorCode: number, dbName: string, runId: string,
    onStatus: (status: WizardAnalysisStatus) => void, signal: AbortSignal,
  ) {
    return ApiService.watchWizardAnalysis(stationOp, errorCode, dbName, runId, onStatus, signal);
  }

  pauseDrain(runId: string): Promise<{ ok: boolean }> {
    return ApiService.retryConnection(() => ApiService.pauseDrainStation(runId));
  }

  setAuditProcessPaused(runId: string, paused: boolean): Promise<{ ok: boolean }> {
    return ApiService.retryConnection(() => ApiService.setAuditProcessPaused(runId, paused));
  }

  getParseJobProgress(dbName: string, signal: AbortSignal): Promise<ParseJobProgress> {
    return ApiService.getParseJobProgress(dbName, signal);
  }

  async getStationsByError(): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStation();
  }

  async getStationsByErrorForDb(dbName: string): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStationForDb(dbName);
  }

  getMappedHeaders(stationOp: number, dbName: string, signal: AbortSignal): Promise<MappedHeadersResponse> {
    return ApiService.getMappedHeaders(stationOp, dbName, signal);
  }

  async getMappingAuditState(dbName: string): Promise<MappingAuditState> {
    return ApiService.getMappingAuditState(dbName);
  }

  async setMappingAuditReady(dbName: string, stationKey: string, mapped: boolean): Promise<MappingAuditState> {
    return ApiService.setMappingAuditReady(dbName, stationKey, mapped);
  }

  async getTraceMappingForGroup(groupId: number, targetDb: string): Promise<TraceMappingRow[]> {
    return ApiService.getTraceMappingForGroup(groupId, targetDb);
  }

  async updateMappingRowName(rowId: number, displayName: string, targetDb: string): Promise<{ status: string }> {
    return ApiService.updateMappingRowName(rowId, displayName, targetDb);
  }

  async deleteMappingRow(rowId: number, targetDb: string): Promise<{ status: string }> {
    return ApiService.deleteMappingRow(rowId, targetDb);
  }
}

export class IndexHealthRepositoryImpl implements IIndexHealthRepository {
  async getAlerts(): Promise<IndexHealthSnapshot> {
    return ApiService.getIndexHealthAlerts();
  }
}

export class FixAdvisorRepositoryImpl implements IFixAdvisorRepository {
  async getRecommendation(req: FixRecommendationRequest, signal?: AbortSignal): Promise<FixRecommendation> {
    return ApiService.getFixRecommendation(req, signal);
  }
  async recordSuccess(code: number, variant: string | null): Promise<{ recorded: boolean }> {
    return ApiService.recordFixSuccess(code, variant);
  }
  async getStatus(signal?: AbortSignal): Promise<FixAdvisorStatus> {
    return ApiService.getFixAdvisorStatus(signal);
  }
}

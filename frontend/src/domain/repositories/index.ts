import { LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, DashboardMetrics, DashboardKpiMetrics, DashboardKpiSnapshotDiff, StationReadyState, MappingAuditState, TraceBufferByStation, GroupComponents, TraceMappingRow, IndexHealthSnapshot, FixRecommendationRequest, FixRecommendation, FixAdvisorStatus } from '../entities';
import type { ServerHealthSnapshot, ProcessMonitorSnapshot, ParseJobProgress, MappedHeadersResponse, RecordPullGroup, RecordPullStation, RecordPullDestination, RecordPullGroupJobStatus, PendingCountByStation, RecordPullSource } from '../entities';
import type { IndividualRecordPullJobCreated, IndividualRecordPullJobSetup, IndividualRecordPullSourceUpdate, IndividualRecordPullSourceUpdateResult, QueuedEmptyTokenRepairPage, WizardAnalysisStatus, WizardErrorSummary } from '../entities';
import type { EmptyHeaderBufferScope, EmptyHeaderBufferPage } from '../entities';
import type { PlcHeaderPreview, StationHeaderSample, ZeroDataCleanupPreview, ZeroDataCleanupScope } from '../entities';
import type { PlcBufferLayouts, PlcHeaderMarker, PlcHeaderSampleLookup } from '../plcHeaderEdit';
import type { ActiveDrain, PlcHeaderSampleScope } from '../entities';

export interface RecordPullRouting {
  groups: RecordPullGroup[];
  stations: RecordPullStation[];
  destinations: RecordPullDestination[];
}

export interface RecordPullSetup extends RecordPullRouting {
  sources: RecordPullSource[];
  jobStatus: Record<string, RecordPullGroupJobStatus>;
}

export interface IHierarchyRepository {
  getMetrics(): Promise<DashboardMetrics>;
  submitDashboardKpiSnapshot(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff>;
  getStationReadyState(dbName: string): Promise<StationReadyState>;
  setStationReady(dbName: string, operationId: number, ready: boolean): Promise<StationReadyState>;
  getCells(): Promise<LineCell[]>;
  createCell(name: string): Promise<LineCell>;
  getAssemblies(): Promise<AssemblyDef[]>;
  createAssembly(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef>;
  updateAssembly(id: number, assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef>;
  getGroupComponents(groupId: number): Promise<GroupComponents>;
  getGroups(): Promise<LineGroup[]>;
  createGroup(group: Omit<LineGroup, 'id'>): Promise<LineGroup>;
  getOperations(): Promise<LineOperation[]>;
  createOperation(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation>;
  deleteOperation(id: number): Promise<void>;
  updateStationFields(id: number, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }): Promise<LineOperation>;
  updateGroupAssembly(groupId: number, assemblyName: string): Promise<LineGroup>;
  updateGroupAsmFlag(groupId: number, value: number): Promise<LineGroup>;
}

export interface IDbConfigRepository {
  getConfig(): Promise<DbConfig>;
  getActiveDrains(signal: AbortSignal): Promise<ActiveDrain[]>;
  getServerHealth(signal: AbortSignal): Promise<ServerHealthSnapshot>;
  getProcessMonitor(includeHistory: boolean, signal: AbortSignal): Promise<ProcessMonitorSnapshot>;
  getRecordPullJobDatabases(signal: AbortSignal): Promise<ReadonlyMap<string, readonly string[]>>;
  getRecordPullRouting(signal?: AbortSignal): Promise<RecordPullRouting>;
  getRecordPullSetup(signal?: AbortSignal): Promise<RecordPullSetup>;
  getRecordPullJobStatus(signal?: AbortSignal): Promise<RecordPullSetup['jobStatus']>;
  createIndividualRecordPullJob(setup: IndividualRecordPullJobSetup): Promise<IndividualRecordPullJobCreated>;
  getRecordPullPendingCounts(groupId: number, signal?: AbortSignal): Promise<PendingCountByStation[]>;
  setRecordsPerPull(groupId: number, recordsPerPull: number): Promise<void>;
  setRecordPullJobEnabled(jobName: string, enabled: boolean): Promise<RecordPullGroupJobStatus>;
  updateIndividualRecordPullSource(groupId: number, payload: IndividualRecordPullSourceUpdate): Promise<IndividualRecordPullSourceUpdateResult>;
  saveConfig(config: DbConfig): Promise<void>;
  switchSite(siteId: string): Promise<DbConfig>;
  testConnection(config: DbConfig): Promise<boolean>;
  discoverDatabases(config: DbConfig): Promise<string[]>;
}

export interface ITraceAuditRepository {
  previewQueuedEmptyTokenRepairPage(
    stationOp: number, dbName: string, afterId: number, throughId: number | null, signal: AbortSignal,
  ): Promise<QueuedEmptyTokenRepairPage>;
  scanEmptyHeaderBufferPage(
    stationOp: number, dbName: string, scope: EmptyHeaderBufferScope,
    afterId: number, throughId: number | null, signal: AbortSignal,
  ): Promise<EmptyHeaderBufferPage>;
  stationHeaderSamples(stationOp: number, stationId: string, dbName: string, signal: AbortSignal): Promise<StationHeaderSample[]>;
  previewPlcHeaderRepair(stationOp: number, sampleId: number, dbName: string, signal: AbortSignal, verifyBuffer?: boolean): Promise<PlcHeaderPreview>;
  previewZeroDataCleanup(scope: ZeroDataCleanupScope, signal: AbortSignal): Promise<ZeroDataCleanupPreview>;
  scanPlcHeaderMarkers(stationOp: number, dbName: string, signal: AbortSignal, stationId?: string): Promise<PlcHeaderMarker[]>;
  getPlcHeaderSampleScope(selection: PlcHeaderSampleLookup, signal: AbortSignal): Promise<PlcHeaderSampleScope>;
  scanPlcBufferLayouts(stationOp: number, dbName: string, marker: PlcHeaderMarker, signal: AbortSignal): Promise<PlcBufferLayouts>;
  runQueuedEmptyTokenRepair(sql: string): Promise<{ success: boolean; rows_affected: number }>;
  getWizardErrorSummary(stationOp: number, dbName: string, signal: AbortSignal): Promise<WizardErrorSummary[]>;
  watchWizardAnalysis(
    stationOp: number, errorCode: number, dbName: string, runId: string,
    onStatus: (status: WizardAnalysisStatus) => void, signal: AbortSignal,
  ): Promise<void>;
  pauseDrain(runId: string): Promise<{ ok: boolean }>;
  setAuditProcessPaused(runId: string, paused: boolean): Promise<{ ok: boolean }>;
  getParseJobProgress(dbName: string, signal: AbortSignal): Promise<ParseJobProgress>;
  getStationsByError(): Promise<TraceBufferByStation[]>;
  getStationsByErrorForDb(dbName: string): Promise<TraceBufferByStation[]>;
  getMappedHeaders(stationOp: number, dbName: string, signal: AbortSignal): Promise<MappedHeadersResponse>;
  getMappingAuditState(dbName: string): Promise<MappingAuditState>;
  setMappingAuditReady(dbName: string, stationKey: string, mapped: boolean): Promise<MappingAuditState>;
  getTraceMappingForGroup(groupId: number, targetDb: string): Promise<TraceMappingRow[]>;
  updateMappingRowName(rowId: number, displayName: string, targetDb: string): Promise<{ status: string }>;
  deleteMappingRow(rowId: number, targetDb: string): Promise<{ status: string }>;
}

export interface IIndexHealthRepository {
  getAlerts(): Promise<IndexHealthSnapshot>;
}

export interface IFixAdvisorRepository {
  getRecommendation(req: FixRecommendationRequest, signal?: AbortSignal): Promise<FixRecommendation>;
  recordSuccess(code: number, variant: string | null): Promise<{ recorded: boolean }>;
  getStatus(signal?: AbortSignal): Promise<FixAdvisorStatus>;
}

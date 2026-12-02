import { LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, DashboardMetrics, DashboardKpiMetrics, DashboardKpiSnapshotDiff, StationReadyState, MappingAuditState, TraceBufferByStation, GroupComponents, TraceMappingRow, IndexHealthSnapshot, FixRecommendationRequest, FixRecommendation, FixAdvisorStatus } from '../entities';
import type { ServerHealthSnapshot, ParseJobProgress } from '../entities';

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
  getServerHealth(signal: AbortSignal): Promise<ServerHealthSnapshot>;
  saveConfig(config: DbConfig): Promise<void>;
  testConnection(config: DbConfig): Promise<boolean>;
  discoverDatabases(config: DbConfig): Promise<string[]>;
}

export interface ITraceAuditRepository {
  getParseJobProgress(dbName: string, signal: AbortSignal): Promise<ParseJobProgress>;
  getStationsByError(): Promise<TraceBufferByStation[]>;
  getStationsByErrorForDb(dbName: string): Promise<TraceBufferByStation[]>;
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

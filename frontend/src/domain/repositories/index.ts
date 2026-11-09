import { LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, DashboardMetrics, DashboardKpiMetrics, DashboardKpiSnapshotDiff, TraceBufferByStation, GroupComponents } from '../entities';

export interface IHierarchyRepository {
  getMetrics(): Promise<DashboardMetrics>;
  submitDashboardKpiSnapshot(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff>;
  getCells(): Promise<LineCell[]>;
  createCell(name: string): Promise<LineCell>;
  getAssemblies(): Promise<AssemblyDef[]>;
  createAssembly(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef>;
  getGroupComponents(groupId: number): Promise<GroupComponents>;
  getGroups(): Promise<LineGroup[]>;
  createGroup(group: Omit<LineGroup, 'id'>): Promise<LineGroup>;
  getOperations(): Promise<LineOperation[]>;
  createOperation(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation>;
  deleteOperation(id: number): Promise<void>;
  updateStationFields(id: number, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }): Promise<LineOperation>;
}

export interface IDbConfigRepository {
  getConfig(): Promise<DbConfig>;
  saveConfig(config: DbConfig): Promise<void>;
  testConnection(config: DbConfig): Promise<boolean>;
  discoverDatabases(config: DbConfig): Promise<string[]>;
}

export interface ITraceAuditRepository {
  getStationsByError(): Promise<TraceBufferByStation[]>;
}

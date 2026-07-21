import { LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, DashboardMetrics } from '../entities';

export interface IHierarchyRepository {
  getMetrics(): Promise<DashboardMetrics>;
  getCells(): Promise<LineCell[]>;
  createCell(name: string): Promise<LineCell>;
  getAssemblies(): Promise<AssemblyDef[]>;
  createAssembly(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef>;
  getGroups(): Promise<LineGroup[]>;
  createGroup(group: Omit<LineGroup, 'id'>): Promise<LineGroup>;
  getOperations(): Promise<LineOperation[]>;
  createOperation(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation>;
  deleteOperation(id: number): Promise<void>;
}

export interface IDbConfigRepository {
  getConfig(): Promise<DbConfig>;
  saveConfig(config: DbConfig): Promise<void>;
  testConnection(config: DbConfig): Promise<boolean>;
  discoverDatabases(config: DbConfig): Promise<string[]>;
}

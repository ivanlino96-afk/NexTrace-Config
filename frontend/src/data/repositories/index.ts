import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository } from '../../domain/repositories';
import { ApiService } from '../datasources/api';
import {
  LineCell,
  AssemblyDef,
  LineGroup,
  LineOperation,
  DbConfig,
  DashboardMetrics,
  DashboardKpiMetrics,
  DashboardKpiSnapshotDiff,
  TraceBufferByStation,
  GroupComponents
} from '../../domain/entities';

export class HierarchyRepositoryImpl implements IHierarchyRepository {
  async getMetrics(): Promise<DashboardMetrics> {
    return ApiService.getMetrics();
  }

  async submitDashboardKpiSnapshot(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff> {
    return ApiService.submitDashboardKpiSnapshot(dbName, metrics);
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
}

export class DbConfigRepositoryImpl implements IDbConfigRepository {
  async getConfig(): Promise<DbConfig> {
    return ApiService.getDbConfig();
  }

  async saveConfig(config: DbConfig): Promise<void> {
    return ApiService.saveDbConfig(config);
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
  async getStationsByError(): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStation();
  }
}

import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository, IIndexHealthRepository, IFixAdvisorRepository } from '../../domain/repositories';
import { ApiService } from '../datasources/api';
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
  getParseJobProgress(dbName: string, signal: AbortSignal): Promise<ParseJobProgress> {
    return ApiService.getParseJobProgress(dbName, signal);
  }

  async getStationsByError(): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStation();
  }

  async getStationsByErrorForDb(dbName: string): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStationForDb(dbName);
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

import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository, IIndexHealthRepository, IFixAdvisorRepository } from '../repositories';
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
} from '../entities';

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

export class SaveDbConfigUseCase {
  constructor(private repo: IDbConfigRepository) {}
  execute(config: DbConfig): Promise<void> {
    return this.repo.saveConfig(config);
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

export class SetMappingAuditReadyUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(dbName: string, stationKey: string, mapped: boolean): Promise<MappingAuditState> {
    return this.repo.setMappingAuditReady(dbName, stationKey, mapped);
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

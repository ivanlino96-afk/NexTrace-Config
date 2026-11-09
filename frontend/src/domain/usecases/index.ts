import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository } from '../repositories';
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

export class GetStationsByErrorUseCase {
  constructor(private repo: ITraceAuditRepository) {}
  execute(): Promise<TraceBufferByStation[]> {
    return this.repo.getStationsByError();
  }
}

export class UpdateStationFieldsUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(id: number, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }): Promise<LineOperation> {
    return this.repo.updateStationFields(id, data);
  }
}

export class SubmitDashboardKpiSnapshotUseCase {
  constructor(private repo: IHierarchyRepository) {}
  execute(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff> {
    return this.repo.submitDashboardKpiSnapshot(dbName, metrics);
  }
}

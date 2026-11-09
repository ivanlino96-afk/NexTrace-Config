import { HierarchyRepositoryImpl, DbConfigRepositoryImpl, TraceAuditRepositoryImpl } from './data/repositories';
import {
  GetMetricsUseCase,
  GetCellsUseCase,
  CreateCellUseCase,
  GetAssembliesUseCase,
  CreateAssemblyUseCase,
  GetGroupComponentsUseCase,
  GetGroupsUseCase,
  CreateGroupUseCase,
  GetOperationsUseCase,
  CreateOperationUseCase,
  DeleteOperationUseCase,
  GetDbConfigUseCase,
  SaveDbConfigUseCase,
  TestConnectionUseCase,
  DiscoverDatabasesUseCase,
  GetStationsByErrorUseCase,
  UpdateStationFieldsUseCase,
  SubmitDashboardKpiSnapshotUseCase
} from './domain/usecases';

// Instantiate Repository Implementations
const hierarchyRepo = new HierarchyRepositoryImpl();
const dbConfigRepo = new DbConfigRepositoryImpl();
const traceAuditRepo = new TraceAuditRepositoryImpl();

// Instantiate Use Cases
export const getMetricsUseCase = new GetMetricsUseCase(hierarchyRepo);
export const getCellsUseCase = new GetCellsUseCase(hierarchyRepo);
export const createCellUseCase = new CreateCellUseCase(hierarchyRepo);
export const getAssembliesUseCase = new GetAssembliesUseCase(hierarchyRepo);
export const createAssemblyUseCase = new CreateAssemblyUseCase(hierarchyRepo);
export const getGroupComponentsUseCase = new GetGroupComponentsUseCase(hierarchyRepo);
export const getGroupsUseCase = new GetGroupsUseCase(hierarchyRepo);
export const createGroupUseCase = new CreateGroupUseCase(hierarchyRepo);
export const getOperationsUseCase = new GetOperationsUseCase(hierarchyRepo);
export const createOperationUseCase = new CreateOperationUseCase(hierarchyRepo);
export const deleteOperationUseCase = new DeleteOperationUseCase(hierarchyRepo);

export const getDbConfigUseCase = new GetDbConfigUseCase(dbConfigRepo);
export const saveDbConfigUseCase = new SaveDbConfigUseCase(dbConfigRepo);
export const testConnectionUseCase = new TestConnectionUseCase(dbConfigRepo);
export const discoverDatabasesUseCase = new DiscoverDatabasesUseCase(dbConfigRepo);

export const getStationsByErrorUseCase = new GetStationsByErrorUseCase(traceAuditRepo);
export const updateStationFieldsUseCase = new UpdateStationFieldsUseCase(hierarchyRepo);
export const submitDashboardKpiSnapshotUseCase = new SubmitDashboardKpiSnapshotUseCase(hierarchyRepo);

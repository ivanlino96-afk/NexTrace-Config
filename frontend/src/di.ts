import { HierarchyRepositoryImpl, DbConfigRepositoryImpl } from './data/repositories';
import {
  GetMetricsUseCase,
  GetCellsUseCase,
  CreateCellUseCase,
  GetAssembliesUseCase,
  CreateAssemblyUseCase,
  GetGroupsUseCase,
  CreateGroupUseCase,
  GetOperationsUseCase,
  CreateOperationUseCase,
  DeleteOperationUseCase,
  GetDbConfigUseCase,
  SaveDbConfigUseCase,
  TestConnectionUseCase,
  DiscoverDatabasesUseCase
} from './domain/usecases';

// Instantiate Repository Implementations
const hierarchyRepo = new HierarchyRepositoryImpl();
const dbConfigRepo = new DbConfigRepositoryImpl();

// Instantiate Use Cases
export const getMetricsUseCase = new GetMetricsUseCase(hierarchyRepo);
export const getCellsUseCase = new GetCellsUseCase(hierarchyRepo);
export const createCellUseCase = new CreateCellUseCase(hierarchyRepo);
export const getAssembliesUseCase = new GetAssembliesUseCase(hierarchyRepo);
export const createAssemblyUseCase = new CreateAssemblyUseCase(hierarchyRepo);
export const getGroupsUseCase = new GetGroupsUseCase(hierarchyRepo);
export const createGroupUseCase = new CreateGroupUseCase(hierarchyRepo);
export const getOperationsUseCase = new GetOperationsUseCase(hierarchyRepo);
export const createOperationUseCase = new CreateOperationUseCase(hierarchyRepo);
export const deleteOperationUseCase = new DeleteOperationUseCase(hierarchyRepo);

export const getDbConfigUseCase = new GetDbConfigUseCase(dbConfigRepo);
export const saveDbConfigUseCase = new SaveDbConfigUseCase(dbConfigRepo);
export const testConnectionUseCase = new TestConnectionUseCase(dbConfigRepo);
export const discoverDatabasesUseCase = new DiscoverDatabasesUseCase(dbConfigRepo);

import { IHierarchyRepository, IDbConfigRepository } from '../../domain/repositories';
import { ApiService } from '../datasources/api';
import { 
  LineCell, 
  AssemblyDef, 
  LineGroup, 
  LineOperation, 
  DbConfig, 
  DashboardMetrics 
} from '../../domain/entities';

export class HierarchyRepositoryImpl implements IHierarchyRepository {
  async getMetrics(): Promise<DashboardMetrics> {
    return ApiService.getMetrics();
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

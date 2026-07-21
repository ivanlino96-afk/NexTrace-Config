import { DbConfig, DashboardMetrics, LineCell, AssemblyDef, LineGroup, LineOperation, AuditComparisonResult } from '../../domain/entities';

const API_BASE_URL = '/api/v1';

export class ApiService {
  private static async request<T>(path: string, options?: RequestInit): Promise<T> {
    const url = `${API_BASE_URL}${path}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });

    if (!response.ok) {
      let errorMessage = `HTTP error! status: ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = errorData.detail || errorData.message || errorMessage;
      } catch {
        // use default
      }
      throw new Error(errorMessage);
    }

    // Handle 204 No Content
    if (response.status === 204) {
      return {} as T;
    }

    return response.json() as Promise<T>;
  }

  // Dashboard Metrics
  static getMetrics(): Promise<DashboardMetrics> {
    return this.request<DashboardMetrics>('/dashboard/metrics');
  }

  // Cells
  static getCells(): Promise<LineCell[]> {
    return this.request<LineCell[]>('/cells');
  }

  static createCell(name: string): Promise<LineCell> {
    return this.request<LineCell>('/cells', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  }

  // Assemblies
  static getAssemblies(): Promise<AssemblyDef[]> {
    return this.request<AssemblyDef[]>('/assemblies');
  }

  static createAssembly(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return this.request<AssemblyDef>('/assemblies', {
      method: 'POST',
      body: JSON.stringify({
        name: assembly.Name,
        description: assembly.Description,
        parent: assembly.Parent,
        main_serial: assembly.MainSerial,
        serial_length: assembly.SerialLength
      }),
    });
  }

  // Groups
  static getGroups(): Promise<LineGroup[]> {
    return this.request<LineGroup[]>('/groups');
  }

  static createGroup(group: Omit<LineGroup, 'id'>): Promise<LineGroup> {
    return this.request<LineGroup>('/groups', {
      method: 'POST',
      body: JSON.stringify({
        id_cell: group.id_CELL,
        op: group.OP,
        description: group.Description,
        assembly_name: group.AssemblyName,
        is_asm_op_or_ftc: group.isAsmOP_or_FTC,
        force_utt_check: group.Force_UTT_Check,
        force_empty_serials: group.Force_EmptySerials,
        plc_pass_value: group.PLC_PassValue,
      }),
    });
  }

  // Operations
  static getOperations(): Promise<LineOperation[]> {
    return this.request<LineOperation[]>('/operations');
  }

  static createOperation(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation> {
    return this.request<LineOperation>('/operations', {
      method: 'POST',
      body: JSON.stringify({
        id_group: operation.id_GROUP,
        station_op: operation.StationOP,
        station_id: operation.StationID,
        station_name: operation.StationName,
        deleted: operation.Deleted,
        complex_ftq: operation.Complex_FTQ,
        ftq_data_result: operation.FTQ_DATA_Result,
        ftq_data_utt: operation.FTQ_DATA_UTT,
        do_not_move: operation.DoNotMove,
      }),
    });
  }

  static deleteOperation(id: number): Promise<void> {
    return this.request<void>(`/operations/${id}`, {
      method: 'DELETE',
    });
  }

  // Database Connection Config
  static getDbConfig(): Promise<DbConfig> {
    return this.request<DbConfig>('/config');
  }

  static saveDbConfig(config: DbConfig): Promise<void> {
    return this.request<void>('/config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  static testDbConnection(config: DbConfig): Promise<{ success: boolean; message: string }> {
    return this.request<{ success: boolean; message: string }>('/config/test', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  static discoverDatabases(config: DbConfig): Promise<{ success: boolean; message?: string; databases: string[] }> {
    return this.request<{ success: boolean; message?: string; databases: string[] }>('/config/discover-databases', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  // Relations and Audit
  static getDbRelations(): Promise<Record<string, string>> {
    return this.request<Record<string, string>>('/config/relations');
  }

  static saveDbRelations(relations: Record<string, string>): Promise<void> {
    return this.request<void>('/config/relations', {
      method: 'POST',
      body: JSON.stringify(relations),
    });
  }

  static getAuditComparison(nextraceDb: string, globalDb: string, forceRefresh: boolean = false): Promise<AuditComparisonResult> {
    return this.request<AuditComparisonResult>(`/audit/compare?nextrace_db=${encodeURIComponent(nextraceDb)}&global_db=${encodeURIComponent(globalDb)}&force_refresh=${forceRefresh}`);
  }

  static omitStations(stationIds: string[], databaseContext: string, reason: string): Promise<{ success: boolean; message: string }> {
    return this.request<{ success: boolean; message: string }>('/audit/blacklist', {
      method: 'POST',
      body: JSON.stringify({
        station_ids: stationIds,
        database_context: databaseContext,
        reason: reason
      })
    });
  }
}


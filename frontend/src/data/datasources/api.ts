import { DbConfig, DashboardMetrics, LineCell, AssemblyDef, LineGroup, LineOperation, AuditComparisonResult, WorkflowProject, WorkflowNode, WorkflowEdge, RecordPullSource, RecordPullGroup, RecordPullStation, RecordPullModel, SpDebugResult, SqlAgentJob, AssistantResponse, RunParseResult, TraceBufferTotals, TraceabilityCount, TraceBufferByStation, TraceActiveError, TraceMappingAnalysis, TraceErrorSample, TraceMappingRow, TraceAuditGroup, TraceErrorCodeSummary, TraceBufferRecord, PlantUser } from '../../domain/entities';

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

  static getMappedGroupIds(): Promise<number[]> {
    return this.request<number[]>('/mapped-group-ids');
  }

  static getMappingHeadersForGroup(groupId: number): Promise<string[]> {
    return this.request<string[]>(`/mapped-group-headers/${groupId}`);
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

  // Mapping
  static deleteMappingGroup(groupId: number, targetDb: string): Promise<{ success: boolean; deleted: number }> {
    const params = new URLSearchParams({ target_db: targetDb });
    return this.request(`/mapping/delete-group/${groupId}?${params}`, { method: 'DELETE' });
  }

  static saveMappingRows(rows: object[], targetDb: string): Promise<{ success: boolean; inserted: number }> {
    return this.request('/mapping/save-map', {
      method: 'POST',
      body: JSON.stringify({ rows, target_db: targetDb }),
    });
  }

  static fetchLastStationRecord(db: string, stationId: string): Promise<{
    success: boolean;
    table_name?: string;
    columns?: string[];
    row?: Record<string, string | null> | null;
    message?: string;
    error?: string;
    total_count?: number;
  }> {
    const params = new URLSearchParams({ db, station_id: stationId });
    return this.request(`/mapping/last-record?${params.toString()}`);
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

  // Workflow Projects
  static getWorkflowProjects(): Promise<WorkflowProject[]> {
    return this.request<WorkflowProject[]>('/workflow/projects');
  }

  static createWorkflowProject(data: { name: string; cell_id: number; cell_name: string }): Promise<WorkflowProject> {
    return this.request<WorkflowProject>('/workflow/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  static updateWorkflowProject(
    id: string,
    data: { nodes: WorkflowNode[]; edges: WorkflowEdge[]; name?: string }
  ): Promise<WorkflowProject> {
    return this.request<WorkflowProject>(`/workflow/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  static deleteWorkflowProject(id: string): Promise<void> {
    return this.request<void>(`/workflow/projects/${id}`, {
      method: 'DELETE',
    });
  }

  // Record Pull Sources
  static getRecordPullSources(): Promise<RecordPullSource[]> {
    return this.request<{ sources: RecordPullSource[] }>('/config/record-pull-sources')
      .then(r => r.sources);
  }

  static getRemoteDatabases(params: {
    server: string; user: string; password: string; driver: string;
  }): Promise<{ success: boolean; databases: string[]; message?: string }> {
    return this.request('/config/remote-databases', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  static getRemoteTables(params: {
    server: string; database: string; user: string; password: string; driver: string;
  }): Promise<{ success: boolean; tables: { schema: string; table: string }[]; message?: string }> {
    return this.request('/config/remote-tables', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  static getRemoteServerName(params: {
    server: string; database: string; user: string; password: string; driver: string;
  }): Promise<{ success: boolean; server_name: string; message?: string }> {
    return this.request('/config/remote-server-name', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  static getRemoteNameColumns(params: {
    server: string; database: string; schema_name: string; table: string;
    user: string; password: string; driver: string;
  }): Promise<{ success: boolean; count: number; message?: string }> {
    return this.request('/config/remote-name-columns', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  static createRecordPullSource(params: {
    server: string; database: string; schema_name: string; table: string;
    num_name_cols: number; name_data_cols_string: string;
    username?: string; password?: string;
  }): Promise<{ id: number }> {
    return this.request('/config/record-pull-sources', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  // Record Pull Groups
  static getRecordPullGroups(): Promise<RecordPullGroup[]> {
    return this.request<{ groups: RecordPullGroup[] }>('/config/record-pull-groups')
      .then(r => r.groups);
  }

  static createRecordPullGroup(params: {
    description: string;
    data_functions: string;
    num_recs_pull: string;
    source_id: number;
    freq_sec: number;
  }): Promise<{ id: number }> {
    return this.request('/config/record-pull-groups', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  // Record Pull Stations
  static getRecordPullStations(): Promise<RecordPullStation[]> {
    return this.request<{ stations: RecordPullStation[] }>('/config/record-pull-stations')
      .then(r => r.stations);
  }

  static createRecordPullStation(params: {
    group_id: number;
    station_id: string;
    enabled: boolean | null;
  }): Promise<{ id: number }> {
    return this.request('/config/record-pull-stations', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  // Record Pull Models
  static testRecordPullGroup(groupId: number, signal?: AbortSignal, debug = 1): Promise<SpDebugResult> {
    return this.request<SpDebugResult>(`/config/record-pull-groups/${groupId}/test?debug=${debug}`, {
      method: 'POST',
      signal,
    });
  }

  static createAgentJob(params: {
    job_name: string;
    group_id: number;
    freq_subday_type: number;
    freq_subday_interval: number;
    start_time_int: number;
    enabled: boolean;
  }): Promise<{ success: boolean; job_name: string }> {
    return this.request('/config/agent-jobs', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  static getAgentJobs(): Promise<SqlAgentJob[]> {
    return this.request<{ jobs: SqlAgentJob[] }>('/config/agent-jobs')
      .then(r => r.jobs);
  }

  static toggleAgentJob(jobName: string, enabled: boolean): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(
      `/config/agent-jobs/${encodeURIComponent(jobName)}/toggle`,
      { method: 'PATCH', body: JSON.stringify({ enabled }) }
    );
  }

  static getRecordPullModels(): Promise<RecordPullModel[]> {
    return this.request<{ models: RecordPullModel[] }>('/config/record-pull-models')
      .then(r => r.models);
  }

  static createRecordPullModel(params: {
    model: string;
    destination_id: number | null;
  }): Promise<{ id: number }> {
    return this.request('/config/record-pull-models', {
      method: 'POST', body: JSON.stringify(params),
    });
  }

  static executeQuickQuery(params: { station_ids: string[]; database: string }): Promise<SpDebugResult> {
    return this.request<SpDebugResult>('/query/quick', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  static queryAssistant(payload: { text: string; lang: string; context: string }): Promise<AssistantResponse> {
    return this.request<AssistantResponse>('/assistant/query', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  static runParseResults(top: number, statOp: number | null, debug: boolean): Promise<RunParseResult> {
    return this.request<RunParseResult>('/parse/run', {
      method: 'POST',
      body: JSON.stringify({ top, stat_op: statOp, debug }),
    });
  }

  // ── Trace Audit ──────────────────────────────────────────────────────────────

  static getTraceBufferTotals(): Promise<TraceBufferTotals> {
    return this.request<TraceBufferTotals>('/trace-audit/totals');
  }

  static getTraceabilityCount(): Promise<TraceabilityCount> {
    return this.request<TraceabilityCount>('/trace-audit/traceability-count');
  }

  static getTraceBufferByStation(): Promise<TraceBufferByStation[]> {
    return this.request<TraceBufferByStation[]>('/trace-audit/by-station');
  }

  static getTraceErrorCodeSummary(): Promise<TraceErrorCodeSummary[]> {
    return this.request<TraceErrorCodeSummary[]>('/trace-audit/error-codes');
  }

  static getTraceActiveErrors(stationOp: number): Promise<TraceActiveError[]> {
    return this.request<TraceActiveError[]>(`/trace-audit/active-errors/${stationOp}`);
  }

  static analyzeTraceMapping(recordId: number): Promise<TraceMappingAnalysis> {
    return this.request<TraceMappingAnalysis>('/trace-audit/analyze-mapping', {
      method: 'POST',
      body: JSON.stringify({ record_id: recordId }),
    });
  }

  static getTraceDataRaw(recordId: number): Promise<{ data: string }> {
    return this.request<{ data: string }>(`/trace-audit/data-raw/${recordId}`);
  }

  static getTraceErrorSamples(stationOp: number, errorCode: number): Promise<TraceErrorSample[]> {
    return this.request<TraceErrorSample[]>(`/trace-audit/error-samples/${stationOp}/${errorCode}`);
  }

  static runTraceAuditSql(sql: string): Promise<{ success: boolean; rows_affected: number }> {
    return this.request<{ success: boolean; rows_affected: number }>('/trace-audit/run-sql', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    });
  }

  static getTraceMappingForGroup(groupId: number): Promise<TraceMappingRow[]> {
    return this.request<TraceMappingRow[]>(`/trace-audit/mapping/${groupId}`);
  }

  static getTraceAuditGroups(): Promise<TraceAuditGroup[]> {
    return this.request<TraceAuditGroup[]>('/trace-audit/groups');
  }

  static getTraceNextPosition(groupId: number): Promise<{ next_position: number }> {
    return this.request<{ next_position: number }>(`/trace-audit/next-position/${groupId}`);
  }

  static getTraceBufferRecords(): Promise<TraceBufferRecord[]> {
    return this.request<TraceBufferRecord[]>('/trace-audit/buffer-records');
  }

  // Plant Users
  static getUsers(): Promise<PlantUser[]> {
    return this.request<PlantUser[]>('/users');
  }

  static createUser(user: Omit<PlantUser, 'id'>): Promise<PlantUser> {
    return this.request<PlantUser>('/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
  }

  static deleteUser(id: string): Promise<void> {
    return this.request<void>(`/users/${id}`, { method: 'DELETE' });
  }
}


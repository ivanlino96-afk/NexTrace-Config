import { DbConfig, DashboardMetrics, DashboardKpiMetrics, DashboardKpiSnapshotDiff, LineCell, AssemblyDef, LineGroup, LineOperation, AuditComparisonResult, WorkflowProject, WorkflowNode, WorkflowEdge, AreaFlowNode, AreaFlowNodeResponse, AreaFlowEdge, HierarchyPlant, HierarchyClient, HierarchyArea, RecordPullDestination, RecordPullSource, RecordPullGroup, RecordPullStation, RecordPullModel, SpDebugResult, SqlAgentJob, AssistantResponse, RunParseResult, TraceBufferTotals, TraceabilityCount, TraceBufferByStation, TraceActiveError, ErrorVariantDetail, TraceStationInfo, TraceMappingAnalysis, TraceErrorSample, TraceBufferDataSample, TraceMappingRow, TraceAuditGroup, TraceErrorCodeSummary, TraceBufferRecord, PlantUser, JobHistoryRecord, JobStepHistoryRecord, IndexFragmentationRecord, LookupFilter, LookupTableInfo, LookupQueryResult, SchemaVariant, GroupComponents, PendingCountByStation, ManualPullResult, SerialFlowResponse } from '../../domain/entities';
import { acquireAccessToken } from '../../config/msalInstance';

const API_BASE_URL = '/api/v1';

export class ApiService {
  private static async request<T>(path: string, options?: RequestInit): Promise<T> {
    const url = `${API_BASE_URL}${path}`;
    const token = await acquireAccessToken();
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options?.headers || {}),
      },
    });

    if (!response.ok) {
      let errorMessage = `HTTP error! status: ${response.status}`;
      try {
        const errorData = await response.json();
        const rawMsg = errorData.detail || errorData.message;
        errorMessage = typeof rawMsg === 'string' ? rawMsg : rawMsg ? JSON.stringify(rawMsg) : errorMessage;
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

  static submitDashboardKpiSnapshot(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff> {
    return this.request<DashboardKpiSnapshotDiff>('/dashboard/kpi-snapshot', {
      method: 'POST',
      body: JSON.stringify({
        dbName,
        cellsCount: metrics.cellsCount,
        groupsCount: metrics.groupsCount,
        machinesCount: metrics.machinesCount,
        activePct: metrics.activePct,
        mappedPct: metrics.mappedPct,
      }),
    });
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

  static getGroupComponents(groupId: number): Promise<GroupComponents> {
    return this.request<GroupComponents>(`/groups/${groupId}/components`);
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

  static updateStationFields(
    id: number,
    data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }
  ): Promise<LineOperation> {
    return this.request<LineOperation>(`/operations/${id}/fields`, {
      method: 'PATCH',
      body: JSON.stringify(data),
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

  static fetchSchemaVariants(db: string, stationId: string): Promise<SchemaVariant[]> {
    const params = new URLSearchParams({ db, station_id: stationId });
    return this.request<SchemaVariant[]>(`/mapping/schema-variants?${params.toString()}`);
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

  static createWorkflowProject(data: { name: string; cell_id: number; cell_name: string; area_id?: number | null; theme?: 'light' | 'dark' }): Promise<WorkflowProject> {
    return this.request<WorkflowProject>('/workflow/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  static getWorkflowModelNumbers(projectId: string, stationId: string): Promise<{ values: string[] }> {
    return this.request<{ values: string[] }>(
      `/workflow/model-numbers?project_id=${encodeURIComponent(projectId)}&station_id=${encodeURIComponent(stationId)}`
    );
  }

  static updateWorkflowProject(
    id: string,
    data: { nodes: WorkflowNode[]; edges: WorkflowEdge[]; name?: string; theme?: 'light' | 'dark' }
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

  static getSerialFlow(stationId: string, opts?: { sampleSize?: number; daysBack?: number }): Promise<SerialFlowResponse> {
    const params = new URLSearchParams();
    if (opts?.sampleSize) params.set('sample_size', String(opts.sampleSize));
    if (opts?.daysBack) params.set('days_back', String(opts.daysBack));
    const qs = params.toString();
    return this.request<SerialFlowResponse>(`/trace-audit/serial-flow/${encodeURIComponent(stationId)}${qs ? `?${qs}` : ''}`);
  }

  // Area Flow (flujo entre Workflow Projects, por Cliente)
  static getAreaFlow(clientId: number): Promise<{ nodes: AreaFlowNodeResponse[]; edges: AreaFlowEdge[] }> {
    return this.request<{ nodes: AreaFlowNodeResponse[]; edges: AreaFlowEdge[] }>(`/area-flow/${clientId}`);
  }

  static updateAreaFlow(
    clientId: number,
    data: { nodes: AreaFlowNode[]; edges: AreaFlowEdge[] }
  ): Promise<{ nodes: AreaFlowNodeResponse[]; edges: AreaFlowEdge[] }> {
    return this.request<{ nodes: AreaFlowNodeResponse[]; edges: AreaFlowEdge[] }>(`/area-flow/${clientId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // NHC Hierarchy — Plants
  static getHierarchyPlants(): Promise<HierarchyPlant[]> {
    return this.request<HierarchyPlant[]>('/nhc/plants');
  }

  static createHierarchyPlant(name: string): Promise<HierarchyPlant> {
    return this.request<HierarchyPlant>('/nhc/plants', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  }

  static updateHierarchyPlant(id: number, name: string): Promise<HierarchyPlant> {
    return this.request<HierarchyPlant>(`/nhc/plants/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    });
  }

  static deleteHierarchyPlant(id: number): Promise<void> {
    return this.request<void>(`/nhc/plants/${id}`, { method: 'DELETE' });
  }

  // NHC Hierarchy — Clients
  static getHierarchyClients(plantId?: number): Promise<HierarchyClient[]> {
    const query = plantId != null ? `?plant_id=${plantId}` : '';
    return this.request<HierarchyClient[]>(`/nhc/clients${query}`);
  }

  static createHierarchyClient(plantId: number, name: string): Promise<HierarchyClient> {
    return this.request<HierarchyClient>('/nhc/clients', {
      method: 'POST',
      body: JSON.stringify({ plant_id: plantId, name }),
    });
  }

  static updateHierarchyClient(id: number, name: string): Promise<HierarchyClient> {
    return this.request<HierarchyClient>(`/nhc/clients/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    });
  }

  static deleteHierarchyClient(id: number): Promise<void> {
    return this.request<void>(`/nhc/clients/${id}`, { method: 'DELETE' });
  }

  // NHC Hierarchy — Areas
  static getHierarchyAreas(clientId?: number): Promise<HierarchyArea[]> {
    const query = clientId != null ? `?client_id=${clientId}` : '';
    return this.request<HierarchyArea[]>(`/nhc/areas${query}`);
  }

  static createHierarchyArea(clientId: number, name: string, databaseName: string): Promise<HierarchyArea> {
    return this.request<HierarchyArea>('/nhc/areas', {
      method: 'POST',
      body: JSON.stringify({ client_id: clientId, name, database_name: databaseName }),
    });
  }

  static updateHierarchyArea(id: number, name: string, databaseName: string): Promise<HierarchyArea> {
    return this.request<HierarchyArea>(`/nhc/areas/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name, database_name: databaseName }),
    });
  }

  static deleteHierarchyArea(id: number): Promise<void> {
    return this.request<void>(`/nhc/areas/${id}`, { method: 'DELETE' });
  }

  // Record Pull Destinations
  static getNextraceServerName(): Promise<string> {
    return this.request<{ server_name: string }>('/config/nexttrace-server-name')
      .then(r => r.server_name);
  }

  static getRecordPullDestinations(): Promise<RecordPullDestination[]> {
    return this.request<{ destinations: RecordPullDestination[] }>('/config/record-pull-destinations')
      .then(r => r.destinations);
  }

  static createRecordPullDestination(params: {
    server: string; database: string; schema_name: string; table: string;
  }): Promise<{ id: number }> {
    return this.request('/config/record-pull-destinations', {
      method: 'POST', body: JSON.stringify(params),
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
    destination_id: number;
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

  static getRecordPullPendingCounts(groupId: number, signal?: AbortSignal): Promise<PendingCountByStation[]> {
    return this.request<{ columns: string[]; rows: Record<string, string | null>[] }>(
      `/config/record-pull-groups/${groupId}/pending-counts`,
      { signal },
    ).then(r => r.rows.map(row => ({
      StationID: row.StationID ?? '',
      Pending: Number(row.Pending ?? 0),
    })));
  }

  static runManualStationPull(groupId: number, stationId: string, fromRecId: number | null, signal?: AbortSignal, debug = 0): Promise<ManualPullResult> {
    return this.request<SpDebugResult>(`/config/record-pull-groups/${groupId}/manual-pull`, {
      method: 'POST',
      signal,
      body: JSON.stringify({ station_id: stationId, from_rec_id: fromRecId, debug }),
    }).then(r => {
      const row = r.result_sets[0]?.rows[0] ?? {};
      return {
        moved: Number(row.SuccessfulRecords ?? 0),
        lastRecId: row.Last_RecID_Processed != null ? Number(row.Last_RecID_Processed) : null,
        message: row.MSG ?? '',
        error: row.error === '1',
      };
    });
  }

  static commitRecordPullGroupCursor(groupId: number, lastRecId: number): Promise<{ group_id: number; last_rec_id: number }> {
    return this.request(`/config/record-pull-groups/${groupId}/cursor`, {
      method: 'PATCH',
      body: JSON.stringify({ last_rec_id: lastRecId }),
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

  static executeQuickQuery(params: { station_ids: string[]; database: string }, signal?: AbortSignal): Promise<SpDebugResult> {
    return this.request<SpDebugResult>('/query/quick', {
      method: 'POST',
      body: JSON.stringify(params),
      signal,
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

  static checkJobExists(dbName: string): Promise<{ exists: boolean; job_name: string }> {
    return this.request(`/trace-audit/job-exists?db_name=${encodeURIComponent(dbName)}`);
  }

  static getJobHistory(top = 200, dbName?: string): Promise<JobHistoryRecord[]> {
    const db = dbName ? `&db_name=${encodeURIComponent(dbName)}` : '';
    return this.request<JobHistoryRecord[]>(`/trace-audit/job-history?top=${top}${db}`);
  }

  static getJobStepHistory(top = 200, dbName?: string): Promise<JobStepHistoryRecord[]> {
    const db = dbName ? `&db_name=${encodeURIComponent(dbName)}` : '';
    return this.request<JobStepHistoryRecord[]>(`/trace-audit/job-history-steps?top=${top}${db}`);
  }

  static createJob(dbName: string): Promise<{ created: boolean; job_name: string }> {
    return this.request('/trace-audit/create-job', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ db_name: dbName }),
    });
  }

  static getIndexFragmentation(): Promise<IndexFragmentationRecord[]> {
    return this.request<IndexFragmentationRecord[]>('/trace-audit/index-fragmentation');
  }

  static rebuildIndex(tabla: string, indice: string): Promise<{ success: boolean; ddl: string }> {
    return this.request('/trace-audit/rebuild-index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tabla, indice }),
    });
  }

  static reorganizeIndex(tabla: string, indice: string): Promise<{ success: boolean; ddl: string }> {
    return this.request('/trace-audit/reorganize-index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tabla, indice }),
    });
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

  static getTraceErrorVariants(stationOp: number, errorCode: number): Promise<ErrorVariantDetail[]> {
    return this.request<ErrorVariantDetail[]>(`/trace-audit/error-variants/${stationOp}/${errorCode}`);
  }

  static validateErrorMessageVariant(
    stationOp: number,
    errorCode: number,
    message: string
  ): Promise<{ count: number; sample_ids: number[] }> {
    const params = new URLSearchParams({ message });
    return this.request<{ count: number; sample_ids: number[] }>(
      `/trace-audit/error-message-validate/${stationOp}/${errorCode}?${params.toString()}`
    );
  }

  static getTraceStationInfo(stationOp: number): Promise<TraceStationInfo[]> {
    return this.request<TraceStationInfo[]>(`/trace-audit/station-info/${stationOp}`);
  }

  static getTraceErrorSignature(stationOp: number, errorCode: number): Promise<Array<{
    signature_id: string | null;
    headers: string[];
    first_header: string | null;
    data_filter_sql: string | null;
  }>> {
    return this.request(`/trace-audit/error-signature/${stationOp}/${errorCode}`);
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

  static getTraceErrorSamples(stationOp: number, errorCode: number, dataFilterSql?: string | null): Promise<TraceErrorSample[]> {
    const qs = dataFilterSql ? `?data_filter_sql=${encodeURIComponent(dataFilterSql)}` : '';
    return this.request<TraceErrorSample[]>(`/trace-audit/error-samples/${stationOp}/${errorCode}${qs}`);
  }

  static getTraceBufferDataSamples(
    stationOp: number,
    errorCode: number,
    dataFilterSql?: string | null,
  ): Promise<TraceBufferDataSample[]> {
    const qs = dataFilterSql ? `?data_filter_sql=${encodeURIComponent(dataFilterSql)}` : '';
    return this.request<TraceBufferDataSample[]>(`/trace-audit/error-samples/${stationOp}/${errorCode}/data${qs}`);
  }

  static runTraceAuditSql(sql: string, signal?: AbortSignal): Promise<{ success: boolean; rows_affected: number }> {
    return this.request<{ success: boolean; rows_affected: number }>('/trace-audit/run-sql', {
      method: 'POST',
      body: JSON.stringify({ sql }),
      signal,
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

  static getTraceBufferRecords(top: number = 50000): Promise<TraceBufferRecord[]> {
    return this.request<TraceBufferRecord[]>(`/trace-audit/buffer-records?top=${top}`);
  }

  static validateEmptyTokens(params: {
    station_op: number;
    error_code: number;
    data_filter_sql?: string | null;
    trailing_comma_count: number;
  }): Promise<{ total_in_variant: number; records_with_pattern: number; all_match: boolean }> {
    return this.request('/trace-audit/validate-empty-tokens', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  static validateFix(params: {
    station_op: number;
    error_code: number;
    data_filter_sql?: string | null;
    pattern_sql?: string | null;
  }): Promise<{ total: number; matching_pattern: number | null; all_match: boolean }> {
    return this.request('/trace-audit/validate-fix', {
      method: 'POST',
      body: JSON.stringify(params),
    });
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

  // Lookup Tool
  static getLookupDatabases(): Promise<{ databases: string[]; current: string }> {
    return this.request<{ databases: string[]; current: string }>('/lookup/databases');
  }

  static getLookupTables(db: string): Promise<{ tables: LookupTableInfo[] }> {
    return this.request<{ tables: LookupTableInfo[] }>(`/lookup/tables?db=${encodeURIComponent(db)}`);
  }

  static getLookupDistinct(db: string, table: string, column: string, schema = 'dbo'): Promise<{ values: string[] }> {
    return this.request<{ values: string[] }>(
      `/lookup/distinct?db=${encodeURIComponent(db)}&table=${encodeURIComponent(table)}&column=${encodeURIComponent(column)}&schema=${encodeURIComponent(schema)}`
    );
  }

  static runLookupQuery(params: {
    db: string;
    table: string;
    schema_name?: string;
    filters: LookupFilter[];
    order_by?: string;
    order_dir?: 'ASC' | 'DESC';
    top?: number;
  }, signal?: AbortSignal): Promise<LookupQueryResult> {
    return this.request<LookupQueryResult>('/lookup/query', {
      method: 'POST',
      body: JSON.stringify(params),
      signal,
    });
  }

  static getBlockingSessions(signal?: AbortSignal): Promise<{ columns: string[]; rows: Record<string, string>[] }> {
    return this.request<{ columns: string[]; rows: Record<string, string>[] }>('/trace-audit/blocking-sessions', { signal });
  }

  static getSessionDetail(sessionId: number, signal?: AbortSignal): Promise<{
    session_info: { columns: string[]; rows: Record<string, string>[] };
    locks: { columns: string[]; rows: Record<string, string>[] };
  }> {
    return this.request(`/trace-audit/session-detail/${sessionId}`, { signal });
  }

  static getSpWho2(signal?: AbortSignal): Promise<{ columns: string[]; rows: Record<string, string>[] }> {
    return this.request<{ columns: string[]; rows: Record<string, string>[] }>('/trace-audit/sp-who2', { signal });
  }

  static killSession(sessionId: number): Promise<{ success: boolean; killed: number }> {
    return this.request<{ success: boolean; killed: number }>('/trace-audit/kill-session', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId }),
    });
  }
}


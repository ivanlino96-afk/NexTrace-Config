import { DbConfig, DashboardMetrics, DashboardKpiMetrics, DashboardKpiSnapshotDiff, StationReadyState, MappingAuditState, LineCell, AssemblyDef, LineGroup, LineOperation, AuditComparisonResult, WorkflowProject, WorkflowNode, WorkflowEdge, AreaFlowNode, AreaFlowNodeResponse, AreaFlowEdge, HierarchyPlant, HierarchyClient, HierarchyArea, RecordPullDestination, RecordPullSource, RecordPullGroup, RecordPullGroupUpdate, RecordPullGroupJobHistory, RecordPullGroupJobStatus, RecordPullStation, RecordPullModel, SpDebugResult, SqlAgentJob, AssistantResponse, RunParseResult, StationLiveStats, TraceBufferTotals, TraceabilityCount, TraceBufferByStation, TraceActiveError, ErrorVariantDetail, ErrorVariantProgressEvent, TraceStationInfo, TraceMappingAnalysis, TraceErrorSample, TraceBufferDataSample, TraceBufferFullRecord, TraceMappingRow, TraceAuditGroup, TraceErrorCodeSummary, TraceBufferRecord, PlantUser, AppRole, MyAccess, RoleAssignment, JobHistoryRecord, JobStepHistoryRecord, IndexFragmentationRecord, IndexHealthSnapshot, LookupFilter, LookupTableInfo, LookupQueryResult, SchemaVariant, GroupComponents, PendingCountByStation, ManualPullResult, SerialFlowResponse, MappedHeadersResponse, StructureTimelineResponse, StructureTimelineProgress, FixRecommendationRequest, FixRecommendation, FixAdvisorStatus, DrainProgressEvent, ActiveDrain, DrainDateRange } from '../../domain/entities';
import { acquireAccessToken } from '../../config/msalInstance';
import type { IndividualRecordPullJobCreated, IndividualRecordPullJobSetup, IndividualRecordPullSourceUpdate, IndividualRecordPullSourceUpdateResult, QueuedEmptyTokenRepairPage, ServerHealthSnapshot, ProcessMonitorSnapshot, ParseJobProgress, WizardAnalysisStatus, WizardErrorSummary } from '../../domain/entities';
import type { ZeroDataCleanupPreview, ZeroDataCleanupScope } from '../../domain/entities';
import type { EmptyHeaderBufferScope, EmptyHeaderBufferPage, TraceBufferDataScope } from '../../domain/entities';
import type { PlcBufferLayouts, PlcHeaderMarker } from '../../domain/plcHeaderEdit';

const API_BASE_URL = '/api/v1';
const DRAIN_POLL_MS = 3000;

class ConnectionFailure extends Error {}

class HttpFailure extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function waitForNextRequest(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export class ApiService {
  private static readonly drainStatusRequests = new Set<AbortController>();
  private static readonly drainStopRequests = new Map<string, Promise<{ ok: boolean }>>();

  static createProcessRunId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  static isConnectionFailure(error: unknown): boolean {
    return error instanceof TypeError
      || error instanceof ConnectionFailure
      || (error instanceof DOMException && error.name === 'NetworkError')
      || (typeof navigator !== 'undefined' && navigator.onLine === false);
  }

  static async retryConnection<T>(
    operation: () => Promise<T>,
    signal?: AbortSignal,
    onRetry?: (attempt: number) => void,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      try {
        const result = await operation();
        signal?.throwIfAborted();
        return result;
      } catch (error) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        if (!this.isConnectionFailure(error) || attempt >= 2) throw error;
        onRetry?.(attempt + 1);
        await waitForNextRequest(attempt === 0 ? 2000 : 5000, signal);
      }
    }
  }

  private static async readProcessStream<T extends { done?: boolean }>(
    response: Response, onProgress: (event: T) => void, firstEventOnly = false,
  ): Promise<T> {
    if (!response.body) throw new ConnectionFailure('Process stream is unavailable');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        let deadline: ReturnType<typeof setTimeout> | undefined;
        const inactivity = new Promise<never>((_, reject) => {
          deadline = setTimeout(() => reject(new ConnectionFailure('Process heartbeat was lost')), 15_000);
        });
        const { done, value } = await Promise.race([reader.read(), inactivity]).finally(() => clearTimeout(deadline));
        if (done) throw new ConnectionFailure('Process connection closed before completion');
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const event: T = JSON.parse(line.slice(6));
          onProgress(event);
          if (firstEventOnly || event.done) return event;
        }
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
  }

  private static async request<T>(path: string, options?: RequestInit & { timeoutMs?: number }): Promise<T> {
    const { timeoutMs, signal: callerSignal, ...fetchOptions } = options || {};
    const url = `${API_BASE_URL}${path}`;
    const token = await acquireAccessToken();
    callerSignal?.throwIfAborted();

    let signal = callerSignal;
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (timeoutMs) {
      const timeoutCtrl = new AbortController();
      timeoutId = setTimeout(() => { timedOut = true; timeoutCtrl.abort(); }, timeoutMs);
      callerSignal?.addEventListener('abort', () => timeoutCtrl.abort());
      signal = timeoutCtrl.signal;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        ...fetchOptions,
        signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(fetchOptions.headers || {}),
        },
      });
    } catch (err) {
      if (timedOut && timeoutMs) {
        throw new Error(`La solicitud superó el límite de ${timeoutMs / 1000} segundos. Intenta de nuevo.`);
      }
      throw err;
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    }

    if (!response.ok) {
      let errorMessage = `HTTP error! status: ${response.status}`;
      try {
        const errorData = await response.json();
        const rawMsg = errorData.detail || errorData.message;
        errorMessage = typeof rawMsg === 'string' ? rawMsg : rawMsg ? JSON.stringify(rawMsg) : errorMessage;
      } catch {
        // use default
      }
      if ([502, 503, 504].includes(response.status)) throw new ConnectionFailure(errorMessage);
      throw new HttpFailure(response.status, errorMessage);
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

  static getStationReadyState(dbName: string): Promise<StationReadyState> {
    return this.request<StationReadyState>(`/dashboard/station-ready?dbName=${encodeURIComponent(dbName)}`);
  }

  static setStationReady(dbName: string, operationId: number, ready: boolean): Promise<StationReadyState> {
    return this.request<StationReadyState>('/dashboard/station-ready', {
      method: 'POST',
      body: JSON.stringify({ dbName, operationId, ready }),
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

  static updateAssembly(id: number, assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return this.request<AssemblyDef>(`/assemblies/${id}`, {
      method: 'PUT',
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

  static updateGroupAssembly(groupId: number, assemblyName: string): Promise<LineGroup> {
    return this.request<LineGroup>(`/groups/${groupId}/assembly`, {
      method: 'PATCH',
      body: JSON.stringify({ assembly_name: assemblyName }),
    });
  }

  static updateGroupAsmFlag(groupId: number, value: number): Promise<LineGroup> {
    return this.request<LineGroup>(`/groups/${groupId}/asm-flag`, {
      method: 'PATCH',
      body: JSON.stringify({ is_asm_op_or_ftc: value }),
    });
  }

  // Database Connection Config
  static getDbConfig(): Promise<DbConfig> {
    return this.request<DbConfig>('/config');
  }

  static getServerHealth(signal: AbortSignal): Promise<ServerHealthSnapshot> {
    return this.request<ServerHealthSnapshot>('/config/server-health', { signal, cache: 'no-store' });
  }

  static saveDbConfig(config: DbConfig): Promise<void> {
    return this.request<void>('/config', {
      method: 'POST',
      body: JSON.stringify(config),
      timeoutMs: 15000,
    });
  }

  static switchSite(siteId: string): Promise<DbConfig> {
    return this.request<DbConfig>('/config/switch-site', {
      method: 'POST',
      body: JSON.stringify({ siteId }),
      timeoutMs: 30000,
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

  static updateMappingRowName(rowId: number, displayName: string, targetDb: string): Promise<{ status: string }> {
    const params = new URLSearchParams({ target_db: targetDb });
    return this.request(`/mapping/update-row/${rowId}?${params}`, {
      method: 'PUT',
      body: JSON.stringify({ display_name: displayName }),
    });
  }

  static deleteMappingRow(rowId: number, targetDb: string): Promise<{ status: string }> {
    const params = new URLSearchParams({ target_db: targetDb });
    return this.request(`/mapping/delete-row/${rowId}?${params}`, { method: 'DELETE' });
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

  static getMappedHeaders(stationOp: number, dbName?: string, signal?: AbortSignal): Promise<MappedHeadersResponse> {
    const params = new URLSearchParams();
    if (dbName) params.set('dbName', dbName);
    return this.request<MappedHeadersResponse>(`/trace-audit/mapped-headers/${stationOp}?${params}`, { signal, cache: 'no-store' });
  }

  static getStructureTimeline(stationOp: number, dbName?: string, signal?: AbortSignal, onRetry?: (attempt: number) => void, runId = ApiService.createProcessRunId()): Promise<StructureTimelineResponse> {
    const params = new URLSearchParams({ run_id: runId });
    if (dbName) params.set('dbName', dbName);
    return this.retryConnection(
      () => this.request<StructureTimelineResponse>(`/trace-audit/structure-timeline/${stationOp}?${params}`, { signal }),
      signal,
      onRetry,
    );
  }

  static getStructureTimelineProgress(stationOp: number, runId: string, dbName?: string, signal?: AbortSignal): Promise<StructureTimelineProgress> {
    const params = new URLSearchParams({ run_id: runId });
    if (dbName) params.set('dbName', dbName);
    return this.request<StructureTimelineProgress>(`/trace-audit/structure-timeline/${stationOp}/progress?${params}`, { signal });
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

  static getRecordPullDestinations(signal?: AbortSignal): Promise<RecordPullDestination[]> {
    return this.request<{ destinations: RecordPullDestination[] }>('/config/record-pull-destinations', { signal, cache: 'no-store' })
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
  static getRecordPullSources(signal?: AbortSignal): Promise<RecordPullSource[]> {
    return this.request<{ sources: RecordPullSource[] }>('/config/record-pull-sources', { signal, cache: 'no-store' })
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
  static getRecordPullGroups(signal?: AbortSignal): Promise<RecordPullGroup[]> {
    return this.request<{ groups: RecordPullGroup[] }>('/config/record-pull-groups', { signal, cache: 'no-store' })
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

  static deleteRecordPullGroup(id: number): Promise<void> {
    return this.request<void>(`/config/record-pull-groups/${id}`, { method: 'DELETE' });
  }

  // Record Pull Stations
  static getRecordPullStations(signal?: AbortSignal): Promise<RecordPullStation[]> {
    return this.request<{ stations: RecordPullStation[] }>('/config/record-pull-stations', { signal, cache: 'no-store' })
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

  static deleteRecordPullStation(id: number): Promise<void> {
    return this.request<void>(`/config/record-pull-stations/${id}`, { method: 'DELETE' });
  }

  // Record Pull Models
  static testRecordPullGroup(groupId: number, signal?: AbortSignal, debug = 1): Promise<SpDebugResult> {
    return this.request<SpDebugResult>(`/config/record-pull-groups/${groupId}/test?debug=${debug}`, {
      method: 'POST',
      signal,
    });
  }

  static getRecordPullPendingCounts(groupId: number, signal?: AbortSignal, includeTotal = false): Promise<PendingCountByStation[]> {
    const query = includeTotal ? '?include_total=true' : '';
    return this.request<{ columns: string[]; rows: Record<string, string | null>[] }>(
      `/config/record-pull-groups/${groupId}/pending-counts${query}`,
      { signal },
    ).then(r => r.rows.map(row => ({
      StationID: row.StationID ?? '',
      Pending: Number(row.Pending ?? 0),
      Total: row.Total == null ? undefined : Number(row.Total),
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

  static updateRecordPullGroup(groupId: number, payload: RecordPullGroupUpdate): Promise<RecordPullGroup> {
    return this.request(`/config/record-pull-groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  static updateIndividualRecordPullSource(groupId: number, payload: IndividualRecordPullSourceUpdate): Promise<IndividualRecordPullSourceUpdateResult> {
    return this.request(`/config/record-pull-groups/${groupId}/individual-source`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  static getRecordPullGroupJobHistory(groupId: number, top: number = 5): Promise<RecordPullGroupJobHistory> {
    return this.request(`/config/record-pull-groups/${groupId}/job-history?top=${top}`);
  }

  static getRecordPullGroupsJobStatus(signal?: AbortSignal): Promise<Record<string, RecordPullGroupJobStatus>> {
    return this.request<{ groups: Record<string, RecordPullGroupJobStatus> }>('/config/record-pull-groups/job-status', { signal, cache: 'no-store' })
      .then(r => r.groups);
  }

  static createIndividualRecordPullJob(setup: IndividualRecordPullJobSetup): Promise<IndividualRecordPullJobCreated> {
    return this.request('/config/record-pull-groups/individual-job', {
      method: 'POST',
      body: JSON.stringify(setup),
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

  static async getProcessMonitor(includeHistory: boolean, signal: AbortSignal): Promise<ProcessMonitorSnapshot> {
    try {
      return await this.request(`/config/process-monitor?include_history=${includeHistory}`, { signal, cache: 'no-store', timeoutMs: 10_000 });
    } catch (error) {
      if (!(error instanceof HttpFailure) || error.status !== 404) throw error;

      const { groups } = await this.request<{ groups: Record<string, RecordPullGroupJobStatus> }>(
        '/config/record-pull-groups/job-status', { signal, cache: 'no-store', timeoutMs: 10_000 }
      );
      const names = new Set(Object.values(groups).filter(job => job.running).map(job => job.job_name));
      return {
        mode: 'sqlserver',
        record_pull_jobs_only: true,
        active_jobs: [...names].sort().map(name => ({ id: name, name, started_at: null })),
        record_pull: null,
      };
    }
  }

  static getAgentJobs(): Promise<SqlAgentJob[]> {
    return this.request<{ jobs: SqlAgentJob[] }>('/config/agent-jobs')
      .then(r => r.jobs);
  }

  static toggleAgentJob(jobName: string, enabled: boolean): Promise<{ success: boolean } & RecordPullGroupJobStatus> {
    return this.request<{ success: boolean } & RecordPullGroupJobStatus>(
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

  static async drainStation(
    stationOp: number,
    dbName: string,
    runId: string,
    onProgress: (ev: DrainProgressEvent) => void,
    chunkSize = 500,
    signal?: AbortSignal,
    dateRange?: DrainDateRange,
    onRetry?: (attempt: number) => void,
    queue = false,
    recover = false,
    reconnect = false,
    retryId?: string,
  ): Promise<DrainProgressEvent> {
    return this.retryConnection(
      () => this.drainStationOnce(stationOp, dbName, runId, onProgress, chunkSize, signal, dateRange, queue, recover, reconnect, retryId),
      signal,
      onRetry,
    );
  }

  private static async drainStationOnce(
    stationOp: number,
    dbName: string,
    runId: string,
    onProgress: (ev: DrainProgressEvent) => void,
    chunkSize: number,
    signal?: AbortSignal,
    dateRange?: DrainDateRange,
    queue = false,
    recover = false,
    reconnect = false,
    retryId?: string,
  ): Promise<DrainProgressEvent> {
    const params = new URLSearchParams({
      station_op: String(stationOp),
      run_id: runId,
      db_name: dbName,
      chunk_size: String(chunkSize),
      snapshot: 'true',
    });
    if (dateRange) {
      params.set('date_from', dateRange.from);
      params.set('date_to', dateRange.to);
    }
    if (queue) params.set('queue', 'true');
    if (recover) params.set('recover', 'true');
    if (reconnect) params.set('reconnect', 'true');
    if (retryId) params.set('retry_id', retryId);
    while (true) {
      signal?.throwIfAborted();
      if (this.drainStopRequests.size > 0) {
        await waitForNextRequest(DRAIN_POLL_MS, signal);
        continue;
      }
      const token = await acquireAccessToken();
      if (this.drainStopRequests.size > 0) continue;

      const deadline = AbortSignal.timeout(5000);
      const statusRequest = new AbortController();
      this.drainStatusRequests.add(statusRequest);
      const requestSignal = AbortSignal.any(signal
        ? [signal, deadline, statusRequest.signal]
        : [deadline, statusRequest.signal]);
      let legacyStream = false;
      try {
        const response = await fetch(`${API_BASE_URL}/parse/drain-station?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: requestSignal,
          cache: 'no-store',
        });
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          const msg = data?.detail || data?.message || `HTTP error! status: ${response.status}`;
          if ([502, 503, 504].includes(response.status)) throw new ConnectionFailure(msg);
          throw new Error(msg);
        }
        legacyStream = response.headers.get('content-type')?.includes('text/event-stream') ?? false;
        // Older backends keep running after the client closes the stream.
        const event = legacyStream
          ? await this.readProcessStream<DrainProgressEvent>(response, () => {}, true)
          : await response.json() as DrainProgressEvent;
        onProgress(event);
        if (event.done) return event;
      } catch (error) {
        signal?.throwIfAborted();
        if (!statusRequest.signal.aborted) {
          if (!deadline.aborted) throw error;
          if (!legacyStream) throw new ConnectionFailure('Drain status request timed out.');
        }
      } finally {
        this.drainStatusRequests.delete(statusRequest);
      }
      await waitForNextRequest(DRAIN_POLL_MS, signal);
    }
  }

  static cancelDrainStation(runId: string): Promise<{ ok: boolean }> {
    const existing = this.drainStopRequests.get(runId);
    if (existing) return existing;

    const request = this.request<{ ok: boolean }>('/parse/drain-station/cancel', {
      method: 'POST',
      body: JSON.stringify({ run_id: runId }),
      timeoutMs: 10_000,
    }).finally(() => this.drainStopRequests.delete(runId));
    this.drainStopRequests.set(runId, request);

    // Older backends hold HTTP/1.1 connections open while sending progress.
    for (const statusRequest of this.drainStatusRequests) statusRequest.abort();
    return request;
  }

  static pauseDrainStation(runId: string): Promise<{ ok: boolean }> {
    return this.request('/parse/drain-station/pause', {
      method: 'POST',
      body: JSON.stringify({ run_id: runId }),
      timeoutMs: 10_000,
    });
  }

  static setAuditProcessPaused(runId: string, paused: boolean): Promise<{ ok: boolean }> {
    return this.request('/trace-audit/process-pause', {
      method: 'POST',
      body: JSON.stringify({ run_id: runId, paused }),
      timeoutMs: 10_000,
    });
  }

  static discardDrainRecovery(runId: string): Promise<{ ok: boolean }> {
    return this.request('/parse/drain-station/discard-recovery', {
      method: 'POST', body: JSON.stringify({ run_id: runId }),
    });
  }

  static forceKillDrainStation(runId: string): Promise<{ ok: boolean; kill_sent?: boolean }> {
    return this.request('/parse/drain-station/force-kill', {
      method: 'POST',
      body: JSON.stringify({ run_id: runId }),
      timeoutMs: 20_000,
    });
  }

  static getActiveDrains(signal?: AbortSignal): Promise<ActiveDrain[]> {
    return this.request<{ drains: ActiveDrain[] }>('/parse/active-drains', { signal, cache: 'no-store' })
      .then(r => r.drains);
  }

  static getStationLiveStats(stationOp: number, dbName?: string, dateRange?: DrainDateRange): Promise<StationLiveStats> {
    const params = new URLSearchParams();
    if (dbName) params.set('db_name', dbName);
    if (dateRange) {
      params.set('date_from', dateRange.from);
      params.set('date_to', dateRange.to);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<StationLiveStats>(`/parse/station-live-stats/${stationOp}${qs}`);
  }

  // ── Trace Audit ──────────────────────────────────────────────────────────────

  static getTraceBufferTotals(): Promise<TraceBufferTotals> {
    return this.request<TraceBufferTotals>('/trace-audit/totals');
  }

  static getTraceabilityCount(): Promise<TraceabilityCount> {
    return this.request<TraceabilityCount>('/trace-audit/traceability-count');
  }

  static checkJobExists(dbName: string, signal?: AbortSignal): Promise<{ exists: boolean; job_name: string }> {
    return this.request(`/trace-audit/job-exists?db_name=${encodeURIComponent(dbName)}`, { signal });
  }

  static getJobHistory(top = 200, dbName?: string, signal?: AbortSignal): Promise<JobHistoryRecord[]> {
    const db = dbName ? `&db_name=${encodeURIComponent(dbName)}` : '';
    return this.request<JobHistoryRecord[]>(`/trace-audit/job-history?top=${top}${db}`, { signal });
  }

  static getParseJobProgress(dbName: string, signal: AbortSignal): Promise<ParseJobProgress> {
    return this.request(`/trace-audit/parse-job-progress?db_name=${encodeURIComponent(dbName)}`, {
      signal,
      cache: 'no-store',
    });
  }

  static getJobStepHistory(top = 200, dbName?: string, signal?: AbortSignal): Promise<JobStepHistoryRecord[]> {
    const db = dbName ? `&db_name=${encodeURIComponent(dbName)}` : '';
    return this.request<JobStepHistoryRecord[]>(`/trace-audit/job-history-steps?top=${top}${db}`, { signal, cache: 'no-store' });
  }

  static createJob(dbName: string): Promise<{ created: boolean; job_name: string }> {
    return this.request('/trace-audit/create-job', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ db_name: dbName }),
    });
  }

  static getIndexFragmentation(dbName: string, signal?: AbortSignal): Promise<IndexFragmentationRecord[]> {
    const db = encodeURIComponent(dbName);
    return this.request<IndexFragmentationRecord[]>(`/trace-audit/index-fragmentation?db_name=${db}`, { signal, cache: 'no-store' });
  }

  static createIndexMaintenanceJob(params: {
    tabla: string;
    indice: string;
    hour: number;
    minute: number;
    enabled: boolean;
  }): Promise<{ success: boolean; job_name: string }> {
    return this.request('/trace-audit/create-index-maintenance-job', {
      method: 'POST',
      body: JSON.stringify(params),
    });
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

  static getIndexHealthAlerts(): Promise<IndexHealthSnapshot> {
    return this.request<IndexHealthSnapshot>('/trace-audit/index-health/alerts');
  }

  // ── Fix Advisor Agent ───────────────────────────────────────────────────────

  static getFixRecommendation(req: FixRecommendationRequest, signal?: AbortSignal): Promise<FixRecommendation> {
    return this.request<{
      code: number;
      variant: string | null;
      summary: string;
      steps: string[];
      suggested_sql: string | null;
      confidence_source: 'catalog' | 'llm' | 'unavailable';
    }>('/fix-advisor/recommend', {
      method: 'POST',
      body: JSON.stringify({
        code: req.code,
        variant: req.variant,
        station_op: req.stationOp,
        raw_context: req.rawContext,
        db_name: req.dbName,
      }),
      signal,
    }).then((res) => ({
      code: res.code,
      variant: res.variant,
      summary: res.summary,
      steps: res.steps,
      suggestedSql: res.suggested_sql,
      confidenceSource: res.confidence_source,
    }));
  }

  static recordFixSuccess(code: number, variant: string | null): Promise<{ recorded: boolean }> {
    return this.request('/fix-advisor/record-success', {
      method: 'POST',
      body: JSON.stringify({ code, variant }),
    });
  }

  static getFixAdvisorStatus(signal?: AbortSignal): Promise<FixAdvisorStatus> {
    return this.request<{ llm_available: boolean }>('/fix-advisor/status', { signal })
      .then((res) => ({ llmAvailable: res.llm_available }));
  }

  static getTraceBufferByStation(): Promise<TraceBufferByStation[]> {
    return this.request<TraceBufferByStation[]>('/trace-audit/by-station');
  }

  static getTraceBufferByStationForDb(dbName: string): Promise<TraceBufferByStation[]> {
    return this.request<TraceBufferByStation[]>(`/trace-audit/by-station?dbName=${encodeURIComponent(dbName)}`);
  }

  static getMappingAuditState(dbName: string): Promise<MappingAuditState> {
    return this.request<MappingAuditState>(`/trace-audit/mapping-audit-ready?dbName=${encodeURIComponent(dbName)}`);
  }

  static setMappingAuditReady(dbName: string, stationKey: string, mapped: boolean): Promise<MappingAuditState> {
    return this.request<MappingAuditState>('/trace-audit/mapping-audit-ready', {
      method: 'POST',
      body: JSON.stringify({ dbName, stationKey, mapped }),
    });
  }

  static getTraceErrorCodeSummary(): Promise<TraceErrorCodeSummary[]> {
    return this.request<TraceErrorCodeSummary[]>('/trace-audit/error-codes');
  }

  static getTraceActiveErrors(stationOp: number): Promise<TraceActiveError[]> {
    return this.request<TraceActiveError[]>(`/trace-audit/active-errors/${stationOp}`);
  }

  static getWizardErrorSummary(stationOp: number, dbName: string, signal: AbortSignal): Promise<WizardErrorSummary[]> {
    const params = new URLSearchParams({ dbName });
    return this.request(`/trace-audit/wizard-analysis/${stationOp}/summary?${params}`, { signal, cache: 'no-store' });
  }

  static async watchWizardAnalysis(
    stationOp: number, errorCode: number, dbName: string, runId: string,
    onStatus: (status: WizardAnalysisStatus) => void, signal: AbortSignal,
  ): Promise<void> {
    let progress: WizardAnalysisStatus['progress'] = {};
    const scope = { error_code: errorCode, completed_codes: 0, total_codes: 1 };
    try {
      const variants = await this.streamErrorVariants(
        stationOp, errorCode, event => {
          if (event.done || event.error) return;
          progress = event;
          onStatus({ ...scope, state: 'running', progress, error: null });
        }, signal, undefined, runId, dbName,
      );
      onStatus({ ...scope, state: 'done', completed_codes: 1, progress, error: null, results: { [errorCode]: variants } });
    } catch (error) {
      if (signal.aborted || this.isConnectionFailure(error)) throw error;
      const message = error instanceof Error ? error.message : 'Analysis failed';
      onStatus({ ...scope, state: 'error', progress, error: message });
    }
  }

  static getTraceErrorVariants(stationOp: number, errorCode: number): Promise<ErrorVariantDetail[]> {
    return this.request<ErrorVariantDetail[]>(`/trace-audit/error-variants/${stationOp}/${errorCode}`);
  }

  static async streamErrorVariants(
    stationOp: number,
    errorCode: number,
    onProgress: (ev: ErrorVariantProgressEvent) => void,
    signal?: AbortSignal,
    onRetry?: (attempt: number) => void,
    runId = ApiService.createProcessRunId(),
    dbName?: string,
  ): Promise<ErrorVariantDetail[]> {
    return this.retryConnection(
      () => this.streamErrorVariantsOnce(stationOp, errorCode, runId, onProgress, signal, dbName),
      signal,
      onRetry,
    );
  }

  private static async streamErrorVariantsOnce(
    stationOp: number,
    errorCode: number,
    runId: string,
    onProgress: (ev: ErrorVariantProgressEvent) => void,
    signal?: AbortSignal,
    dbName?: string,
  ): Promise<ErrorVariantDetail[]> {
    const token = await acquireAccessToken();
    const params = new URLSearchParams({ run_id: runId });
    if (dbName) params.set('dbName', dbName);
    const response = await fetch(`${API_BASE_URL}/trace-audit/error-variants-stream/${stationOp}/${errorCode}?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    if (!response.ok) {
      const message = `HTTP error! status: ${response.status}`;
      if ([502, 503, 504].includes(response.status)) throw new ConnectionFailure(message);
      throw new Error(message);
    }

    const final = await this.readProcessStream(response, onProgress);
    if (final.error) {
      if (final.retryable) throw new ConnectionFailure(final.error);
      throw new Error(final.error);
    }
    return final.result ?? [];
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

  static getTraceErrorSignature(stationOp: number, errorCode: number, signal?: AbortSignal): Promise<Array<{
    signature_id: string | null;
    headers: string[];
    first_header: string | null;
    data_filter_sql: string | null;
  }>> {
    return this.request(`/trace-audit/error-signature/${stationOp}/${errorCode}`, { signal });
  }

  static async analyzeTraceMapping(recordId: number, signal?: AbortSignal, dbName?: string): Promise<TraceMappingAnalysis> {
    const result = await this.request<Omit<TraceMappingAnalysis, 'station_op'> & { station_op: number | string | null }>('/trace-audit/analyze-mapping', {
      method: 'POST',
      body: JSON.stringify({ record_id: recordId, db_name: dbName }),
      signal,
      timeoutMs: 25000,
    });
    // _TA_CreateMapping returns StationOP as varchar, while the wizard selects a numeric OP.
    const rawStationOp = result.station_op;
    const stationOp = rawStationOp == null || String(rawStationOp).trim() === '' ? null : Number(rawStationOp);
    if (stationOp !== null && !Number.isSafeInteger(stationOp)) {
      throw new Error('Mapping analysis returned an invalid StationOP.');
    }
    return { ...result, station_op: stationOp };
  }

  static getTraceDataRaw(recordId: number, signal?: AbortSignal, dbName?: string, includeScope = false): Promise<{
    data: string; found: boolean; scope?: TraceBufferDataScope;
  }> {
    const params = new URLSearchParams();
    if (dbName) params.set('db_name', dbName);
    if (includeScope) params.set('include_scope', 'true');
    const query = params.size ? `?${params}` : '';
    return this.request(`/trace-audit/data-raw/${recordId}${query}`, { signal });
  }

  static getBufferRecordFull(recordId: number, signal?: AbortSignal): Promise<TraceBufferFullRecord> {
    return this.request<TraceBufferFullRecord>(`/trace-audit/buffer-record/${recordId}`, { signal });
  }

  static getTraceErrorSamples(stationOp: number, errorCode: number, dataFilterSql?: string | null): Promise<TraceErrorSample[]> {
    return this.request<TraceErrorSample[]>('/trace-audit/error-samples', {
      method: 'POST',
      body: JSON.stringify({ station_op: stationOp, error_code: errorCode, data_filter_sql: dataFilterSql ?? null }),
    });
  }

  static getTraceBufferDataSamples(
    stationOp: number,
    errorCode: number,
    dataFilterSql?: string | null,
    signal?: AbortSignal,
    dbName?: string,
  ): Promise<TraceBufferDataSample[]> {
    return this.request<TraceBufferDataSample[]>('/trace-audit/error-samples-data', {
      method: 'POST',
      body: JSON.stringify({ station_op: stationOp, error_code: errorCode, data_filter_sql: dataFilterSql ?? null, db_name: dbName }),
      signal,
    });
  }

  static runTraceAuditSql(sql: string, signal?: AbortSignal): Promise<{ success: boolean; rows_affected: number }> {
    return this.request<{ success: boolean; rows_affected: number }>('/trace-audit/run-sql', {
      method: 'POST',
      body: JSON.stringify({ sql }),
      signal,
    });
  }

  static previewQueuedEmptyTokenRepairPage(
    stationOp: number, dbName: string, afterId: number, throughId: number | null, signal: AbortSignal,
  ): Promise<QueuedEmptyTokenRepairPage> {
    const query = new URLSearchParams({ db_name: dbName, after_id: String(afterId) });
    if (throughId !== null) query.set('through_id', String(throughId));
    return this.retryConnection(
      () => this.request(`/trace-audit/queued-empty-token-repair/${stationOp}?${query}`, { signal, timeoutMs: 55_000 }),
      signal,
    );
  }

  static scanEmptyHeaderBufferPage(
    stationOp: number, dbName: string, scope: EmptyHeaderBufferScope,
    afterId: number, throughId: number | null, signal: AbortSignal,
  ): Promise<EmptyHeaderBufferPage> {
    return this.retryConnection(() => this.request(`/trace-audit/empty-header-buffer-scan/${stationOp}`, {
      method: 'POST',
      body: JSON.stringify({ db_name: dbName, scope, after_id: afterId, through_id: throughId }),
      signal, timeoutMs: 55_000,
    }), signal);
  }

  static stationHeaderSamples(stationOp: number, stationId: string, dbName: string, signal: AbortSignal) {
    const query = new URLSearchParams({ db_name: dbName, station_id: stationId });
    return this.request<import('../../domain/entities').StationHeaderSample[]>(
      `/trace-audit/plc-header-samples/${stationOp}?${query}`, { signal, timeoutMs: 110_000, cache: 'no-store' },
    );
  }

  static async previewZeroDataCleanup(scope: ZeroDataCleanupScope, signal: AbortSignal): Promise<ZeroDataCleanupPreview | null> {
    const query = new URLSearchParams({ db_name: scope.dbName });
    if (scope.selection) {
      query.set('station_id', scope.selection.stationId);
      query.set('oldest_id', String(scope.selection.oldestId));
      query.set('latest_id', String(scope.selection.latestId));
    }
    try {
      return await this.request<ZeroDataCleanupPreview>(
        `/trace-audit/zero-data-cleanup/${scope.stationOp}?${query}`, { signal, timeoutMs: 110_000, cache: 'no-store' },
      );
    } catch (error) {
      if (error instanceof HttpFailure && error.status === 404 && error.message === 'Not Found') return null;
      throw error;
    }
  }

  static async scanPlcBufferLayouts(stationOp: number, dbName: string, marker: PlcHeaderMarker, signal: AbortSignal): Promise<PlcBufferLayouts | null> {
    const query = new URLSearchParams({ db_name: dbName, station_id: marker.stationId, marker: marker.token });
    try {
      return await this.request<PlcBufferLayouts>(
        `/trace-audit/plc-buffer-layouts/${stationOp}?${query}`, { signal, timeoutMs: 115_000, cache: 'no-store' },
      );
    } catch (error) {
      if (error instanceof HttpFailure && error.status === 404 && error.message === 'Not Found') return null;
      throw error;
    }
  }

  static previewPlcHeaderRepair(stationOp: number, sampleId: number, dbName: string, signal: AbortSignal, verifyBuffer = false) {
    const query = new URLSearchParams({ db_name: dbName });
    if (verifyBuffer) query.set('verify_buffer', 'true');
    return this.request<import('../../domain/entities').PlcHeaderPreview>(
      `/trace-audit/plc-header-repair/${stationOp}/${sampleId}?${query}`, { signal, timeoutMs: 110_000, cache: 'no-store' },
    );
  }

  static getTraceMappingForGroup(groupId: number, targetDb: string, signal?: AbortSignal): Promise<TraceMappingRow[]> {
    return this.request<TraceMappingRow[]>(`/trace-audit/mapping/${groupId}?target_db=${encodeURIComponent(targetDb)}`, { signal });
  }

  static getTraceAuditGroups(): Promise<TraceAuditGroup[]> {
    return this.request<TraceAuditGroup[]>('/trace-audit/groups');
  }

  static getTraceNextPosition(groupId: number, signal?: AbortSignal): Promise<{ next_position: number }> {
    return this.request<{ next_position: number }>(`/trace-audit/next-position/${groupId}`, { signal });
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
    db_name?: string;
    data_filter_sql?: string | null;
    pattern_sql?: string | null;
  }, signal?: AbortSignal): Promise<{ total: number; matching_pattern: number | null; all_match: boolean }> {
    return this.request('/trace-audit/validate-fix', {
      method: 'POST',
      body: JSON.stringify(params),
      signal,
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

  // Access control (roles per SSO email)
  static getMyAccess(): Promise<MyAccess> {
    return this.request<MyAccess>('/access/me');
  }

  static getRoleAssignments(): Promise<RoleAssignment[]> {
    return this.request<RoleAssignment[]>('/access/users');
  }

  static assignRole(email: string, role: AppRole): Promise<RoleAssignment> {
    return this.request<RoleAssignment>('/access/users', {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
  }

  static revokeRole(email: string): Promise<void> {
    return this.request<void>(`/access/users?email=${encodeURIComponent(email)}`, { method: 'DELETE' });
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


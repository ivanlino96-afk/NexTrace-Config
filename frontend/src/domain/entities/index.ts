export interface LineCell {
  ID: number;
  NAME: string;
}

export interface AssemblyDef {
  id: number;
  Name: string;
  Description: string;
  Parent: string | null;
  MainSerial: number; // 0 or 1
  SerialLength: number | null;
}

export interface LineGroup {
  id: number;
  id_CELL: number;
  OP: number; // Must follow: OP % 5 === 0
  Description: string;
  AssemblyName: string; // Foreign key referencing AssemblyDef.Name
  isAsmOP_or_FTC: number; // 0 or 1
  Force_UTT_Check: number; // 0 or 1
  Force_EmptySerials: number; // 0 or 1
  PLC_PassValue: string;
}

export interface LineOperation {
  ID: number;
  id_GROUP: number;
  StationOP: number; // Copied from LineGroup.OP
  StationID: string; // e.g. SD802524X02
  StationName: string;
  Deleted: number; // 0 or 1
  Complex_FTQ: number; // 0 or 1
  FTQ_DATA_Result: number | null; // 0, 1, or null
  FTQ_DATA_UTT: number | null; // 0, 1, or null
  DoNotMove: number; // 0 or 1
}

export interface GroupComponentItem {
  Name: string;
  Description: string | null;
}

export interface GroupComponents {
  lot_components: GroupComponentItem[];
  assembled_components: GroupComponentItem[];
}

export interface DbConfig {
  host: string;
  port: string;
  database: string;
  user: string;
  pass: string;
  driver: string;
  status: 'connected' | 'disconnected' | 'testing';
  isSimulation: boolean;
  availableDatabases: string;
  sites?: SiteInfo[];
}

export interface SiteInfo {
  id: string;
  name: string;
  databases: string;
  active: boolean;
}

export interface ServerCpuSample {
  sampled_at: string;
  host_percent: number;
  sql_percent: number;
}

export interface ServerMemory {
  total_kb: number;
  available_kb: number;
  sql_used_kb: number;
  sql_memory_low: boolean;
  grants_pending: number | null;
}

export interface DatabaseVolume {
  mount: string;
  total_bytes: number;
  available_bytes: number;
}

export interface DatabaseIoFile {
  file_id: number;
  kind: 'data' | 'log';
  reads: number;
  read_stall_ms: number;
  writes: number;
  write_stall_ms: number;
}

export interface DatabaseRequest {
  session_id: number;
  request_id: number;
  blocking_session_id: number;
  command: string;
  wait_type: string | null;
  wait_ms: number;
  elapsed_ms: number;
  cpu_ms: number;
}

export interface ServerHealthSnapshot {
  mode: 'sqlserver' | 'simulation';
  sampled_at: string;
  server: string | null;
  database: string | null;
  version: string | null;
  log_reuse_wait: string | null;
  performance_permission: string | null;
  cpu: ServerCpuSample[] | null;
  memory: ServerMemory | null;
  data_space: { data_total_bytes: number | null; data_used_bytes: number | null } | null;
  log_space: { total_bytes: number; used_bytes: number } | null;
  volumes: DatabaseVolume[] | null;
  io: { started_ticks: number; sampled_ticks: number; files: DatabaseIoFile[] } | null;
  activity: { active_count: number; blocked_count: number; requests: DatabaseRequest[] } | null;
}

export interface ParseStep {
  status: 'OK' | 'FALLO' | 'OMITIDO' | 'PENDIENTE' | 'ERROR' | string;
  step_num: number;
  step_name: string;
}

export interface TraceabilityInsertInfo {
  traceability_id: number | null;
  is_simulated: boolean;
  ftq_result: string | null;
  ftq_desc: string | null;
  ftq_error_group: string | null;
  ftq_utt: string | null;
  ftc: number | null;
  sql_preview: string | null;
}

export interface GenealogyInfo {
  assembly_id: number | null;
  data_id: number | null;
  parent_data_id: number | null;
}

export interface BufferMoveInfo {
  moved: boolean;
  processing_error: number | null;
}

export type AppRole = 'admin' | 'viewer';

export interface MyAccess {
  email: string | null;
  name: string | null;
  role: AppRole | null;
  access_request_email: string | null;
}

export interface RoleAssignment {
  email: string;
  role: AppRole;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlantUser {
  id: string;
  full_name: string;
  email: string;
  position: string;
  plant: string;
  photo_base64?: string | null;
}

export interface ExecutionDetail {
  traceability: TraceabilityInsertInfo | null;
  genealogy: GenealogyInfo | null;
  buffer_move: BufferMoveInfo | null;
}

export interface RunParseRecord {
  idx: number;
  id: number;
  duration_ms: number;
  station_id: string | null;
  serial: string | null;
  timestamp: string | null;
  data_function: string | null;
}

export interface RunParseResult {
  processed: number;
  avg_ms: number;
  total_ms: number;
  records: RunParseRecord[];
  debug_mode: boolean;
  steps: ParseStep[];
  detail: ExecutionDetail | null;
  raw_log: string[];
}

export interface ErrorBreakdownEntry {
  code: number;
  count: number;
}

export interface StationLiveStats {
  remaining: number;
  errors_total: number;
  error_breakdown: ErrorBreakdownEntry[];
}

export interface DrainDateRange {
  from: string; // Fecha o timestamp sin zona horaria
  to: string;   // Límite exclusivo
}

export interface ActiveDrain {
  run_id: string;
  station_op: number;
  db_name: string;
  processed_total: number;
  errors_total: number;
  remaining: number;
  initial_remaining?: number | null;
  error_breakdown?: ErrorBreakdownEntry[];
  date_from?: string | null;
  date_to?: string | null;
  queued?: boolean;
  starting?: boolean;
  started_at?: number | null;
  interrupted?: boolean;
  paused?: boolean;
  pause_requested?: boolean;
  queue?: boolean;
  chunk_size?: number;
  cancel_requested?: boolean;
  cancel_requested_at?: number;
  retry_attempt?: number | null;
  recent_records_per_minute?: number | null;
  msg?: string;
}

export interface DrainProgressEvent {
  processed_total: number;
  errors_total: number;
  remaining: number;
  initial_remaining?: number | null;
  chunk_attempted?: number;
  recent_records_per_minute?: number | null;
  retry_attempt?: number;
  queued?: boolean;
  starting?: boolean;
  started_at?: number | null;
  error_breakdown?: ErrorBreakdownEntry[];
  cancel_requested?: boolean;
  cancel_requested_at?: number;
  done?: boolean;
  cancelled?: boolean;
  paused?: boolean;
  stalled?: boolean;
  error?: boolean;
  recoverable?: boolean;
  msg?: string;
}

export interface RecordPullDestination {
  ID: number;
  Server: string;
  Database: string;
  Schema: string;
  Table: string;
}

export interface RecordPullSource {
  ID: number;
  Server: string;
  Database: string;
  Schema: string;
  Table: string;
  IsStatus: boolean;
  IsNameData: boolean;
  NumNameDataColumns: number | null;
  Username: string | null;
  External: boolean | null;
}

export interface RecordPullGroup {
  ID: number;
  Description: string;
  DataFunctions: string;
  NumRecsPull: string;
  SourceID: number;
  DestinationID: number;
  Enabled: boolean;
  FreqSec: number;
  useModel: boolean;
  LastRecID: number | null;
  LastRunTime: string | null;
}

export interface RecordPullGroupUpdate {
  enabled?: boolean;
  freq_sec?: number;
  use_model?: boolean;
  num_recs_pull?: string;
}

export interface RecordPullJobHistoryEntry {
  run_datetime: string;
  run_status: number; // 0=Failed, 1=Succeeded, 2=Retry, 3=Canceled, 4=InProgress
  duration_seconds: number;
  message: string | null;
}

export interface RecordPullGroupJobHistory {
  job_name: string | null;
  history: RecordPullJobHistoryEntry[];
}

export interface ParserCompletionSample {
  sampled_at: string;
  completed_count: number;
}

export interface ProcessMonitorSnapshot {
  mode: 'sqlserver' | 'simulation';
  active_jobs: { id: string; name: string; started_at: string | null }[] | null;
  record_pull_jobs_only?: boolean;
  gm_parser?: ParserCompletionSample | null;
  record_pull: {
    group_id: number;
    name: string;
    database?: string | null;
    stations?: { station_id: string; station_op: number | null }[];
    samples: { sampled_at: string; records_per_minute: number }[];
  }[] | null;
}

export interface RecordPullGroupJobStatus {
  job_name: string;
  enabled: boolean;
  running?: boolean;
  queued?: boolean;
}

export interface IndividualRecordPullJob extends RecordPullGroupJobStatus {
  groupId: number;
  recordsPerPull: string;
}

export interface IndividualRecordPullJobSetup {
  station_id: string;
  area: string;
  source_id: number;
  destination_id: number;
  data_functions: string;
  records_per_pull: number;
  interval_seconds: number;
  start_time: string;
  initial_cursor?: number;
  migrate_assignment_id?: number;
  existing_group_id?: number;
  job_name?: string;
}

export interface IndividualRecordPullJobCreated {
  group_id: number;
  job_name: string;
}

export interface IndividualRecordPullSourceUpdate {
  destination_database: string;
  station_id: string;
  job_name: string;
  expected_source_id: number;
  source_id?: number;
  reset_last_rec_id: boolean;
  records_per_pull?: number;
  job_enabled?: boolean;
}

export interface IndividualRecordPullSourceUpdateResult {
  source_id: number;
  last_rec_id: number | null;
  records_per_pull: string | null;
  job_enabled: boolean;
}

export interface RecordPullStation {
  ID: number;
  RecordPullGroupsID: number;
  StationID: string;
  Enabled: boolean | null;
}

export interface RecordPullModel {
  ID: number;
  Model: string;
  DestinationID: number | null;
}

export interface SpResultSet {
  columns: string[];
  rows: Record<string, string | null>[];
}

export interface SpDebugResult {
  result_sets: SpResultSet[];
}

export interface PendingCountByStation {
  StationID: string;
  Pending: number;
  Total?: number;
}

export interface ManualPullResult {
  moved: number;
  lastRecId: number | null;
  message: string;
  error: boolean;
}

export interface GroupEntry {
  mode: 'select' | 'create';
  selectedGroupId: number | '';
  newGroupOP: string;
  newGroupDesc: string;
  newGroupIsAsm: boolean;
  newGroupForceUtt: boolean;
  newGroupForceEmpty: boolean;
  newGroupPlcPass: string;
  committed: boolean;
}

export interface MachineEntry {
  newStationID: string;
  newStationName: string;
  newStationComplexFtq: boolean;
  newStationFtqRes: boolean;
  newStationFtqUtt: boolean;
  newStationDoNotMove: boolean;
  committed: boolean;
}

export interface WizardState {
  currentStep: number;

  // Step 1: Celda
  cellMode: 'select' | 'create';
  selectedCellId: number | '';
  newCellName: string;

  // Step 2: Assembly Component
  assemblyMode: 'select' | 'create';
  selectedAssemblyName: string;
  newAssemblyName: string;
  newAssemblyDesc: string;
  newAssemblyParent: string;
  newAssemblyMainSerial: boolean;
  newAssemblySerialLength: string;

  // Step 3: Operation Groups (N entries)
  groupEntries: GroupEntry[];

  // Step 4: Machines (parallel to groupEntries, one per group)
  machineEntries: MachineEntry[];
}

export interface DashboardMetrics {
  totalCells: number;
  totalGroups: number;
  totalOperations: number;
}

export interface DashboardKpiMetrics {
  cellsCount: number;
  groupsCount: number;
  machinesCount: number;
  activePct: number;
  mappedPct: number;
}

export interface DashboardKpiSnapshot extends DashboardKpiMetrics {
  capturedAt: string;
}

export interface DashboardKpiSnapshotDiff {
  current: DashboardKpiSnapshot;
  previous: DashboardKpiSnapshot | null;
}

export interface StationReadyState {
  readyOperationIds: number[];
}

export interface MappingAuditState {
  mappedStationKeys: string[];
}

export type KpiTrendDirection = 'up' | 'down' | 'flat';

export interface KpiTrend {
  direction: KpiTrendDirection;
  pctLabel: string;
  caption: string;
}

export interface AuditComparisonResult {
  nextrace_db: string;
  global_db: string;
  nextrace_stations_count: number;
  global_stations_count: number;
  missing_in_nextrace: string[];
  missing_stations_details?: { id: string; name: string }[];
  nextrace_sql: string;
  global_sql: string;
  percent?: number;
  blacklist_count?: number;
}

// ─── Import Roadmap — Plant Entity ────────────────────────────────────────────

export interface NHCPlant {
  id: string;
  name: string;
  description: string;
  totalMachines: number;
  createdAt: string;
}

// ─── Workflow Editor Entities ─────────────────────────────────────────────────

export interface WorkflowNodeData {
  // Operation nodes
  opNumber?: number;
  opDescription?: string;
  assemblyName?: string;
  groupId?: number;
  stationCount?: number;
  stationId?: number;
  stationIdCode?: string;
  stationName?: string;
  selectedModels?: string[];
  // Label nodes
  text?: string;
  // Assembly workflow link
  assemblyWorkflowId?: string;
  assemblyWorkflowName?: string;
}

export interface WorkflowNode {
  id: string;
  type: 'operationNode' | 'labelNode' | 'noteNode';
  position: { x: number; y: number };
  data: WorkflowNodeData;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  type?: string;
  animated?: boolean;
}

export interface WorkflowProject {
  id: string;
  name: string;
  cell_id: number;
  cell_name: string;
  area_id: number | null;
  area_name: string | null;
  database_name: string | null;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  theme?: 'light' | 'dark';
  created_at: string;
  updated_at: string;
}

// ─── Serial Flow (flujo real derivado de TA_BUFFER_TABLE, solo lectura) ───────

export interface SerialFlowNode {
  station_id: string;
  station_name?: string;
  op_number?: number;
  visits: number;
}

export interface SerialFlowEdge {
  source: string;
  target: string;
  count: number;
}

export interface SerialFlowResponse {
  anchor_station_id: string;
  serials_sampled: number;
  days_back: number;
  nodes: SerialFlowNode[];
  edges: SerialFlowEdge[];
}

// ─── Structure Timeline (schema drift de DATA a través del tiempo, por OP) ────

export interface StructureTimelineSegment {
  headers: string[];
  first_timestamp: string | null;
  last_timestamp: string | null;
  record_count: number;
  unmapped_headers: string[];
  new_headers_vs_previous: string[];
  sample_id: number;
}

export interface StructureTimelineResponse {
  station_op: number;
  group_id: number | null;
  mapped_headers: string[];
  total_records: number;
  segments: StructureTimelineSegment[];
}

export interface StructureTimelineProgress {
  processed: number;
  total: number;
  pct: number;
  last_timestamp: string | null;
}

export interface MappedHeadersResponse {
  station_op: number;
  group_id: number | null;
  mapped_headers: string[];
}

// ─── Area Flow (flujo entre Workflow Projects, por Cliente) ───────────────────

export interface AreaFlowNodeData {
  workflowProjectId?: string; // usado al enviar el nodo al backend (PUT)
  workflowProjectName?: string | null; // solo lectura, resuelto por el backend vía JOIN
  text?: string; // label/note
}

export interface AreaFlowNode {
  id: string;
  type: 'areaNode' | 'labelNode' | 'noteNode';
  position: { x: number; y: number };
  data: AreaFlowNodeData;
}

export type AreaFlowEdge = WorkflowEdge;

/** Forma cruda que entrega el backend (GET /area-flow/{client_id}) antes de mapear a AreaFlowNode. */
export interface AreaFlowNodeResponse {
  id: string;
  type: 'areaNode' | 'labelNode' | 'noteNode';
  position: { x: number; y: number };
  workflow_project_id: string | null;
  workflow_project_name: string | null;
  data: AreaFlowNodeData;
}

// ─── NHC Hierarchy (Plant → Client → Area) ────────────────────────────────────

export interface HierarchyPlant {
  id: number;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface HierarchyClient {
  id: number;
  plant_id: number;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface HierarchyArea {
  id: number;
  client_id: number;
  name: string;
  database_name: string;
  created_at: string;
  updated_at: string;
}

// ─── TraceInput Wizard Entities ─────────────────────────────────────────────

/** Step 2 — Component Information / Permission Requirements row */
export interface ComponentInfoRow {
  id: string; // local UUID for React key
  // ME Required
  componentDescription: string;
  genealogyRelationship: string;
  serialNumberSource: string;
  permissionRequired: string;
  remarkAllowed: string;
  // Controls Required
  stationId: string;
  plcStationIdNumber: string;
  plcStationIdTagName: string;
  stationName: string;
  // Lookup Info
  funcion: string;
  stationBRO: string;
  stationClassifier: string;
  stationLSIG: string;
  stationDescription: string;
  // ME / Controls
  status: string;
  reworkRequired: string;
  inProcessResultFunction: string;
  sendResultsFunction: string;
  comments: string;
}

/** Step 3 — Lot Information row */
export interface LotInfoRow {
  id: string;
  // ME Required
  componentDescription: string;
  lotType: string;
  lotBoxQuantity: string;
  lotUnit: string;
  lotIncrementPerCycle: string;
  // Controls Required
  stationId: string;
  stationName: string;
  plcStationIdTagName: string;
  // ME / Controls
  comments: string;
}

/** Step 4 — Tool Life Information row */
export interface ToolLifeRow {
  id: string;
  // ME Required
  stationAndToolingDescription: string;
  expectedToolLifeUnit: string;
  quantityToIncrementPerCycle: string;
  // Controls Required
  stationId: string;
  stationName: string;
  plcStationIdTagName: string;
  // ME / Controls
  comments: string;
}

/** Step 5 — File Storage Information row */
export interface FileStorageRow {
  id: string;
  // ME Required
  processType: string;
  locationOfDataStorage: string;
  dataRetentionPeriod: string;
  numberOfUnitsAtStation: string;
  otherRequirements: string;
  // ME / Controls
  comments: string;
}

/** Full wizard state across all 5 steps */
export interface TraceInputWizardState {
  currentStep: number; // 1–5

  // Step 1 — General Product Information
  productTeam: string;
  program: string;
  plant: string;
  cellLineMachine: string;
  assetTag: string;
  opNumber: string;
  opDescription: string;

  // Step 2 — Component Information
  componentRows: ComponentInfoRow[];

  // Step 3 — Lot Information
  lotRows: LotInfoRow[];

  // Step 4 — Tool Life
  toolLifeRows: ToolLifeRow[];

  // Step 5 — File Storage
  fileStorageRows: FileStorageRow[];
}

export interface SqlAgentJob {
  job_id: string;
  name: string;
  description: string;
  enabled: boolean;
  date_modified: string;
}

// ─── Voice Assistant ──────────────────────────────────────────────────────────

export interface AssistantResponse {
  response_text: string;
  action?: string;
  data?: Record<string, unknown>;
  lang: 'es' | 'en';
}

// ─── Trace Audit Entities ─────────────────────────────────────────────────────

export interface TraceBufferTotals {
  total: number;
  with_error: number;
  no_error: number;
  oldest_error: string | null;
}

export interface TraceabilityCount {
  count: number;
}

export interface TraceBufferByStation {
  StationOP: string;
  StationID: string;
  With_Error: number;
  No_Error: number;
  Oldest: string;
  Most_Recent: string;
  CellID: number | null;
  CellName: string | null;
}

export interface ErrorVariantDetail {
  variant: 'no_mapping' | 'missing_columns' | 'duplicate_columns' | 'no_headers' | 'trailing_empty_tokens' | 'empty_headers' | 'mapping_review' | 'empty_measurement';
  message?: string | null;
  Records: number;
  dup_headers: string[];
  pattern_sql: string | null;
  sample_id: number;
  station_id?: string | null;
  sample_message?: string | null;
  headers?: string[];
  date_from?: string | null;
  date_to?: string | null;
}

export interface ErrorVariantProgressEvent {
  retryable?: boolean;
  progress: number;
  processed: number;
  total: number;
  phase?: 'fetch' | 'merge' | 'cache' | 'mapping' | 'finalize';
  done?: boolean;
  result?: ErrorVariantDetail[];
  error?: string;
}

export interface TraceActiveError {
  Error_Code: number;
  Records: number;
  Oldest_ID: number;
  Latest_ID: number;
  Date_From: string;
  Date_To: string;
  sample_message?: string | null;
  headers?: string[];
  first_header?: string;
  signature_id?: string;
  data_filter_sql?: string | null;
  unique_headers?: string[];
  absent_headers?: string[];
  sample_id?: number;
  // Per-variant classification (from /active-errors backend classification)
  variants?: ErrorVariantDetail[];
  // Pre-resolved variant context (set when user clicks a variant sub-row)
  detected_variant?: ErrorVariantDetail['variant'] | null;
  dup_headers?: string[];
}

export interface WizardErrorSummary extends TraceActiveError {
  message_groups: number;
  messages: { station_id: string | null; message: string; records: number }[];
}

export interface QueuedEmptyTokenRepairPreview {
  records: number;
  sql: string | null;
}

export interface QueuedEmptyTokenRepairPage extends QueuedEmptyTokenRepairPreview {
  scanned: number;
  next_after_id: number | null;
  through_id: number | null;
}

export interface TraceBufferDataScope {
  station_id: string | null;
  station_op: number | null;
}

export interface EmptyHeaderBufferScope {
  station_id: string;
  headers: string[];
  renames: { pair_index: number; new_name: string; numeric: boolean }[];
  mode?: 'unnamed' | 'duplicate';
}

export interface EmptyHeaderBufferPreview {
  counts: { error_code: number | null; records: number }[];
  incompatible_records: number;
  sql: string | null;
}

export interface EmptyHeaderBufferPage extends EmptyHeaderBufferPreview {
  scanned: number;
  next_after_id: number | null;
  through_id: number | null;
}

export interface StationHeaderSample {
  sample_id: number;
  pair_position: number;
  value: string;
  records: number;
}

export interface PlcHeaderSampleScope {
  headers: string;
  oldest_id: string;
  latest_id: string;
  processing_error: number | null;
  error_message: string | null;
}

export interface PlcHeaderRepairPreview {
  sample_scope?: PlcHeaderSampleScope | null;
  station_id: string;
  model: string;
  data_function: string;
  value: string;
  other_values: { sample_id: number; value: string; records: number }[];
  names_without_reading: string[];
  buffer_check: {
    scanned: number;
    structures: number;
    positions: number[];
    already_named: number;
    skipped: number;
    records: number;
    models: number;
    pending: number;
    requeue: number;
    other: number;
    conflicts: string[];
  } | null;
  plc_element: number | null;
  pair_position: number;
  records: number;
  first_affected: string;
  last_affected: string;
  history_from: string;
  history_to: string;
  history_records: number;
  candidates: {
    name: string;
    records: number;
    last_seen: string;
    last_before_failure: string | null;
    source: string;
    mapped: boolean;
  }[];
  recommendation: 'repair' | 'no_match' | 'ambiguous' | 'mapping_review' | 'buffer_match' | 'layout_match';
  sql: string | null;
}

export interface ZeroDataCleanupScope {
  stationOp: number;
  dbName: string;
  selection?: {
    stationId: string;
    oldestId: number;
    latestId: number;
  };
}

export interface ZeroDataCleanupPreview {
  station_id: string | null;
  records: number;
  sql: string | null;
  recommendation: 'clear_zero_data';
}

export type PlcHeaderPreview = PlcHeaderRepairPreview | ZeroDataCleanupPreview;

export interface WizardAnalysisStatus {
  state: 'queued' | 'running' | 'done' | 'error';
  error_code: number | null;
  completed_codes: number;
  total_codes: number;
  progress: Partial<Pick<ErrorVariantProgressEvent, 'phase' | 'progress' | 'processed' | 'total'>>;
  error: string | null;
  results?: Record<number, ErrorVariantDetail[]>;
}

export interface TraceStationInfo {
  station_id: string;
  station_name: string;
  id_group: number;
  group_description: string;
}

export interface TraceMappingDiff {
  Name: string | null;
  Num: number | null;
  Status: string | null;
}

export interface TraceMappingAnalysis {
  diff: TraceMappingDiff[];
  message: string | null;
  station_op: number | null;
  operation_id: number | null;
  group_id: number | null;
}

export interface TraceDataRow {
  pos: number;
  header: string;
  value: string;
  is_numeric: boolean;
  issue: string | null;
}

export interface TraceErrorSample {
  ID: number;
  Serial: string | null;
  Error_Code: number;
  Error: string | null;
  Timestamp: string;
}

export interface TraceBufferDataSample extends Partial<TraceBufferDataScope> {
  ID: number;
  data: string;
}

export interface TraceBufferFullRecord {
  ID: number;
  Timestamp: string | null;
  PLCID: string | null;
  StationOP: number | null;
  StationID: string | null;
  DataFunction: number | null;
  Serial: string | null;
  Status: number | null;
  PLC_Status: number | null;
  Model: string | null;
  PN: string | null;
  COUNTER: number | null;
  DATA: string | null;
  PREPROCESSING: boolean | null;
  PROCESSING_ERROR: number | null;
  ERROR_MESSAGE: string | null;
  GUID: string | null;
}

export interface TraceMappingRow {
  ID: number;
  NAME_IN_HEADER: string;
  NAME_IN_TABLE: string;
  DISPLAY_NAME: string | null;
  POSITION: number | null;
  FTC: number | null;
  TYPE: string | null;
  FTQ_Error: number | null;
  FTQ_ErrorGroup: string | null;
  FTQ_TestOrder: number | null;
  Report: number | null;
  AssemblyName: string | null;
  Numeric: number | null;
  Multiplier: number | null;
  UOMCode: string | null;
  Y_Axis: number | null;
  X_Axis: number | null;
}

export interface TraceAuditGroup {
  id: number;
  OP: number;
  Description: string;
  AssemblyName: string;
  isAsmOP_or_FTC: number;
  Mapped_Columns: number;
}

export interface TraceErrorCodeSummary {
  Error_Code: number;
  Records: number;
}

export interface TraceBufferRecord {
  ID: number;
  Timestamp: string | null;
  StationOP: number | null;
  StationID: string | null;
  Serial: string | null;
  PROCESSING_ERROR: number | null;
  ERROR_MESSAGE: string | null;
}

export interface SchemaVariant {
  variant_id: number;
  headers: string[];
  col_keys: string[];
  first_seen: string | null;
  last_seen: string | null;
  record_count: number;
  sample_row: Record<string, string | null>;
}

export interface JobHistoryRecord {
  instance_id: number;
  run_datetime: string;
  run_status: number;
  duration_seconds: number;
  message: string | null;
  counts: ParseJobCounts | null;
}

export interface ParseJobCounts {
  processed_count: number;
  error_count: number;
  pending_count: number;
  finished: boolean;
}

export interface ParseJobProgress {
  running: boolean;
  job_enabled: boolean;
  tracking_enabled: boolean;
  latest_history_id: number | null;
  counts: ParseJobCounts | null;
}

export interface JobStepHistoryRecord {
  run_datetime: string;
  step_name: string;
  run_status: number;
  duration_seconds: number;
}

export interface IndexFragmentationRecord {
  tabla: string;
  indice: string;
  tipo: string;
  frag_pct: number;
  page_count: number;
}

export interface IndexHealthAlertRecord {
  tabla: string;
  indice: string;
  frag_pct: number;
  page_count: number;
  severity: 'critical' | 'warning';
  suggested_action: 'REBUILD' | 'REORGANIZE';
}

export interface IndexHealthSnapshot {
  db: string;
  checked_at: string | null;
  total_indexes_checked: number;
  alerts: IndexHealthAlertRecord[];
}

// ─── Lookup Tool Entities ─────────────────────────────────────────────────────

export type LookupOperator =
  | '=' | '!=' | 'LIKE' | 'NOT LIKE'
  | '>' | '>=' | '<' | '<=' | 'BETWEEN';

export interface LookupFilter {
  column: string;
  operator: LookupOperator;
  value: string;
  value2: string;
}

export interface LookupTableInfo {
  schema: string;
  table: string;
}

export interface LookupQueryResult {
  columns: string[];
  rows: Record<string, string | null>[];
  total: number;
  sql: string;
}

// ─── Fix Advisor Agent Entities ───────────────────────────────────────────────

export interface FixRecommendationRequest {
  code: number;
  variant: string | null;
  stationOp: number;
  rawContext: string;
  dbName?: string;
}

export interface FixRecommendation {
  code: number;
  variant: string | null;
  summary: string;
  steps: string[];
  suggestedSql: string | null;
  confidenceSource: 'catalog' | 'llm' | 'unavailable';
}

export interface FixAdvisorStatus {
  llmAvailable: boolean;
}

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

export interface WizardState {
  currentStep: number; // 1 | 2 | 3 | 4
  
  // Step 1: Celda
  cellMode: 'select' | 'create';
  selectedCellId: number | '';
  newCellName: string;
  
  // Step 2: Componente (Assembly) & Grupo (Operation Group)
  assemblyMode: 'select' | 'create';
  selectedAssemblyName: string;
  newAssemblyName: string;
  newAssemblyDesc: string;
  newAssemblyParent: string;
  newAssemblyMainSerial: boolean;
  newAssemblySerialLength: string;

  groupMode: 'select' | 'create';
  selectedGroupId: number | '';
  newGroupOP: string; // Numeric string, checked with: value % 5 === 0
  newGroupDesc: string;
  newGroupIsAsm: boolean;
  newGroupForceUtt: boolean;
  newGroupForceEmpty: boolean;
  newGroupPlcPass: string;

  // Step 3: Máquina / Estación (LineOperation)
  stationMode: 'create';
  newStationID: string; // e.g. SD802524X02
  newStationName: string;
  newStationComplexFtq: boolean;
  newStationFtqRes: boolean;
  newStationFtqUtt: boolean;
  newStationDoNotMove: boolean;
}

export interface DashboardMetrics {
  totalCells: number;
  totalGroups: number;
  totalOperations: number;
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
  // Label nodes
  text?: string;
  // Assembly workflow link
  assemblyWorkflowId?: string;
  assemblyWorkflowName?: string;
}

export interface WorkflowNode {
  id: string;
  type: 'operationNode' | 'labelNode';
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
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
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
  Oldest: string;
  Most_Recent: string;
}

export interface TraceActiveError {
  Error_Code: number;
  Records: number;
  Oldest_ID: number;
  Date_From: string;
  Date_To: string;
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
  id: number;
  StationID: string;
  StationOP: string;
  Serial: string;
  Error_Code: number | null;
  Error_Message: string | null;
  Timestamp: string;
}

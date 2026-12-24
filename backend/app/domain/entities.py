from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal, Optional, List

@dataclass
class LineCell:
    ID: int
    NAME: str

@dataclass
class AssemblyDef:
    id: int
    Name: str
    Description: str
    Parent: Optional[str]
    MainSerial: int  # 0 or 1
    SerialLength: Optional[int]

@dataclass
class LineGroup:
    id: int
    id_CELL: int
    OP: int
    Description: str
    AssemblyName: str
    isAsmOP_or_FTC: int
    Force_UTT_Check: int
    Force_EmptySerials: int
    PLC_PassValue: str

@dataclass
class LineOperation:
    ID: int
    id_GROUP: int
    StationOP: int
    StationID: str
    StationName: str
    Deleted: int
    Complex_FTQ: int
    FTQ_DATA_Result: Optional[int]
    FTQ_DATA_UTT: Optional[int]
    DoNotMove: int

@dataclass
class DbConfig:
    host: str
    port: str
    database: str
    user: str
    pass_: str  # avoiding conflict with keyword pass
    driver: str
    status: str
    is_simulation: bool = True
    available_databases: str = "NexTrace_CD6"


@dataclass(frozen=True)
class SiteInfo:
    id: str
    name: str
    databases: str
    active: bool


@dataclass(frozen=True)
class IndividualRecordPullJobSetup:
    station_id: str
    area: str
    source_id: int
    destination_id: int
    data_functions: str
    records_per_pull: int
    interval_seconds: int
    start_time: str
    initial_cursor: Optional[int] = None
    migrate_assignment_id: Optional[int] = None
    existing_group_id: Optional[int] = None
    job_name: Optional[str] = None


@dataclass(frozen=True)
class IndividualRecordPullJobCreated:
    group_id: int
    job_name: str


@dataclass(frozen=True)
class IndividualRecordPullSourceChange:
    destination_database: str
    station_id: str
    job_name: str
    expected_source_id: int
    source_id: Optional[int] = None
    reset_last_rec_id: bool = False
    records_per_pull: Optional[int] = None
    job_enabled: Optional[bool] = None


@dataclass(frozen=True)
class IndividualRecordPullSourceState:
    source_id: int
    last_rec_id: Optional[int]
    records_per_pull: Optional[str]
    job_enabled: bool

@dataclass
class ServerCpuSample:
    sampled_at: datetime
    host_percent: int
    sql_percent: int


@dataclass
class ServerMemory:
    total_kb: int
    available_kb: int
    sql_used_kb: int
    sql_memory_low: bool
    grants_pending: int | None


@dataclass
class DatabaseFileSpace:
    data_total_bytes: int | None
    data_used_bytes: int | None


@dataclass
class DatabaseLogSpace:
    total_bytes: int
    used_bytes: int


@dataclass
class DatabaseVolume:
    mount: str
    total_bytes: int
    available_bytes: int


@dataclass
class DatabaseIoFile:
    file_id: int
    kind: Literal["data", "log"]
    reads: int
    read_stall_ms: int
    writes: int
    write_stall_ms: int


@dataclass
class DatabaseIoSample:
    started_ticks: int
    sampled_ticks: int
    files: list[DatabaseIoFile]


@dataclass
class DatabaseRequest:
    session_id: int
    request_id: int
    blocking_session_id: int
    command: str
    wait_type: str | None
    wait_ms: int
    elapsed_ms: int
    cpu_ms: int


@dataclass
class DatabaseActivity:
    active_count: int
    blocked_count: int
    requests: list[DatabaseRequest]


@dataclass
class ServerHealth:
    mode: Literal["sqlserver", "simulation"]
    sampled_at: datetime
    server: str | None = None
    database: str | None = None
    version: str | None = None
    log_reuse_wait: str | None = None
    performance_permission: str | None = None
    cpu: list[ServerCpuSample] | None = None
    memory: ServerMemory | None = None
    data_space: DatabaseFileSpace | None = None
    log_space: DatabaseLogSpace | None = None
    volumes: list[DatabaseVolume] | None = None
    io: DatabaseIoSample | None = None
    activity: DatabaseActivity | None = None


@dataclass
class ActiveAgentJob:
    id: str
    name: str
    started_at: datetime


@dataclass
class RecordPullRateSample:
    sampled_at: datetime
    records_per_minute: int


@dataclass
class RecordPullRateStation:
    station_id: str
    station_op: int | None


@dataclass
class RecordPullRateSeries:
    group_id: int
    name: str
    samples: list[RecordPullRateSample]
    database: str | None = None
    stations: list[RecordPullRateStation] = field(default_factory=list)


@dataclass
class ParserCompletionSample:
    sampled_at: datetime
    completed_count: int


@dataclass
class ProcessMonitorSnapshot:
    mode: Literal["sqlserver", "simulation"]
    active_jobs: list[ActiveAgentJob] | None
    record_pull: list[RecordPullRateSeries] | None = None
    gm_parser: ParserCompletionSample | None = None


@dataclass
class ParseJobCounts:
    processed_count: int
    error_count: int
    pending_count: int
    finished: bool


@dataclass
class ParseJobProgress:
    running: bool
    job_enabled: bool
    tracking_enabled: bool
    latest_history_id: int | None
    counts: ParseJobCounts | None


@dataclass
class ParseJobHistoryEntry:
    instance_id: int
    run_datetime: datetime
    run_status: int
    duration_seconds: int
    message: str | None
    counts: ParseJobCounts | None


@dataclass
class GroupComponent:
    Name: str
    Description: Optional[str]

@dataclass
class GroupComponentsResult:
    lot_components: List[GroupComponent]
    assembled_components: List[GroupComponent]

@dataclass(frozen=True)
class QueuedEmptyTokenRepairPreview:
    records: int
    sql: str | None
    scanned: int | None = None
    next_after_id: int | None = None
    through_id: int | None = None

@dataclass(frozen=True)
class EmptyHeaderRename:
    pair_index: int
    new_name: str
    numeric: bool

@dataclass(frozen=True)
class EmptyHeaderBufferScope:
    station_id: str
    headers: list[str]
    renames: list[EmptyHeaderRename]
    mode: Literal['unnamed', 'duplicate'] = 'unnamed'

@dataclass(frozen=True)
class EmptyHeaderBufferCount:
    error_code: int | None
    records: int

@dataclass(frozen=True)
class EmptyHeaderBufferPage:
    counts: list[EmptyHeaderBufferCount]
    sql: str | None
    scanned: int
    next_after_id: int | None
    through_id: int | None
    incompatible_records: int = 0

@dataclass
class BufferRecord:
    ID: int
    Timestamp: str
    StationOP: int
    StationID: str
    Serial: str
    DATA: str
    PROCESSING_ERROR: int
    ERROR_MESSAGE: str

@dataclass
class WorkflowNode:
    id: str
    type: str
    position: dict  # {"x": float, "y": float}
    data: dict

@dataclass
class WorkflowEdge:
    id: str
    source: str
    target: str
    sourceHandle: Optional[str] = None
    targetHandle: Optional[str] = None
    label: Optional[str] = None
    type: Optional[str] = None
    animated: bool = False

@dataclass
class WorkflowProject:
    id: str
    name: str
    cell_id: int
    cell_name: str
    area_id: Optional[int]
    area_name: Optional[str]
    database_name: Optional[str]
    nodes: List[WorkflowNode]
    edges: List[WorkflowEdge]
    theme: str
    created_at: str
    updated_at: str

@dataclass
class Plant:
    id: int
    name: str
    created_at: str
    updated_at: str

@dataclass
class Client:
    id: int
    plant_id: int
    name: str
    created_at: str
    updated_at: str

@dataclass
class Area:
    id: int
    client_id: int
    name: str
    database_name: str
    created_at: str
    updated_at: str

@dataclass
class AreaFlowNode:
    id: str
    type: str
    position: dict  # {"x": float, "y": float}
    workflow_project_id: Optional[str]
    workflow_project_name: Optional[str]  # None si el proyecto fue borrado
    data: dict

@dataclass
class AreaFlowEdge:
    id: str
    source: str
    target: str
    sourceHandle: Optional[str] = None
    targetHandle: Optional[str] = None
    label: Optional[str] = None
    type: Optional[str] = None
    animated: bool = False

from pydantic import BaseModel, Field, RootModel, field_validator
from typing import List, Optional

from ...domain.entities import ServerHealth, ParseJobProgress, ParseJobHistoryEntry, ProcessMonitorSnapshot
from ...domain.plc_header_repair import PlcHeaderPreview, StationHeaderSample


class ServerHealthResponse(RootModel[ServerHealth]):
    pass


class ProcessMonitorResponse(RootModel[ProcessMonitorSnapshot]):
    pass


class ParseJobProgressResponse(RootModel[ParseJobProgress]):
    pass


class ParseJobHistoryResponse(RootModel[ParseJobHistoryEntry]):
    pass


class IndividualRecordPullSourceRequest(BaseModel):
    destination_database: str = Field(min_length=1, max_length=128)
    station_id: str = Field(min_length=1, max_length=128)
    job_name: str = Field(min_length=1, max_length=128)
    expected_source_id: int = Field(ge=1, le=2_147_483_647)
    source_id: Optional[int] = Field(default=None, ge=1, le=2_147_483_647)
    reset_last_rec_id: bool = False
    records_per_pull: Optional[int] = Field(default=None, ge=1, le=2_147_483_647)
    job_enabled: Optional[bool] = None


class IndividualRecordPullJobRequest(BaseModel):
    station_id: str = Field(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9_-]+$")
    area: str = Field(min_length=1, max_length=50)
    source_id: int = Field(ge=1, le=2_147_483_647)
    destination_id: int = Field(ge=1, le=2_147_483_647)
    data_functions: str = Field(max_length=100, pattern=r"^\d+(?:\s*,\s*\d+)*$")
    records_per_pull: int = Field(ge=1, le=2_147_483_647)
    interval_seconds: int = Field(ge=10, le=86_399)
    start_time: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    initial_cursor: Optional[int] = Field(default=None, ge=0, le=2_147_483_647)
    migrate_assignment_id: Optional[int] = Field(default=None, ge=1, le=2_147_483_647)
    existing_group_id: Optional[int] = Field(default=None, ge=1, le=2_147_483_647)
    job_name: Optional[str] = Field(default=None, max_length=117)

    @field_validator('area')
    @classmethod
    def validate_area(cls, value: str) -> str:
        if not value.strip():
            raise ValueError('Enter an area name.')
        return value.strip()

    @field_validator('job_name')
    @classmethod
    def normalize_job_name(cls, value: Optional[str]) -> Optional[str]:
        return (value or '').strip() or None


class CellCreate(BaseModel):
    name: str = Field(..., max_length=100, description="Nombre de la celda de producción")

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre de la celda no puede estar vacío')
        return v.strip()


class CellResponse(BaseModel):
    ID: int
    NAME: str


class AssemblyCreate(BaseModel):
    name: str = Field(..., max_length=5)
    description: str = Field("", max_length=150)
    parent: Optional[str] = Field(None, max_length=50)
    main_serial: int = Field(1, ge=0, le=1)
    serial_length: Optional[int] = Field(None, ge=1)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del componente es obligatorio')
        return v.strip().upper().replace(" ", "_")


class AssemblyUpdate(BaseModel):
    name: str = Field(..., max_length=5)
    description: str = Field("", max_length=150)
    parent: Optional[str] = Field(None, max_length=50)
    main_serial: int = Field(1, ge=0, le=1)
    serial_length: Optional[int] = Field(None, ge=1)

    @field_validator('name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del componente es obligatorio')
        return v.strip().upper().replace(" ", "_")


class AssemblyResponse(BaseModel):
    id: int
    Name: str
    Description: str
    Parent: Optional[str]
    MainSerial: int
    SerialLength: Optional[int]


class GroupCreate(BaseModel):
    id_cell: int = Field(..., description="ID referencial de la celda padre")
    op: int = Field(..., description="Número de operación")
    description: str = Field(..., max_length=150)
    assembly_name: str = Field("NONE", max_length=50)
    is_asm_op_or_ftc: int = Field(0, ge=0, le=1)
    force_utt_check: int = Field(0, ge=0, le=1)
    force_empty_serials: int = Field(0, ge=0, le=1)
    plc_pass_value: str = Field("9999", max_length=20)

    

    @field_validator('description')
    @classmethod
    def description_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('La descripción del grupo es requerida')
        return v.strip()


class GroupAssemblyUpdate(BaseModel):
    assembly_name: str = Field(..., max_length=50)

    @field_validator('assembly_name')
    @classmethod
    def not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre del componente es obligatorio')
        return v.strip()


class GroupAsmFlagUpdate(BaseModel):
    is_asm_op_or_ftc: int = Field(..., ge=0, le=1)


class GroupResponse(BaseModel):
    id: int
    id_CELL: int
    OP: int
    Description: str
    AssemblyName: str
    isAsmOP_or_FTC: int
    Force_UTT_Check: int
    Force_EmptySerials: int
    PLC_PassValue: str


class OperationCreate(BaseModel):
    id_group: int = Field(..., description="ID del grupo de operación padre")
    station_op: int = Field(..., description="OP de la estación (igual al del grupo)")
    station_id: str = Field(..., max_length=50, description="Código físico de estación, e.g. SD802524X02")
    station_name: str = Field(..., max_length=150)
    deleted: int = Field(0, ge=0, le=1)
    complex_ftq: int = Field(0, ge=0, le=1)
    ftq_data_result: Optional[int] = Field(None, ge=0, le=1)
    ftq_data_utt: Optional[int] = Field(None, ge=0, le=1)
    do_not_move: int = Field(0, ge=0, le=1)

    @field_validator('station_id')
    @classmethod
    def station_id_valid(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El identificador de estación (StationID) es obligatorio')
        return v.strip().upper()

    @field_validator('station_name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre de la estación es obligatorio')
        return v.strip()


class OperationResponse(BaseModel):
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


class SiteSchema(BaseModel):
    id: str
    name: str
    databases: str = ""
    active: bool = False


class SwitchSiteRequest(BaseModel):
    site_id: str = Field(..., alias="siteId", min_length=1)

    class Config:
        populate_by_name = True


class DbConfigSchema(BaseModel):
    host: str = Field(..., description="Servidor SQL Host")
    port: str = Field("1433")
    database: str = Field("NexTrace_CD6")
    user: str = Field(...)
    pass_: str = Field(..., alias="pass")
    driver: str = Field("ODBC Driver 17 for SQL Server")
    status: str = Field("disconnected")
    is_simulation: bool = Field(True, alias="isSimulation")
    available_databases: str = Field("NexTrace_CD6", alias="availableDatabases")
    sites: List[SiteSchema] = Field(default_factory=list)

    class Config:
        populate_by_name = True


class GroupComponentItem(BaseModel):
    Name: str
    Description: Optional[str] = None


class GroupComponentsResponse(BaseModel):
    lot_components: list[GroupComponentItem]
    assembled_components: list[GroupComponentItem]


class DashboardMetricsResponse(BaseModel):
    totalCells: int
    totalGroups: int
    totalOperations: int


class DashboardKpiSnapshotRequest(BaseModel):
    dbName: str
    cellsCount: int
    groupsCount: int
    machinesCount: int
    activePct: float = Field(..., ge=0, le=100)
    mappedPct: float = Field(..., ge=0, le=100)

    @field_validator('dbName')
    @classmethod
    def db_name_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError('dbName no puede estar vacío')
        return v.strip()


class DashboardKpiSnapshotData(BaseModel):
    cellsCount: int
    groupsCount: int
    machinesCount: int
    activePct: float
    mappedPct: float
    capturedAt: str


class DashboardKpiSnapshotResponse(BaseModel):
    current: DashboardKpiSnapshotData
    previous: Optional[DashboardKpiSnapshotData] = None


class StationReadyUpdateRequest(BaseModel):
    dbName: str
    operationId: int
    ready: bool

    @field_validator('dbName')
    @classmethod
    def db_name_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError('dbName no puede estar vacío')
        return v.strip()


class StationReadyStateResponse(BaseModel):
    readyOperationIds: List[int]


class MappingAuditUpdateRequest(BaseModel):
    dbName: str
    stationKey: str
    mapped: bool

    @field_validator('dbName')
    @classmethod
    def db_name_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError('dbName no puede estar vacío')
        return v.strip()


class MappingAuditStateResponse(BaseModel):
    mappedStationKeys: List[str]


class AssistantQueryRequest(BaseModel):
    text: str
    lang: str = 'es'
    context: str = ''


class AssistantQueryResponse(BaseModel):
    response_text: str
    action: Optional[str] = None
    data: Optional[dict] = None
    lang: str


class RunParseRequest(BaseModel):
    top: int = Field(10, ge=1, le=500, description="Número máximo de registros del buffer a procesar")
    stat_op: Optional[int] = Field(None, description="Filtrar por StationOP específico. NULL = todas las estaciones")
    debug: bool = Field(False, description="True = modo diagnóstico (ROLLBACK al final, no escribe datos)")


class ParseStep(BaseModel):
    status: str       # "OK" | "PENDIENTE" | "ERROR"
    step_num: int
    step_name: str


class TraceabilityInsertInfo(BaseModel):
    traceability_id: Optional[int] = None
    is_simulated: bool = False   # True cuando debug (ROLLBACK — inserted_Id simulado)
    ftq_result: Optional[str] = None
    ftq_desc: Optional[str] = None
    ftq_error_group: Optional[str] = None
    ftq_utt: Optional[str] = None
    ftc: Optional[int] = None
    sql_preview: Optional[str] = None


class GenealogyInfo(BaseModel):
    assembly_id: Optional[int] = None
    data_id: Optional[int] = None
    parent_data_id: Optional[int] = None


class BufferMoveInfo(BaseModel):
    moved: bool = False
    processing_error: Optional[int] = None


class ExecutionDetail(BaseModel):
    traceability: Optional[TraceabilityInsertInfo] = None
    genealogy: Optional[GenealogyInfo] = None
    buffer_move: Optional[BufferMoveInfo] = None


class RunParseRecord(BaseModel):
    idx: int
    id: int
    duration_ms: int
    station_id: Optional[str]
    serial: Optional[str]
    timestamp: Optional[str] = None
    data_function: Optional[str] = None


class RunParseResponse(BaseModel):
    processed: int
    avg_ms: float
    total_ms: int
    records: list[RunParseRecord]
    debug_mode: bool
    steps: list[ParseStep] = []
    detail: Optional[ExecutionDetail] = None
    raw_log: list[str] = []


class StationFieldsUpdateRequest(BaseModel):
    station_name: str = Field(..., max_length=150)
    station_id: str = Field(..., max_length=50)
    op: int = Field(..., description="OP del grupo padre (múltiplo de 5)")
    id_group: int = Field(..., description="ID del grupo padre")
    current_op: int = Field(..., description="OP actual del grupo, para detectar cambio")

    @field_validator('op')
    @classmethod
    def op_positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError('OP debe ser un número positivo')
        return v

    @field_validator('station_name')
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El nombre de la estación es obligatorio')
        return v.strip()

    @field_validator('station_id')
    @classmethod
    def id_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError('El identificador de estación es obligatorio')
        return v.strip().upper()


class QueuedEmptyTokenRepairPreview(BaseModel):
    records: int
    sql: str | None


class StationHeaderSamplesResponse(RootModel[list[StationHeaderSample]]):
    pass


class PlcHeaderRepairResponse(RootModel[PlcHeaderPreview]):
    pass


class TraceBufferRecord(BaseModel):
    """
    Pydantic schema for TA_BUFFER_TABLE records: station identification, serial number,
    raw payload, processing error code and message, and timestamp.
    """
    ID: int
    Timestamp: Optional[str] = None
    StationOP: Optional[int] = None
    StationID: Optional[str] = None
    Serial: Optional[str] = None
    PROCESSING_ERROR: Optional[int] = None
    ERROR_MESSAGE: Optional[str] = None


class SchemaVariantResponse(BaseModel):
    variant_id: int
    headers: list[str]
    col_keys: list[str]
    first_seen: Optional[str] = None
    last_seen: Optional[str] = None
    record_count: int
    sample_row: dict[str, Optional[str]]


class SerialFlowNode(BaseModel):
    station_id: str
    station_name: Optional[str] = None
    op_number: Optional[int] = None
    visits: int


class SerialFlowEdge(BaseModel):
    source: str
    target: str
    count: int


class SerialFlowResponse(BaseModel):
    anchor_station_id: str
    serials_sampled: int
    days_back: int
    nodes: list[SerialFlowNode]
    edges: list[SerialFlowEdge]


class MappingRowRename(BaseModel):
    display_name: str = Field(..., min_length=1, max_length=150)

from pydantic import BaseModel, Field, field_validator
from typing import Optional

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

    class Config:
        populate_by_name = True


class DashboardMetricsResponse(BaseModel):
    totalCells: int
    totalGroups: int
    totalOperations: int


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


class TraceBufferRecord(BaseModel):
    """
    Pydantic schema for trace buffer records. Represents a single record from the buffer table
    with station identification, serial number, error details, and timestamp.
    """
    id: int
    StationID: str
    StationOP: str
    Serial: str
    Error_Code: Optional[int] = None
    Error_Message: Optional[str] = None
    Timestamp: str

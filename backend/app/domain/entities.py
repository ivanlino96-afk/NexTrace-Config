from dataclasses import dataclass
from typing import Optional, List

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

@dataclass
class GroupComponent:
    Name: str
    Description: Optional[str]

@dataclass
class GroupComponentsResult:
    lot_components: List[GroupComponent]
    assembled_components: List[GroupComponent]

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

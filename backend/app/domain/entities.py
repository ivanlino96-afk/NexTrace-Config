from dataclasses import dataclass
from typing import Optional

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
class BufferRecord:
    id: int
    StationID: str
    StationOP: int
    Serial: str
    Error_Code: str
    Error_Message: str
    Timestamp: str

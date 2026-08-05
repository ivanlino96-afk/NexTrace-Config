from sqlalchemy import MetaData, Table, Column, Integer, String, ForeignKey, DateTime

metadata = MetaData()

ta_line_cell = Table(
    'TA_LINE_CELL',
    metadata,
    Column('ID', Integer, primary_key=True, autoincrement=True),
    Column('NAME', String(100), nullable=False)
)

ta_assembly_def = Table(
    'TA_ASSEMBLY_DEF',
    metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('Name', String(50), unique=True, nullable=False),
    Column('Description', String(150), nullable=True),
    Column('Parent', String(50), nullable=True),
    Column('MainSerial', Integer, default=1),
    Column('SerialLength', Integer, nullable=True)
)

ta_line_group = Table(
    'TA_LINE_GROUP',
    metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('id_CELL', Integer, ForeignKey('TA_LINE_CELL.ID'), nullable=False),
    Column('OP', Integer, nullable=False),
    Column('Description', String(150), nullable=False),
    Column('AssemblyName', String(50), nullable=False),  # References Name in TA_ASSEMBLY_DEF
    Column('isAsmOP_or_FTC', Integer, default=0),
    Column('Force_UTT_Check', Integer, default=0),
    Column('Force_EmptySerials', Integer, default=0),
    Column('PLC_PassValue', String(20), default="9999")
)

ta_line_operation = Table(
    'TA_LINE_OPERATION',
    metadata,
    Column('ID', Integer, primary_key=True, autoincrement=True),
    Column('id_GROUP', Integer, ForeignKey('TA_LINE_GROUP.id'), nullable=False),
    Column('StationOP', Integer, nullable=False),
    Column('StationID', String(50), unique=True, nullable=False),
    Column('StationName', String(150), nullable=False),
    Column('Deleted', Integer, default=0),
    Column('Complex_FTQ', Integer, default=0),
    Column('FTQ_DATA_Result', Integer, nullable=True),
    Column('FTQ_DATA_UTT', Integer, nullable=True),
    Column('DoNotMove', Integer, default=0)
)

station_blacklist = Table(
    'StationBlacklist',
    metadata,
    Column('StationID', String(50), primary_key=True),
    Column('DatabaseContext', String(100), nullable=True),
    Column('Reason', String(250), nullable=True),
    Column('CreatedBy', String(100), default="nxtrace_app_user"),
    Column('CreatedAt', String(50), nullable=True)
)

ta_trace_buffer = Table(
    'TA_TRACE_BUFFER',
    metadata,
    Column('id', Integer, primary_key=True, autoincrement=True),
    Column('StationID', String(50), nullable=False),
    Column('StationOP', Integer, nullable=False),
    Column('Serial', String(255), nullable=False),
    Column('Error_Code', String(50), nullable=False),
    Column('Error_Message', String(500), nullable=False),
    Column('Timestamp', DateTime, nullable=False)
)

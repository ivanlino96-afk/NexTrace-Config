from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy import text
from typing import List, Optional

from ....data.database import get_db_session, db_manager
from ....data.repositories.server_health_repository import ServerHealthRepository
from ....data.repositories.sql_repositories import (
    CellRepositoryImpl,
    AssemblyRepositoryImpl,
    GroupRepositoryImpl,
    OperationRepositoryImpl,
    DbConfigRepositoryImpl,
    GroupComponentsRepositoryImpl,
    DashboardKpiRepositoryImpl,
    StationReadyRepositoryImpl
)
from ....usecases.hierarchy_usecases import (
    CellsUseCase,
    AssembliesUseCase,
    GroupsUseCase,
    OperationsUseCase,
    DbConfigUseCase,
    ServerHealthUseCase,
    UpdateStationFieldsUseCase,
    GroupComponentsUseCase,
    DashboardKpiUseCase,
    StationReadyUseCase
)
import re as _re
import pyodbc as _pyodbc
from ...schemas.hierarchy_schemas import (
    CellCreate, CellResponse,
    AssemblyCreate, AssemblyUpdate, AssemblyResponse,
    GroupCreate, GroupResponse, GroupAssemblyUpdate, GroupAsmFlagUpdate,
    OperationCreate, OperationResponse,
    DbConfigSchema, DashboardMetricsResponse, ServerHealthResponse,
    DashboardKpiSnapshotRequest, DashboardKpiSnapshotResponse,
    StationReadyUpdateRequest, StationReadyStateResponse,
    AssistantQueryRequest, AssistantQueryResponse,
    RunParseRequest, RunParseResponse, RunParseRecord, ParseStep,
    ExecutionDetail, TraceabilityInsertInfo, GenealogyInfo, BufferMoveInfo,
    StationFieldsUpdateRequest,
    GroupComponentItem, GroupComponentsResponse,
    MappingRowRename,
)
from ....domain.entities import AssemblyDef, LineGroup, LineOperation, DbConfig
from ....domain.exceptions import EntityInUseError
from ....core.security import require_admin

router = APIRouter()

# Exception Handler Helper
def handle_exception(e: Exception):
    err_str = str(e)
    print(f"Exception intercepted: {err_str}")

    if isinstance(e, EntityInUseError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))

    if isinstance(e, ValueError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        
    if isinstance(e, (IntegrityError, _pyodbc.IntegrityError)):
        if "2627" in err_str or "2601" in err_str or "UNIQUE constraint failed" in err_str:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Error de Configuración: El elemento (Nombre/ID) ingresado ya está registrado. Favor de validar el identificador."
            )
        elif "547" in err_str or "FOREIGN KEY constraint failed" in err_str:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Error de Estructura: No se puede registrar la entidad debido a que el elemento padre referenciado no es válido."
            )
            
    if isinstance(e, (OperationalError, _pyodbc.OperationalError)) or "shared memory connection failure" in err_str.lower() or "timeout" in err_str.lower():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No se pudo conectar al servidor de base de datos. Verifica la conexión e intenta de nuevo."
        )
        
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_str)

# Dependencies Factories
def get_cells_usecase(session: Session = Depends(get_db_session)) -> CellsUseCase:
    return CellsUseCase(CellRepositoryImpl(session))

def get_assemblies_usecase(session: Session = Depends(get_db_session)) -> AssembliesUseCase:
    return AssembliesUseCase(AssemblyRepositoryImpl(session))

def get_groups_usecase(session: Session = Depends(get_db_session)) -> GroupsUseCase:
    cell_repo = CellRepositoryImpl(session)
    group_repo = GroupRepositoryImpl(session)
    asm_repo = AssemblyRepositoryImpl(session)
    return GroupsUseCase(group_repo, cell_repo, asm_repo)

def get_operations_usecase(session: Session = Depends(get_db_session)) -> OperationsUseCase:
    group_repo = GroupRepositoryImpl(session)
    op_repo = OperationRepositoryImpl(session)
    return OperationsUseCase(op_repo, group_repo)

def get_config_usecase() -> DbConfigUseCase:
    return DbConfigUseCase(DbConfigRepositoryImpl())

def get_server_health_usecase(session: Session = Depends(get_db_session)) -> ServerHealthUseCase:
    return ServerHealthUseCase(ServerHealthRepository(session))

def get_update_station_fields_usecase(session: Session = Depends(get_db_session)) -> UpdateStationFieldsUseCase:
    return UpdateStationFieldsUseCase(OperationRepositoryImpl(session), GroupRepositoryImpl(session))

def get_group_components_usecase(session: Session = Depends(get_db_session)) -> GroupComponentsUseCase:
    return GroupComponentsUseCase(GroupComponentsRepositoryImpl(session))

def get_dashboard_kpi_usecase() -> DashboardKpiUseCase:
    return DashboardKpiUseCase(DashboardKpiRepositoryImpl())

def get_station_ready_usecase() -> StationReadyUseCase:
    return StationReadyUseCase(StationReadyRepositoryImpl())


# Endpoints

@router.get("/dashboard/metrics", response_model=DashboardMetricsResponse)
def get_dashboard_metrics(
    cells_uc: CellsUseCase = Depends(get_cells_usecase),
    groups_uc: GroupsUseCase = Depends(get_groups_usecase),
    ops_uc: OperationsUseCase = Depends(get_operations_usecase)
):
    try:
        cells_count = len(cells_uc.get_all())
        groups_count = len(groups_uc.get_all())
        ops_count = len(ops_uc.get_all())
        return {
            "totalCells": cells_count,
            "totalGroups": groups_count,
            "totalOperations": ops_count
        }
    except Exception as e:
        handle_exception(e)

@router.post("/dashboard/kpi-snapshot", response_model=DashboardKpiSnapshotResponse, dependencies=[Depends(require_admin)])
def submit_dashboard_kpi_snapshot(
    req: DashboardKpiSnapshotRequest,
    uc: DashboardKpiUseCase = Depends(get_dashboard_kpi_usecase),
):
    try:
        return uc.capture_and_diff(
            req.dbName, req.cellsCount, req.groupsCount,
            req.machinesCount, req.activePct, req.mappedPct,
        )
    except Exception as e:
        handle_exception(e)

@router.get("/dashboard/station-ready", response_model=StationReadyStateResponse)
def get_station_ready(dbName: str, uc: StationReadyUseCase = Depends(get_station_ready_usecase)):
    try:
        return {"readyOperationIds": uc.get_ready_ids(dbName)}
    except Exception as e:
        handle_exception(e)

@router.post("/dashboard/station-ready", response_model=StationReadyStateResponse, dependencies=[Depends(require_admin)])
def set_station_ready(req: StationReadyUpdateRequest, uc: StationReadyUseCase = Depends(get_station_ready_usecase)):
    try:
        return {"readyOperationIds": uc.set_ready(req.dbName, req.operationId, req.ready)}
    except Exception as e:
        handle_exception(e)

# Cells
@router.get("/cells", response_model=List[CellResponse])
def get_cells(cells_uc: CellsUseCase = Depends(get_cells_usecase)):
    try:
        return cells_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/cells", response_model=CellResponse, dependencies=[Depends(require_admin)])
def create_cell(cell: CellCreate, cells_uc: CellsUseCase = Depends(get_cells_usecase)):
    try:
        return cells_uc.create(cell.name)
    except Exception as e:
        handle_exception(e)

# Assemblies
@router.get("/assemblies", response_model=List[AssemblyResponse])
def get_assemblies(assemblies_uc: AssembliesUseCase = Depends(get_assemblies_usecase)):
    try:
        return assemblies_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/assemblies", response_model=AssemblyResponse, dependencies=[Depends(require_admin)])
def create_assembly(assembly: AssemblyCreate, assemblies_uc: AssembliesUseCase = Depends(get_assemblies_usecase)):
    try:
        domain_asm = AssemblyDef(
            id=0,
            Name=assembly.name,
            Description=assembly.description,
            Parent=assembly.parent,
            MainSerial=assembly.main_serial,
            SerialLength=assembly.serial_length
        )
        return assemblies_uc.create(domain_asm)
    except Exception as e:
        handle_exception(e)


@router.put("/assemblies/{id}", response_model=AssemblyResponse, dependencies=[Depends(require_admin)])
def update_assembly(id: int, assembly: AssemblyUpdate, assemblies_uc: AssembliesUseCase = Depends(get_assemblies_usecase)):
    try:
        domain_asm = AssemblyDef(
            id=id,
            Name=assembly.name,
            Description=assembly.description,
            Parent=assembly.parent,
            MainSerial=assembly.main_serial,
            SerialLength=assembly.serial_length
        )
        return assemblies_uc.update(id, domain_asm)
    except Exception as e:
        handle_exception(e)

# Groups
@router.get("/groups", response_model=List[GroupResponse])
def get_groups(groups_uc: GroupsUseCase = Depends(get_groups_usecase)):
    try:
        return groups_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/groups", response_model=GroupResponse, dependencies=[Depends(require_admin)])
def create_group(group: GroupCreate, groups_uc: GroupsUseCase = Depends(get_groups_usecase)):
    try:
        domain_grp = LineGroup(
            id=0,
            id_CELL=group.id_cell,
            OP=group.op,
            Description=group.description,
            AssemblyName=group.assembly_name,
            isAsmOP_or_FTC=group.is_asm_op_or_ftc,
            Force_UTT_Check=group.force_utt_check,
            Force_EmptySerials=group.force_empty_serials,
            PLC_PassValue=group.plc_pass_value
        )
        return groups_uc.create(domain_grp)
    except Exception as e:
        handle_exception(e)

@router.patch("/groups/{id}/assembly", response_model=GroupResponse, dependencies=[Depends(require_admin)])
def update_group_assembly(id: int, body: GroupAssemblyUpdate, groups_uc: GroupsUseCase = Depends(get_groups_usecase)):
    try:
        return groups_uc.update_assembly(id, body.assembly_name)
    except Exception as e:
        handle_exception(e)

@router.patch("/groups/{id}/asm-flag", response_model=GroupResponse, dependencies=[Depends(require_admin)])
def update_group_asm_flag(id: int, body: GroupAsmFlagUpdate, groups_uc: GroupsUseCase = Depends(get_groups_usecase)):
    try:
        return groups_uc.update_asm_flag(id, body.is_asm_op_or_ftc)
    except Exception as e:
        handle_exception(e)

@router.get("/groups/{group_id}/components", response_model=GroupComponentsResponse)
def get_group_components(group_id: int, components_uc: GroupComponentsUseCase = Depends(get_group_components_usecase)):
    try:
        result = components_uc.get_group_components(group_id)
        return GroupComponentsResponse(
            lot_components=[GroupComponentItem(Name=c.Name, Description=c.Description) for c in result.lot_components],
            assembled_components=[GroupComponentItem(Name=c.Name, Description=c.Description) for c in result.assembled_components]
        )
    except Exception as e:
        handle_exception(e)

# Operations
@router.get("/operations", response_model=List[OperationResponse])
def get_operations(ops_uc: OperationsUseCase = Depends(get_operations_usecase)):
    try:
        return ops_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/operations", response_model=OperationResponse, dependencies=[Depends(require_admin)])
def create_operation(op: OperationCreate, ops_uc: OperationsUseCase = Depends(get_operations_usecase)):
    try:
        domain_op = LineOperation(
            ID=0,
            id_GROUP=op.id_group,
            StationOP=op.station_op,
            StationID=op.station_id,
            StationName=op.station_name,
            Deleted=op.deleted,
            Complex_FTQ=op.complex_ftq,
            FTQ_DATA_Result=op.ftq_data_result,
            FTQ_DATA_UTT=op.ftq_data_utt,
            DoNotMove=op.do_not_move
        )
        return ops_uc.create(domain_op)
    except Exception as e:
        handle_exception(e)

@router.delete("/operations/{id}")
def delete_operation(id: int):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Operaciones de eliminación desactivadas. Esta aplicación unicamente permite consultas (SELECT) e inserciones (INSERT)."
    )

@router.patch("/operations/{id}/fields", response_model=OperationResponse, dependencies=[Depends(require_admin)])
def update_station_fields(
    id: int,
    body: StationFieldsUpdateRequest,
    uc: UpdateStationFieldsUseCase = Depends(get_update_station_fields_usecase)
):
    try:
        return uc.execute(
            op_id=id,
            id_group=body.id_group,
            station_name=body.station_name,
            station_id=body.station_id,
            new_op=body.op,
            current_op=body.current_op,
        )
    except Exception as e:
        handle_exception(e)

@router.get("/mapped-group-ids", response_model=List[int])
def get_mapped_group_ids():
    try:
        return db_manager.get_mapped_group_ids()
    except Exception as e:
        handle_exception(e)

@router.get("/mapped-group-headers/{group_id}", response_model=List[str])
def get_mapping_headers_for_group(group_id: int):
    try:
        return db_manager.get_mapping_headers_for_group(group_id)
    except Exception as e:
        handle_exception(e)

# Config
@router.get("/config/server-health", response_model=ServerHealthResponse)
def get_server_health(
    response: Response,
    use_case: ServerHealthUseCase = Depends(get_server_health_usecase),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        return use_case.get_snapshot()
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No se pudo leer el estado del SQL Server conectado.",
        ) from exc


@router.get("/config", response_model=DbConfigSchema)
def get_db_config(config_uc: DbConfigUseCase = Depends(get_config_usecase)):
    try:
        cfg = config_uc.get_config()
        # map driver and password securely
        return {
            "host": cfg.host,
            "port": cfg.port,
            "database": cfg.database,
            "user": cfg.user,
            "pass": cfg.pass_,
            "driver": cfg.driver,
            "status": cfg.status,
            "isSimulation": cfg.is_simulation,
            "availableDatabases": cfg.available_databases
        }
    except Exception as e:
        handle_exception(e)

@router.post("/config", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_admin)])
def save_db_config(config: DbConfigSchema, config_uc: DbConfigUseCase = Depends(get_config_usecase)):
    try:
        domain_cfg = DbConfig(
            host=config.host,
            port=config.port,
            database=config.database,
            user=config.user,
            pass_=config.pass_,
            driver=config.driver,
            status=config.status,
            is_simulation=config.is_simulation,
            available_databases=config.available_databases
        )
        config_uc.save_config(domain_cfg)
    except Exception as e:
        handle_exception(e)

@router.post("/config/test")
def test_db_config(config: DbConfigSchema, config_uc: DbConfigUseCase = Depends(get_config_usecase)):
    try:
        domain_cfg = DbConfig(
            host=config.host,
            port=config.port,
            database=config.database,
            user=config.user,
            pass_=config.pass_,
            driver=config.driver,
            status=config.status,
            is_simulation=config.is_simulation,
            available_databases=config.available_databases
        )
        success = config_uc.test_connection(domain_cfg)
        return {
            "success": success,
            "message": "Ping exitoso. Conexión de red establecida con SQL Server." if success else "Fallo al conectar con el servidor SQL Server. Revise parámetros."
        }
    except Exception as e:
        handle_exception(e)

@router.post("/config/discover-databases")
def discover_databases(config: DbConfigSchema, config_uc: DbConfigUseCase = Depends(get_config_usecase)):
    try:
        domain_cfg = DbConfig(
            host=config.host,
            port=config.port,
            database=config.database,
            user=config.user,
            pass_=config.pass_,
            driver=config.driver,
            status=config.status,
            is_simulation=config.is_simulation,
            available_databases=config.available_databases
        )
        databases = config_uc.discover_databases(domain_cfg)
        return {
            "success": True,
            "databases": databases
        }
    except Exception as e:
        return {
            "success": False,
            "message": str(e),
            "databases": []
        }

import os
import json
from pydantic import BaseModel
from typing import Optional as Opt

RELATIONS_FILE = "db_relations.json"

# ── Record Pull Sources schemas ──────────────────────────────────────────────

class RemoteServerReq(BaseModel):
    server: str
    user: str = ""
    password: str = ""
    driver: str = "ODBC Driver 17 for SQL Server"

class RemoteTablesReq(RemoteServerReq):
    database: str

class RemoteNameColsReq(RemoteTablesReq):
    schema_name: str
    table: str

class RecordPullSourceCreate(BaseModel):
    server: str
    database: str
    schema_name: str
    table: str
    num_name_cols: int
    name_data_cols_string: str
    username: Opt[str] = None
    password: Opt[str] = None

@router.post("/config/remote-databases")
def get_remote_databases(req: RemoteServerReq):
    try:
        dbs = db_manager.discover_remote_databases(req.server, req.user, req.password, req.driver)
        return {"success": True, "databases": dbs}
    except Exception as e:
        return {"success": False, "message": str(e), "databases": []}

@router.post("/config/remote-tables")
def get_remote_tables(req: RemoteTablesReq):
    try:
        tables = db_manager.discover_remote_tables(req.server, req.database, req.user, req.password, req.driver)
        return {"success": True, "tables": tables}
    except Exception as e:
        return {"success": False, "message": str(e), "tables": []}

@router.post("/config/remote-server-name")
def get_remote_server_name(req: RemoteTablesReq):
    try:
        name = db_manager.get_remote_server_name(req.server, req.database, req.user, req.password, req.driver)
        return {"success": True, "server_name": name}
    except Exception as e:
        return {"success": False, "message": str(e), "server_name": req.server}

@router.post("/config/remote-name-columns")
def get_remote_name_columns(req: RemoteNameColsReq):
    try:
        count = db_manager.discover_name_columns(
            req.server, req.database, req.schema_name, req.table,
            req.user, req.password, req.driver
        )
        return {"success": True, "count": count}
    except Exception as e:
        return {"success": False, "message": str(e), "count": 0}

@router.get("/config/record-pull-sources")
def get_record_pull_sources():
    try:
        return {"sources": db_manager.get_record_pull_sources()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-sources", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
def create_record_pull_source(req: RecordPullSourceCreate):
    try:
        inserted_id = db_manager.insert_record_pull_source(
            server=req.server, database=req.database,
            schema=req.schema_name, table=req.table,
            num_name_cols=req.num_name_cols,
            name_data_cols_string=req.name_data_cols_string,
            username=req.username, password=req.password,
        )
        return {"id": inserted_id}
    except Exception as e:
        handle_exception(e)

class RecordPullGroupCreate(BaseModel):
    description: str
    data_functions: str
    num_recs_pull: str
    source_id: int
    freq_sec: int
    destination_id: int = 1

@router.get("/config/record-pull-groups")
def get_record_pull_groups():
    try:
        return {"groups": db_manager.get_record_pull_groups()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-groups", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
def create_record_pull_group(req: RecordPullGroupCreate):
    try:
        inserted_id = db_manager.insert_record_pull_group(
            description=req.description,
            data_functions=req.data_functions,
            num_recs_pull=req.num_recs_pull,
            source_id=req.source_id,
            freq_sec=req.freq_sec,
            destination_id=req.destination_id,
        )
        return {"id": inserted_id}
    except Exception as e:
        handle_exception(e)

class RecordPullStationCreate(BaseModel):
    group_id: int
    station_id: str
    enabled: Opt[bool] = None

@router.get("/config/record-pull-stations")
def get_record_pull_stations():
    try:
        return {"stations": db_manager.get_record_pull_stations()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-stations", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
def create_record_pull_station(req: RecordPullStationCreate):
    try:
        inserted_id = db_manager.insert_record_pull_station(
            group_id=req.group_id,
            station_id=req.station_id,
            enabled=req.enabled,
        )
        return {"id": inserted_id}
    except Exception as e:
        handle_exception(e)

class RecordPullModelCreate(BaseModel):
    model: str
    destination_id: Opt[int] = None

class AgentJobCreate(BaseModel):
    job_name: str
    group_id: int
    freq_subday_type: int
    freq_subday_interval: int
    start_time_int: int
    enabled: bool = True

@router.post("/config/agent-jobs", dependencies=[Depends(require_admin)])
def create_agent_job(payload: AgentJobCreate):
    try:
        return db_manager.create_sql_agent_job(
            job_name=payload.job_name,
            group_id=payload.group_id,
            freq_subday_type=payload.freq_subday_type,
            freq_subday_interval=payload.freq_subday_interval,
            start_time_int=payload.start_time_int,
            enabled=payload.enabled,
        )
    except Exception as e:
        handle_exception(e)

@router.get("/config/agent-jobs")
def list_agent_jobs():
    try:
        jobs = db_manager.get_sql_agent_jobs()
        return {"jobs": jobs}
    except Exception as e:
        handle_exception(e)


class AgentJobToggle(BaseModel):
    enabled: bool

@router.patch("/config/agent-jobs/{job_name}/toggle", dependencies=[Depends(require_admin)])
def toggle_agent_job(job_name: str, payload: AgentJobToggle):
    try:
        return db_manager.toggle_sql_agent_job(job_name, payload.enabled)
    except Exception as e:
        handle_exception(e)


@router.post("/config/record-pull-groups/{group_id}/test", dependencies=[Depends(require_admin)])
def test_record_pull_sp(group_id: int, debug: int = 1):
    try:
        return db_manager.execute_sp_record_pull_debug(group_id, debug)
    except Exception as e:
        handle_exception(e)

@router.get("/config/record-pull-groups/{group_id}/pending-counts")
def get_record_pull_pending_counts(group_id: int):
    try:
        return db_manager.get_record_pull_pending_counts(group_id)
    except Exception as e:
        handle_exception(e)

class ManualStationPullRequest(BaseModel):
    station_id: str
    from_rec_id: Opt[int] = None
    debug: int = 0

@router.post("/config/record-pull-groups/{group_id}/manual-pull", dependencies=[Depends(require_admin)])
def run_manual_station_pull(group_id: int, req: ManualStationPullRequest):
    try:
        return db_manager.execute_sp_record_pull_manual(
            group_id=group_id,
            station_id=req.station_id,
            from_rec_id=req.from_rec_id,
            debug=req.debug,
        )
    except Exception as e:
        handle_exception(e)

class CommitCursorRequest(BaseModel):
    last_rec_id: int

@router.patch("/config/record-pull-groups/{group_id}/cursor", dependencies=[Depends(require_admin)])
def commit_record_pull_group_cursor(group_id: int, req: CommitCursorRequest):
    try:
        return db_manager.commit_record_pull_group_cursor(group_id, req.last_rec_id)
    except Exception as e:
        handle_exception(e)

class RecordPullGroupUpdate(BaseModel):
    enabled: Opt[bool] = None
    freq_sec: Opt[int] = None
    use_model: Opt[bool] = None
    num_recs_pull: Opt[str] = None

@router.patch("/config/record-pull-groups/{group_id}", dependencies=[Depends(require_admin)])
def update_record_pull_group(group_id: int, req: RecordPullGroupUpdate):
    try:
        return db_manager.update_record_pull_group(
            group_id,
            enabled=req.enabled,
            freq_sec=req.freq_sec,
            use_model=req.use_model,
            num_recs_pull=req.num_recs_pull,
        )
    except Exception as e:
        handle_exception(e)

@router.get("/config/record-pull-groups/job-status")
def get_record_pull_groups_job_status():
    try:
        return db_manager.get_record_pull_groups_job_status()
    except Exception as e:
        handle_exception(e)

@router.get("/config/record-pull-groups/{group_id}/job-history")
def get_record_pull_group_job_history(group_id: int, top: int = 5):
    try:
        return db_manager.get_record_pull_group_job_history(group_id, top)
    except Exception as e:
        handle_exception(e)

@router.delete("/config/record-pull-groups/{group_id}", dependencies=[Depends(require_admin)])
def delete_record_pull_group(group_id: int):
    try:
        return db_manager.delete_record_pull_group(group_id)
    except Exception as e:
        handle_exception(e)

@router.delete("/config/record-pull-stations/{station_id}", dependencies=[Depends(require_admin)])
def delete_record_pull_station(station_id: int):
    try:
        return db_manager.delete_record_pull_station(station_id)
    except Exception as e:
        handle_exception(e)

@router.get("/config/record-pull-models")
def get_record_pull_models():
    try:
        return {"models": db_manager.get_record_pull_models()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-models", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
def create_record_pull_model(req: RecordPullModelCreate):
    try:
        inserted_id = db_manager.insert_record_pull_model(
            model=req.model,
            destination_id=req.destination_id,
        )
        return {"id": inserted_id}
    except Exception as e:
        handle_exception(e)

@router.get("/config/nexttrace-server-name")
def get_nexttrace_server_name():
    try:
        return {"server_name": db_manager.get_nexttrace_server_name()}
    except Exception as e:
        handle_exception(e)

class RecordPullDestinationCreate(BaseModel):
    server: str
    database: str
    schema_name: str
    table: str

@router.get("/config/record-pull-destinations")
def get_record_pull_destinations():
    try:
        return {"destinations": db_manager.get_record_pull_destinations()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-destinations", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
def create_record_pull_destination(req: RecordPullDestinationCreate):
    try:
        new_id = db_manager.insert_record_pull_destination(
            server=req.server,
            database=req.database,
            schema_name=req.schema_name,
            table=req.table,
        )
        return {"id": new_id}
    except Exception as e:
        handle_exception(e)

@router.get("/config/relations")
def get_db_relations():
    if os.path.exists(RELATIONS_FILE):
        try:
            with open(RELATIONS_FILE, "r") as f:
                return json.load(f)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Error reading relations: {str(e)}")
    return {}

@router.post("/config/relations", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_admin)])
def save_db_relations(relations: dict):
    try:
        with open(RELATIONS_FILE, "w") as f:
            json.dump(relations, f, indent=4)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error saving relations: {str(e)}")

@router.get("/audit/compare")
def audit_compare(nextrace_db: str, global_db: str, force_refresh: bool = False):
    try:
        res = db_manager.get_audit_comparison(nextrace_db, global_db, force_refresh)
        return res
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

from pydantic import BaseModel
class BlacklistRequest(BaseModel):
    station_ids: list[str]
    database_context: str
    reason: str

class SaveMapRequest(BaseModel):
    rows: list[dict]
    target_db: str

@router.post("/mapping/save-map", dependencies=[Depends(require_admin)])
def mapping_save_map(req: SaveMapRequest):
    try:
        result = db_manager.save_mapping_rows(req.rows, req.target_db)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/mapping/last-record")
def mapping_last_record(db: str, station_id: str):
    try:
        result = db_manager.fetch_last_station_record(db, station_id)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/mapping/schema-variants")
def mapping_schema_variants(db: str, station_id: str):
    try:
        result = db_manager.fetch_schema_variants(db, station_id)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/mapping/delete-group/{group_id}", dependencies=[Depends(require_admin)])
def delete_mapping_group(group_id: int, target_db: str):
    try:
        return db_manager.delete_mapping_for_group(group_id, target_db)
    except Exception as e:
        handle_exception(e)


@router.put("/mapping/update-row/{row_id}", dependencies=[Depends(require_admin)])
def update_mapping_row(row_id: int, body: MappingRowRename, target_db: str):
    try:
        db_manager.update_mapping_row_name(row_id, body.display_name, target_db)
        return {"status": "ok"}
    except Exception as e:
        handle_exception(e)


@router.delete("/mapping/delete-row/{row_id}", dependencies=[Depends(require_admin)])
def delete_mapping_row(row_id: int, target_db: str):
    try:
        db_manager.delete_mapping_row(row_id, target_db)
        return {"status": "ok"}
    except Exception as e:
        handle_exception(e)


@router.post("/audit/blacklist", dependencies=[Depends(require_admin)])
def add_stations_to_blacklist(req: BlacklistRequest):
    try:
        db_manager.add_to_blacklist(
            station_ids=req.station_ids,
            db_context=req.database_context,
            reason=req.reason
        )
        return {"success": True, "message": f"Se omitieron {len(req.station_ids)} estaciones exitosamente."}
    except Exception as e:
        handle_exception(e)


# ─── Quick Query ──────────────────────────────────────────────────────────────

class QuickQueryRequest(BaseModel):
    station_ids: List[str]
    database: str

@router.post("/query/quick")
def quick_query(req: QuickQueryRequest):
    try:
        return db_manager.execute_quick_query(req.station_ids, req.database)
    except Exception as e:
        handle_exception(e)


# ─── Voice Assistant (JARVIS) ─────────────────────────────────────────────────

JARVIS_SYSTEM_PROMPT = """You are JARVIS, an internal voice assistant for the NexTrace Hierarchy Configurator at Nexteer Automotive.
You help manufacturing engineers query and navigate NexTrace production station data.

IMPORTANT RULES:
- Respond ONLY about NexTrace data and app navigation. Never answer off-topic questions.
- Always respond in the SAME language as the user's input (Spanish or English).
- Keep responses SHORT (1-2 sentences max) — they will be read aloud.
- If you run a SQL query, summarize the result conversationally, not as raw data.

DATABASE SCHEMA (SQL Server, always use WITH (NOLOCK)):
- TA_LINE_CELL: ID, NAME — production cells
- TA_ASSEMBLY_DEF: id, Name, Description, Parent, MainSerial, SerialLength — assembly definitions
- TA_LINE_GROUP: id, id_CELL, OP, Description, AssemblyName, isAsmOP_or_FTC, Force_UTT_Check, Force_EmptySerials, PLC_PassValue — operation groups
- TA_LINE_OPERATION: ID, id_GROUP, StationOP, StationID, StationName, Deleted, Complex_FTQ, FTQ_DATA_Result, FTQ_DATA_UTT, DoNotMove — stations

AVAILABLE APP ACTIONS (return one of these in the "action" field if navigation is needed):
navigate_dashboard, navigate_audit, navigate_settings, navigate_workflow, navigate_trace, navigate_trace_input,
open_wizard, open_quick_create_cell, open_quick_create_component, open_quick_query, refresh

OUTPUT FORMAT — respond with valid JSON only:
{
  "response_text": "short spoken response here",
  "action": null or one of the action ids above,
  "sql": null or "SELECT ... WITH (NOLOCK)"
}"""

def _run_assistant_sql(sql: str) -> list:
    try:
        from sqlalchemy import text
        with db_manager.engine.connect() as conn:
            result = conn.execute(text(sql))
            rows = [dict(row._mapping) for row in result.fetchmany(20)]
        return rows
    except Exception as e:
        return [{"error": str(e)}]

@router.post("/assistant/query", response_model=AssistantQueryResponse, dependencies=[Depends(require_admin)])
def assistant_query(req: AssistantQueryRequest):
    import os, json as json_mod
    try:
        import anthropic
    except ImportError:
        raise HTTPException(status_code=503, detail="anthropic package not installed. Run: pip install anthropic")

    api_key = os.environ.get("ANTHROPIC_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=503, detail="ANTHROPIC_API_KEY not set in environment.")

    client = anthropic.Anthropic(api_key=api_key)
    user_msg = f"App context: {req.context}\n\nUser said: {req.text}"

    try:
        message = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=512,
            system=JARVIS_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_msg}],
        )
        raw = message.content[0].text.strip()

        # Strip markdown code fences if present
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]

        parsed = json_mod.loads(raw)
        response_text: str = parsed.get("response_text", "")
        action = parsed.get("action") or None
        sql = parsed.get("sql") or None

        data = None
        if sql:
            rows = _run_assistant_sql(sql)
            data = {"rows": rows}
            # Let the model enrich the response with actual row count if needed
            if not response_text:
                response_text = f"Query returned {len(rows)} results." if req.lang == 'en' else f"La consulta devolvió {len(rows)} resultados."

        return AssistantQueryResponse(
            response_text=response_text,
            action=action,
            data=data,
            lang=req.lang,
        )

    except Exception as e:
        err = str(e)
        fallback = "Sorry, I couldn't process that." if req.lang == 'en' else "Lo siento, no pude procesar eso."
        raise HTTPException(status_code=500, detail=err)


# ─── Create Database from Script ──────────────────────────────────────────────

from fastapi.responses import StreamingResponse as _StreamingResponse
import pathlib as _pathlib
import time as _time
import re as _re_db
import json as _json_db
import asyncio as _asyncio
import datetime as _datetime

class CreateDatabaseRequest(BaseModel):
    db_name: str

@router.post("/config/create-database", dependencies=[Depends(require_admin)])
async def create_database_from_script(req: CreateDatabaseRequest):
    q: _asyncio.Queue = _asyncio.Queue()
    loop = _asyncio.get_event_loop()

    def _put(event: dict):
        loop.call_soon_threadsafe(q.put_nowait, event)

    def _execute():
        try:
            _put({'step': 'init', 'msg': 'Calentando motores...', 'progress': 5})
            _time.sleep(0.9)

            script_path = _pathlib.Path(__file__).parents[4] / 'script.sql'
            _put({'step': 'reading', 'msg': 'Leyendo script SQL...', 'progress': 10})

            raw = script_path.read_bytes()
            sql_text = raw.decode('utf-16') if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else raw.decode('utf-8', errors='replace')

            _put({'step': 'replacing', 'msg': 'Generando scripts...', 'progress': 16})
            _time.sleep(0.4)

            sql_text = sql_text.replace('NexTrace_CD6', req.db_name)

            def _shrink_initial_size(match):
                return 'SIZE = 65536KB' if int(match.group(1)) > 102400 else match.group(0)
            sql_text = _re_db.sub(r'SIZE\s*=\s*(\d+)KB', _shrink_initial_size, sql_text)

            batches = [b.strip() for b in _re_db.split(r'^\s*GO\s*$', sql_text, flags=_re_db.MULTILINE | _re_db.IGNORECASE)]
            batches = [b for b in batches if b.strip()]

            _put({'step': 'parsed', 'msg': f'Scripts listos — {len(batches)} bloques', 'progress': 22})
            _time.sleep(0.3)

            config_uc = DbConfigUseCase(DbConfigRepositoryImpl())
            cfg = config_uc.get_config()

            import pyodbc as _pyodbc_db
            cs = (
                f"DRIVER={{{cfg.driver}}};"
                f"SERVER={cfg.host};"
                f"DATABASE=master;"
                f"UID={cfg.user};"
                f"PWD={cfg.pass_ or ''};"
                f"TrustServerCertificate=yes;"
            )
            try:
                conn = _pyodbc_db.connect(cs, autocommit=True)
            except Exception as e:
                _put({'step': 'error', 'msg': f'Error conectando a SQL Server: {str(e)[:300]}', 'progress': 22, 'error': True})
                return

            cursor = conn.cursor()
            total = len(batches)
            prev_cat = None
            coffee_sent = False

            def _categorize(sql: str):
                s = sql.upper().strip()[:120]
                if 'CREATE DATABASE' in s:
                    return 'db', 'Creando base de datos...'
                if 'CREATE TABLE' in s or 'ALTER TABLE' in s:
                    return 'table', 'Creando tablas...'
                if ('CREATE' in s and 'INDEX' in s) or 'CREATE NONCLUSTERED' in s or 'CREATE CLUSTERED' in s:
                    return 'index', 'Creando índices...'
                if ('CREATE' in s or 'ALTER' in s) and ('PROCEDURE' in s or ' PROC ' in s):
                    return 'sp', 'Creando store procedures...'
                if ('CREATE' in s or 'ALTER' in s) and 'FUNCTION' in s:
                    return 'fn', 'Creando funciones...'
                return 'other', 'Ejecutando configuración...'

            for i, batch in enumerate(batches):
                pct = 23 + int((i / total) * 74)
                cat, label = _categorize(batch)

                if cat != prev_cat:
                    _put({'step': cat, 'msg': label, 'progress': pct})
                    prev_cat = cat

                if not coffee_sent and pct >= 55:
                    coffee_sent = True
                    _put({'step': 'coffee', 'msg': 'Pausa para el cafe', 'progress': 55})
                    _time.sleep(1.5)

                try:
                    cursor.execute(batch)
                except Exception as e:
                    err = str(e)
                    if any(code in err for code in ['1801', '2714', '15025', '15151', '1913', '15023']):
                        continue
                    _put({'step': 'error', 'msg': f'Error critico: {err[:250]}', 'progress': pct, 'error': True})
                    cursor.close()
                    conn.close()
                    return

                if cat == 'db':
                    cursor.execute("SELECT 1 FROM sys.databases WHERE name = ?", req.db_name)
                    if cursor.fetchone() is None:
                        _put({'step': 'error', 'msg': f'CREATE DATABASE no reporto error pero "{req.db_name}" no aparece en sys.databases. Revisar permisos del usuario SQL o rutas de archivo.', 'progress': pct, 'error': True})
                        cursor.close()
                        conn.close()
                        return

            cursor.close()
            conn.close()
            _put({'step': 'done', 'msg': f'Base de datos "{req.db_name}" creada exitosamente', 'progress': 100, 'done': True})

        except Exception as e:
            _put({'step': 'error', 'msg': str(e)[:300], 'progress': 0, 'error': True})
        finally:
            loop.call_soon_threadsafe(q.put_nowait, None)

    async def _stream():
        task = loop.run_in_executor(None, _execute)
        while True:
            try:
                event = await _asyncio.wait_for(q.get(), timeout=4.0)
                if event is None:
                    break
                yield f"data: {_json_db.dumps(event)}\n\n"
            except _asyncio.TimeoutError:
                yield ': keepalive\n\n'
        await task

    return _StreamingResponse(
        _stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ─── Parse Results Executor ────────────────────────────────────────────────────

@router.post("/parse/run", response_model=RunParseResponse, dependencies=[Depends(require_admin)])
def run_parse_results(req: RunParseRequest):
    """
    Ejecuta _TA_PARSE_RESULTS_NHC con los parámetros indicados.
    En modo debug (req.debug=True) el SP hace ROLLBACK al final — no escribe datos.
    """
    if db_manager.is_simulation:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sin conexión a SQL Server. Configure la base de datos primero."
        )

    try:
        engine = db_manager.engine
        stat_op_sql = str(req.stat_op) if req.stat_op is not None else "NULL"

        # Siempre @Debug=0: el SP no hace ROLLBACK interno → buffer ODBC no se limpia.
        # Python controla commit/rollback según req.debug al final de la ejecución.
        sql = (
            f"EXEC dbo._TA_PARSE_RESULTS_NHC "
            f"@TOP = {req.top}, "
            f"@StatOP = {stat_op_sql}, "
            f"@Debug = 0;"
        )

        records: list[RunParseRecord] = []
        total_ms = 0

        _STEP_RE     = _re.compile(r'\[(OK|FALLO|OMITIDO|PENDIENTE|ERROR)\]\s+(\d+)\s+-\s+(.+)')
        _PREFIX_RE   = _re.compile(r'^\[.*?\]\[.*?\]\[SQL Server\]\s*')

        def _parse_detail(lines: list[str]) -> ExecutionDetail | None:
            text = '\n'.join(lines)
            if not text.strip():
                return None

            # ── Traceability INSERT ──
            real_id  = _re.search(r'Inserted _TRACEABILITY ID:\s*(\d+)', text)
            sim_id   = _re.search(r'inserted_Id simulado:\s*(\d+)', text)
            # FTQ fields from the TRACEABILITY INSERT block (second occurrence after marker)
            t_block  = _re.search(r'--- TRACEABILITY INSERT ---(.*?)(?=---|$)', text, _re.S)
            tb = t_block.group(1) if t_block else text
            ftq_res  = _re.search(r'FTQ_Result:\s+(\S+)', tb)
            ftq_desc = _re.search(r'FTQ_Desc:\s*(.*)', tb)
            ftq_eg   = _re.search(r'FTQ_ErrorGroup:\s*(.*)', tb)
            ftq_utt  = _re.search(r'FTQ_UTT:\s*(.*)', tb)
            ftc      = _re.search(r'FTC:\s+(\d+)', tb)
            sql_gen  = _re.search(r'SQL generado \(primeros \d+ chars\):\s*([\s\S]+?)(?=\n---|$)', text)

            tid = int(real_id.group(1)) if real_id else (int(sim_id.group(1)) if sim_id else None)
            traceability = TraceabilityInsertInfo(
                traceability_id = tid,
                is_simulated    = bool(sim_id and not real_id),
                ftq_result      = ftq_res.group(1).strip()   if ftq_res  else None,
                ftq_desc        = ftq_desc.group(1).strip()  if ftq_desc else None,
                ftq_error_group = ftq_eg.group(1).strip()    if ftq_eg   else None,
                ftq_utt         = ftq_utt.group(1).strip()   if ftq_utt  else None,
                ftc             = int(ftc.group(1))          if ftc      else None,
                sql_preview     = sql_gen.group(1).strip()[:500] if sql_gen else None,
            ) if (tid or ftq_res) else None

            # ── Genealogy ──
            asm  = _re.search(r'Assembly_ID:\s+(\d+)', text)
            did  = _re.search(r'Data_ID:\s+(\d+)', text)
            pid  = _re.search(r'Parent_Data_ID:\s+(\d+)', text)
            genealogy = GenealogyInfo(
                assembly_id    = int(asm.group(1)) if asm else None,
                data_id        = int(did.group(1)) if did else None,
                parent_data_id = int(pid.group(1)) if pid else None,
            ) if (asm or did) else None

            # ── Buffer Move ──
            perr  = _re.search(r'Processing_Error guardado:\s+(\d+)', text)
            moved = 'TA_BUFFER_TABLE_DONE' in text
            buffer_move = BufferMoveInfo(
                moved            = moved,
                processing_error = int(perr.group(1)) if perr else None,
            ) if (moved or perr) else None

            if not any([traceability, genealogy, buffer_move]):
                return None

            return ExecutionDetail(
                traceability = traceability,
                genealogy    = genealogy,
                buffer_move  = buffer_move,
            )

        steps: list[ParseStep] = []
        clean_lines: list[str] = []

        # Conexión pyodbc directa. autocommit=False → Python controla la transacción.
        # Con autocommit=True el ROLLBACK interno del SP (@Debug=1) limpiaba el buffer
        # ODBC antes de que Python leyera cursor.messages → RESUMEN siempre vacío.
        _url     = engine.url
        _drv_raw = _url.query.get('driver') or 'ODBC Driver 17 for SQL Server'
        _drv     = (_drv_raw[0] if isinstance(_drv_raw, (list, tuple)) else _drv_raw).replace('+', ' ')
        _srv     = f"{_url.host},{_url.port}" if _url.port else _url.host
        _cs  = (
            f"DRIVER={{{_drv}}};"
            f"SERVER={_srv};"
            f"DATABASE={_url.database};"
            f"UID={_url.username};"
            f"PWD={_url.password or ''};"
        )
        raw_conn = _pyodbc.connect(_cs, autocommit=False)
        try:
            cursor = raw_conn.cursor()
            cursor.execute(sql)

            # Navegar hasta el último result set (timing por registro)
            # En debug=1 hay result sets extra de los SELECT internos del SP hijo
            last_rows    = None
            last_desc    = None
            all_raw_msgs:  list = []
            _seen_count = [0]    # lista para poder mutarla en closure

            def _drain() -> None:
                msgs = getattr(cursor, 'messages', None) or []
                if len(msgs) > _seen_count[0]:
                    all_raw_msgs.extend(msgs[_seen_count[0]:])
                    _seen_count[0] = len(msgs)
                elif len(msgs) < _seen_count[0]:
                    # cursor.messages se resetó — agregar todos como nuevos
                    all_raw_msgs.extend(msgs)
                    _seen_count[0] = len(msgs)

            _drain()   # mensajes emitidos antes del primer result set (capturar antes de fetchall)
            try:
                while True:
                    if cursor.description:
                        try:
                            fetched = cursor.fetchall()
                            desc    = [d[0] for d in cursor.description] if cursor.description else []
                            _drain()
                            if fetched and desc:
                                last_rows = fetched
                                last_desc = desc
                        except Exception:
                            pass
                    try:
                        has_next = cursor.nextset()
                        _drain()
                    except Exception:
                        break
                    if not has_next:
                        break
            except Exception:
                pass

            _drain()   # mensajes finales

            # Capturar mensajes SQL Server (PRINT statements → pasos + detalles)
            for pair in all_raw_msgs:
                text = pair[1] if isinstance(pair, (tuple, list)) and len(pair) > 1 else str(pair)
                clean = _PREFIX_RE.sub('', str(text)).strip()
                clean_lines.append(clean)
                for m in _STEP_RE.finditer(clean):
                    steps.append(ParseStep(
                        status    = m.group(1),
                        step_num  = int(m.group(2)),
                        step_name = m.group(3).strip().rstrip('\r\n'),
                    ))

            # Parsear result set de timing: idX, ID, DurationMs, Timestamp, PLCID, StationID, DataFunction, Serial
            if last_rows and last_desc and "DurationMs" in last_desc:
                dur_idx  = last_desc.index("DurationMs")
                id_idx   = last_desc.index("ID")
                idx_idx  = last_desc.index("idX")
                sid_idx  = last_desc.index("StationID")    if "StationID"    in last_desc else None
                ser_idx  = last_desc.index("Serial")       if "Serial"       in last_desc else None
                ts_idx   = last_desc.index("Timestamp")    if "Timestamp"    in last_desc else None
                dfn_idx  = last_desc.index("DataFunction") if "DataFunction" in last_desc else None

                for row in last_rows:
                    dur = row[dur_idx] if row[dur_idx] is not None else 0
                    records.append(RunParseRecord(
                        idx           = row[idx_idx],
                        id            = row[id_idx],
                        duration_ms   = dur,
                        station_id    = str(row[sid_idx])  if sid_idx  is not None and row[sid_idx]  is not None else None,
                        serial        = str(row[ser_idx])  if ser_idx  is not None and row[ser_idx]  is not None else None,
                        timestamp     = str(row[ts_idx])   if ts_idx   is not None and row[ts_idx]   is not None else None,
                        data_function = str(row[dfn_idx])  if dfn_idx  is not None and row[dfn_idx]  is not None else None,
                    ))
                    total_ms += dur

            if req.debug:
                raw_conn.rollback()
            else:
                raw_conn.commit()
        finally:
            raw_conn.close()

        processed = len(records)
        avg_ms    = round(total_ms / processed, 2) if processed > 0 else 0.0

        # Fallback: si el result set no trajo filas, leer conteos desde PRINT messages
        if processed == 0:
            txt     = '\n'.join(clean_lines)
            m_proc  = _re.search(r'Procesados:\s+(\d+)', txt)
            m_tavg  = _re.search(r'Tiempo promedio:\s+([\d.]+)', txt)
            m_ttot  = _re.search(r'Tiempo total:\s+(\d+)', txt)
            if m_proc:
                processed = int(m_proc.group(1))
                total_ms  = int(m_ttot.group(1)) if m_ttot else total_ms
                avg_ms    = float(m_tavg.group(1)) if m_tavg else (round(total_ms / processed, 2) if processed else 0.0)

        return RunParseResponse(
            processed  = processed,
            avg_ms     = avg_ms,
            total_ms   = total_ms,
            records    = records,
            debug_mode = req.debug,
            steps      = steps,
            detail     = _parse_detail(clean_lines),
            raw_log    = clean_lines,
        )

    except Exception as e:
        handle_exception(e)


# ── Drenado por estación (SSE) ──────────────────────────────────────────────────
# Procesa en lotes _TA_PARSE_RESULTS_NHC @StatOP=<estacion> hasta vaciar el pendiente
# (PROCESSING_ERROR=0) de esa estación, emitiendo progreso en vivo. Requiere que el
# job de produccion "<db> - Parse Results" este deshabilitado (evita duplicados por
# carrera: ni _TA_PARSE_RESULTS ni _TA_PARSE_RESULTS_NHC usan locking hints).

from fastapi import Query as _Query  # noqa: E402

_DRAIN_CANCEL: dict = {}

# Registro en memoria de drenados activos — permite que el frontend "redescubra"
# procesos huérfanos (ej. tras un reload accidental) en vez de perder su visibilidad.
_ACTIVE_DRAINS: dict = {}

# Cursor pyodbc en curso por run_id — _DRAIN_CANCEL solo se revisa ENTRE lotes, así que
# un EXEC colgado (ej. dynamic EXEC lento del SP) lo ignora.
_DRAIN_CURSORS: dict = {}

# @@SPID de la conexión del drain — force-kill ejecuta KILL <spid> desde una conexión
# admin aparte: SQLCancel (cursor.cancel()) solo pide cancelación al driver ODBC y no
# garantiza que SQL Server termine la sesión si está bloqueada; KILL sí la mata de verdad.
_DRAIN_SPIDS: dict = {}


@router.get("/parse/active-drains", dependencies=[Depends(require_admin)])
def get_active_drains():
    return {"drains": list(_ACTIVE_DRAINS.values())}


@router.get("/parse/station-live-stats/{station_op}", dependencies=[Depends(require_admin)])
def get_station_live_stats(
    station_op: int,
    db_name: str = _Query(None),
    date_from: str = _Query(None),
    date_to: str = _Query(None),
):
    """
    Lectura rápida e independiente de la conexión del drain (que puede tardar
    un lote entero en volver a consultar): deja que el frontend refresque
    'With Error' / 'Remaining' bajo demanda (o por polling) mientras un drain
    largo sigue corriendo, en vez de esperar al próximo EXEC del SP.
    date_from/date_to (YYYY-MM-DD, opcionales): acota a un drenado por rango
    (botón "Parse this range" del Data Structure Timeline) — sin ellos, mismo
    comportamiento de siempre (estación completa).
    db_name (opcional): base contra la que corre ESE drain — si no se manda,
    cae a la base activa global (compatibilidad con llamadas viejas).
    """
    if db_manager.is_simulation:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Sin conexión a SQL Server.")
    dt_from = _parse_drain_date(date_from, "date_from")
    dt_to = _parse_drain_date(date_to, "date_to")
    try:
        conn = _pyodbc.connect(_drain_conn_string(db_name), autocommit=True, timeout=20)
        cur = conn.cursor()
        cur.execute(
            "SELECT COUNT(*), SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) "
            "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
            "AND (? IS NULL OR [Timestamp] >= ?) AND (? IS NULL OR [Timestamp] < ?)",
            station_op, dt_from, dt_from, dt_to, dt_to,
        )
        total, pending = cur.fetchone()
        total = total or 0
        pending = pending or 0
        cur.execute(
            "SELECT TOP 8 PROCESSING_ERROR, COUNT(*) AS cnt "
            "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
            "WHERE StationOP = ? AND PROCESSING_ERROR <> 0 "
            "GROUP BY PROCESSING_ERROR ORDER BY cnt DESC",
            station_op,
        )
        breakdown = [{'code': int(r[0]), 'count': int(r[1])} for r in cur.fetchall()]
        conn.close()
        return {
            "remaining": pending,
            "errors_total": max(0, total - pending),
            "error_breakdown": breakdown,
        }
    except Exception as e:
        handle_exception(e)


def _drain_conn_string(db_name: Optional[str] = None) -> str:
    """db_name explícito (opcional): conecta a ESA base, no a la que esté activa
    globalmente ahora mismo — evita que un drain en curso para Ford quede leyendo
    GM (u otra base) solo porque el usuario cambió la base activa de la app mientras
    el drain seguía corriendo."""
    _url = db_manager.engine.url
    _drv_raw = _url.query.get('driver') or 'ODBC Driver 17 for SQL Server'
    _drv = (_drv_raw[0] if isinstance(_drv_raw, (list, tuple)) else _drv_raw).replace('+', ' ')
    _srv = f"{_url.host},{_url.port}" if _url.port else _url.host
    return (
        f"DRIVER={{{_drv}}};SERVER={_srv};DATABASE={db_name or _url.database};"
        f"UID={_url.username};PWD={_url.password or ''};"
    )


def _parse_drain_date(value: Optional[str], field_name: str):
    """YYYY-MM-DD -> datetime, o None. Usado para acotar drain_station/station-live-stats
    a un rango (botón "Parse this range" del Data Structure Timeline)."""
    if not value:
        return None
    try:
        return _datetime.datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{field_name} inválido, usar YYYY-MM-DD")


def _parse_job_name(db_name) -> str:
    job_prefix = (db_name or 'NexTrace CD6').replace('_', ' ')
    return f"{job_prefix} - Parse Results"


def _is_parse_job_enabled(db_name) -> bool:
    """Reusa db_manager.get_sql_agent_jobs() (ya usado por /config/agent-jobs) en vez de abrir otra conexión msdb."""
    job_name = _parse_job_name(db_name)
    jobs = db_manager.get_sql_agent_jobs()
    return any(j.get('name') == job_name and j.get('enabled') for j in jobs)


class DrainCancelRequest(BaseModel):
    run_id: str


@router.post("/parse/drain-station/cancel", dependencies=[Depends(require_admin)])
def cancel_drain_station(req: DrainCancelRequest):
    _DRAIN_CANCEL[req.run_id] = True
    return {"ok": True}


@router.post("/parse/drain-station/force-kill", dependencies=[Depends(require_admin)])
def force_kill_drain_station(req: DrainCancelRequest):
    """Mata la sesión SQL Server del drenado (KILL <spid>) cuando cancel() normal no surte
    efecto porque el lote actual sigue ejecutando. Las filas ya commiteadas no se pierden;
    el resto queda pendiente para el próximo drenado."""
    _DRAIN_CANCEL[req.run_id] = True
    spid = _DRAIN_SPIDS.get(req.run_id)
    if spid is None:
        # Ya no hay sesión activa (terminó/erroró justo antes de este click) — no es un fallo.
        return {"ok": True, "already_stopped": True}
    try:
        conn = _pyodbc.connect(_drain_conn_string(), autocommit=True, timeout=10)
        try:
            conn.cursor().execute(f"KILL {int(spid)}")
        finally:
            conn.close()
    except Exception as e:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, f"Error matando SPID {spid}: {str(e)[:300]}")
    return {"ok": True}


@router.get("/parse/drain-station", dependencies=[Depends(require_admin)])
async def drain_station(
    station_op: int,
    run_id: str,
    db_name: str = _Query(None),
    chunk_size: int = _Query(500, ge=10, le=2500),
    date_from: str = _Query(None),
    date_to: str = _Query(None),
):
    """
    SSE: drena el pendiente (PROCESSING_ERROR=0) de una estación en lotes de
    _TA_PARSE_RESULTS_NHC, emitiendo {processed_total, errors_total, remaining} por lote.
    date_from/date_to (YYYY-MM-DD, opcionales): acota el drenado a [Timestamp] en ese
    rango — botón "Parse this range" del Data Structure Timeline. Sin ellos, estación completa.
    """
    if db_manager.is_simulation:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sin conexión a SQL Server.")

    dt_from = _parse_drain_date(date_from, "date_from")
    dt_to = _parse_drain_date(date_to, "date_to")

    if _is_parse_job_enabled(db_name):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"El job '{_parse_job_name(db_name)}' sigue activo. Desactívalo antes de drenar manualmente.",
        )

    _DRAIN_CANCEL.pop(run_id, None)

    q: _asyncio.Queue = _asyncio.Queue()
    loop = _asyncio.get_event_loop()

    def _put(event: dict):
        loop.call_soon_threadsafe(q.put_nowait, event)

    def _execute():
        try:
            conn = _pyodbc.connect(_drain_conn_string(db_name), autocommit=True, timeout=30)
        except Exception as e:
            _put({'done': True, 'error': True, 'msg': f'Error conectando a SQL Server: {str(e)[:300]}'})
            return

        cur = conn.cursor()
        _DRAIN_CURSORS[run_id] = cur
        try:
            _DRAIN_SPIDS[run_id] = int(cur.execute("SELECT @@SPID").fetchone()[0])
        except Exception:
            pass
        processed_total = 0
        errors_total = 0
        stalled = 0
        MAX_ITER = 5000

        def _counts():
            """(pendientes PROCESSING_ERROR=0, total filas) de la estación — ambos cubiertos por
            el índice IX_TA_BUF_StationOP_ProcError (StationOP, PROCESSING_ERROR). Si hay
            date_from/date_to, acota también por [Timestamp] (drenado por rango) — predicados
            NULL-gated, mismo plan cuando no se usa rango."""
            cur.execute(
                "SELECT COUNT(*), SUM(CASE WHEN PROCESSING_ERROR = 0 THEN 1 ELSE 0 END) "
                "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
                "AND (? IS NULL OR [Timestamp] >= ?) AND (? IS NULL OR [Timestamp] < ?)",
                station_op, dt_from, dt_from, dt_to, dt_to,
            )
            total, pending = cur.fetchone()
            return total or 0, pending or 0

        def _error_breakdown():
            """Top códigos de error actuales de la estación — misma idea que Mapping Audit,
            para ver EN VIVO qué está fallando sin esperar a que termine el drenado."""
            cur.execute(
                "SELECT TOP 8 PROCESSING_ERROR, COUNT(*) AS cnt "
                "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) "
                "WHERE StationOP = ? AND PROCESSING_ERROR <> 0 "
                "GROUP BY PROCESSING_ERROR ORDER BY cnt DESC",
                station_op,
            )
            return [{'code': int(r[0]), 'count': int(r[1])} for r in cur.fetchall()]

        def _track(remaining_now: int, breakdown=None):
            _ACTIVE_DRAINS[run_id] = {
                'run_id': run_id, 'station_op': station_op, 'db_name': db_name,
                'processed_total': processed_total, 'errors_total': errors_total,
                'remaining': remaining_now, 'error_breakdown': breakdown or [],
                'date_from': date_from, 'date_to': date_to,
            }

        try:
            total_before, remaining = _counts()
            errors_total = max(0, total_before - remaining)
            breakdown = _error_breakdown()
            _track(remaining, breakdown)
            _put({'processed_total': 0, 'errors_total': errors_total, 'remaining': remaining, 'error_breakdown': breakdown})

            iteration = 0
            while remaining > 0 and iteration < MAX_ITER:
                iteration += 1
                if _DRAIN_CANCEL.get(run_id):
                    _put({'done': True, 'cancelled': True, 'processed_total': processed_total,
                          'errors_total': errors_total, 'remaining': remaining})
                    return

                remaining_before = remaining

                try:
                    cur.execute(
                        "EXEC dbo._TA_PARSE_RESULTS_NHC @TOP=?, @StatOP=?, @Debug=0, "
                        "@ReturnDetails=0, @DateFrom=?, @DateTo=?;",
                        chunk_size, station_op, dt_from, dt_to,
                    )
                    # Drenar todos los result sets del EXEC antes de volver a consultar
                    while True:
                        if cur.description:
                            try:
                                cur.fetchall()
                            except Exception:
                                pass
                        try:
                            if not cur.nextset():
                                break
                        except Exception:
                            break
                except Exception as e:
                    _put({'done': True, 'error': True, 'msg': f'Error ejecutando SP: {str(e)[:300]}',
                          'processed_total': processed_total, 'errors_total': errors_total, 'remaining': remaining})
                    return

                total_after, remaining = _counts()

                # chunk_success = filas que de verdad se insertaron en _TRACEABILITY y se
                # borraron de TA_BUFFER_TABLE (la tabla encogió). chunk_attempted = filas que
                # salieron del bucket PROCESSING_ERROR=0 (éxito + recién marcadas con error) —
                # se usa solo para detectar estancamiento (ningún avance en este lote).
                chunk_success = max(0, total_before - total_after)
                chunk_attempted = max(0, remaining_before - remaining)

                stalled = 0 if chunk_attempted > 0 else stalled + 1
                # Backoff antes del próximo intento: la mayoría de los "sin avance" son
                # contención transitoria (otros jobs de Parse Results del mismo servidor
                # corriendo cada minuto sobre otras bases) — un pequeño respiro suele
                # alcanzar para que se libere. Crece con cada intento fallido (1s, 2s, 3s...).
                if stalled > 0:
                    for _ in range(min(stalled, 5)):
                        if _DRAIN_CANCEL.get(run_id):
                            break
                        _time.sleep(1)
                processed_total += chunk_success
                # Vivo, no acumulado: si mientras tanto se resetearon errores desde el Fix
                # Wizard (Fix now), esas filas vuelven a PROCESSING_ERROR=0 y dejan de contar
                # acá de inmediato, en vez de quedar sumadas para siempre en el total del run.
                errors_total = max(0, total_after - remaining)
                total_before = total_after
                breakdown = _error_breakdown()
                _track(remaining, breakdown)

                _put({
                    'processed_total': processed_total,
                    'errors_total': errors_total,
                    'remaining': remaining,
                    'chunk_attempted': chunk_attempted,
                    'error_breakdown': breakdown,
                })

                # Umbral alto (antes 3): "sin avance" casi siempre es contención transitoria
                # de otro job en el mismo servidor, no un bloqueo permanente — con el backoff
                # de arriba, unos pocos reintentos suelen bastar para pasarlo solos.
                if stalled >= 20:
                    _put({'done': True, 'stalled': True, 'processed_total': processed_total,
                          'errors_total': errors_total, 'remaining': remaining})
                    return

            _put({'done': True, 'processed_total': processed_total, 'errors_total': errors_total,
                  'remaining': remaining})
        finally:
            cur.close()
            conn.close()
            _DRAIN_CANCEL.pop(run_id, None)
            _ACTIVE_DRAINS.pop(run_id, None)
            _DRAIN_CURSORS.pop(run_id, None)
            _DRAIN_SPIDS.pop(run_id, None)

    async def _stream():
        task = loop.run_in_executor(None, _execute)
        while True:
            try:
                event = await _asyncio.wait_for(q.get(), timeout=4.0)
                yield f"data: {_json_db.dumps(event)}\n\n"
                if event.get('done'):
                    break
            except _asyncio.TimeoutError:
                yield ': keepalive\n\n'
        await task

    return _StreamingResponse(
        _stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

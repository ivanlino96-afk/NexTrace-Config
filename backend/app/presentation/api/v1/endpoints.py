from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy import text
from collections import deque
from typing import List, Optional
from contextlib import closing, suppress
import logging
from threading import Lock

from ....data.database import get_db_session, db_manager
from ....data.repositories.server_health_repository import ServerHealthRepository
from ....data.repositories.process_monitor_repository import ProcessMonitorRepository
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
    ProcessMonitorUseCase,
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
    DbConfigSchema, SwitchSiteRequest, DashboardMetricsResponse, ServerHealthResponse, ProcessMonitorResponse,
    DashboardKpiSnapshotRequest, DashboardKpiSnapshotResponse,
    StationReadyUpdateRequest, StationReadyStateResponse,
    AssistantQueryRequest, AssistantQueryResponse,
    RunParseRequest, RunParseResponse, RunParseRecord, ParseStep,
    ExecutionDetail, TraceabilityInsertInfo, GenealogyInfo, BufferMoveInfo,
    StationFieldsUpdateRequest,
    GroupComponentItem, GroupComponentsResponse,
    MappingRowRename,
    IndividualRecordPullJobRequest, IndividualRecordPullSourceRequest,
)
from ....domain.entities import (
    AssemblyDef, LineGroup, LineOperation, DbConfig,
    IndividualRecordPullJobCreated, IndividualRecordPullJobSetup,
    IndividualRecordPullSourceChange, IndividualRecordPullSourceState,
)
from ....domain.exceptions import EntityInUseError
from ....core.security import require_admin
from ....core.process_connection import (
    DEADLOCK_RETRY_DELAYS, PROCESS_RETRY_DELAYS, is_deadlock_error, is_process_connection_error,
)

router = APIRouter()
logger = logging.getLogger(__name__)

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
            
    if (
        is_process_connection_error(e)
        or isinstance(e, (OperationalError, _pyodbc.OperationalError))
        or "shared memory connection failure" in err_str.lower()
        or "timeout" in err_str.lower()
    ):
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

def get_process_monitor_usecase(session: Session = Depends(get_db_session)) -> ProcessMonitorUseCase:
    return ProcessMonitorUseCase(ProcessMonitorRepository(session))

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
        return _config_response(config_uc.get_config(), config_uc.list_sites())
    except Exception as e:
        handle_exception(e)


def _config_response(cfg: DbConfig, sites) -> dict:
    return {
        "host": cfg.host,
        "port": cfg.port,
        "database": cfg.database,
        "user": cfg.user,
        "pass": cfg.pass_,
        "driver": cfg.driver,
        "status": cfg.status,
        "isSimulation": cfg.is_simulation,
        "availableDatabases": cfg.available_databases,
        "sites": [
            {"id": s.id, "name": s.name, "databases": s.databases, "active": s.active}
            for s in sites
        ],
    }


@router.post("/config/switch-site", response_model=DbConfigSchema, dependencies=[Depends(require_admin)])
def switch_site(body: SwitchSiteRequest, config_uc: DbConfigUseCase = Depends(get_config_usecase)):
    try:
        cfg = config_uc.switch_site(body.site_id)
        return _config_response(cfg, config_uc.list_sites())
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
from ....core.config import DATA_DIR

RELATIONS_FILE = str(DATA_DIR / "db_relations.json")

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

@router.get("/config/process-monitor", response_model=ProcessMonitorResponse)
def get_process_monitor(
    response: Response,
    include_history: bool = False,
    use_case: ProcessMonitorUseCase = Depends(get_process_monitor_usecase),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        return use_case.get_snapshot(include_history)
    except SQLAlchemyError:
        logger.exception("Could not read the Process Monitor")
        raise HTTPException(status_code=503, detail="SQL process activity is unavailable.")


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
def get_record_pull_pending_counts(group_id: int, include_total: bool = False):
    try:
        return db_manager.get_record_pull_pending_counts(group_id, include_total=include_total)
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

@router.post("/config/record-pull-groups/individual-job", status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(require_admin)])
def create_individual_record_pull_job(
    req: IndividualRecordPullJobRequest,
    use_case: DbConfigUseCase = Depends(get_config_usecase),
) -> IndividualRecordPullJobCreated:
    try:
        return use_case.create_individual_record_pull_job(IndividualRecordPullJobSetup(**req.model_dump()))
    except Exception as e:
        handle_exception(e)


@router.patch("/config/record-pull-groups/{group_id}/individual-source", dependencies=[Depends(require_admin)])
def update_individual_record_pull_source(
    group_id: int,
    req: IndividualRecordPullSourceRequest,
    use_case: DbConfigUseCase = Depends(get_config_usecase),
) -> IndividualRecordPullSourceState:
    try:
        return use_case.update_individual_record_pull_source(
            group_id, IndividualRecordPullSourceChange(**req.model_dump()),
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

@router.post("/query/quick", dependencies=[Depends(require_admin)])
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
import hashlib as _hashlib
from ....data.drain_state_store import DrainStateStore as _DrainStateStore

_DRAIN_CANCEL: dict = {}

# Registro en memoria de drenados activos — permite que el frontend "redescubra"
# procesos huérfanos (ej. tras un reload accidental) en vez de perder su visibilidad.
_ACTIVE_DRAINS: dict = {}
_DRAIN_RUNS: dict = {}
_DRAIN_QUEUE: list[str] = []
_DRAIN_TASKS: set = set()
_DRAIN_RATE_BATCHES = 5
_DRAIN_ERROR_12_PAUSE_LIMIT = 5000

class _DrainCursor:
    """Keep SQLCancel from racing with rollback or cursor teardown."""

    def __init__(self, cursor: _pyodbc.Cursor):
        self._cursor: _pyodbc.Cursor | None = cursor
        self._lock = Lock()

    def cancel(self) -> None:
        with self._lock:
            if self._cursor is not None:
                try:
                    self._cursor.cancel()
                except _pyodbc.Error as error:
                    logger.warning("Drain SQLCancel failed (SQLSTATE %s)", error.args[0] if error.args else "unknown")

    def detach(self) -> None:
        with self._lock:
            self._cursor = None


_DRAIN_CURSORS: dict[str, _DrainCursor] = {}

# The administrative fallback verifies this session before issuing KILL.
_DRAIN_SPIDS: dict = {}
_DRAIN_STORE = _DrainStateStore(DATA_DIR / 'drain_state.db')


def _drain_application_name(run_id: str) -> str:
    return 'NHC_DRAIN_' + _hashlib.sha256(run_id.encode('utf-8')).hexdigest()


def _drain_server_identity() -> str:
    url = db_manager.engine.url
    return f'{url.host or ""}:{url.port or ""}'.casefold()


class _PreviousDrainSessionActive(HTTPException):
    def __init__(self):
        super().__init__(status.HTTP_409_CONFLICT, 'La sesión SQL anterior sigue activa. Espera a que termine antes de reanudar.')


def _verify_recovery_session(run_id: str, saved: dict, db_name: str) -> None:
    if saved.get('server') != _drain_server_identity():
        raise HTTPException(status.HTTP_409_CONFLICT, 'El servidor actual no coincide con el drenado guardado.')
    try:
        conn = _pyodbc.connect(_drain_conn_string(db_name), autocommit=True, timeout=10)
        try:
            cur = conn.cursor()
            cur.execute("SELECT HAS_PERMS_BY_NAME(NULL, NULL, 'VIEW SERVER STATE'), HAS_PERMS_BY_NAME(NULL, NULL, 'VIEW SERVER PERFORMANCE STATE')")
            permissions = cur.fetchone()
            if not permissions or not any(permissions):
                raise HTTPException(status.HTTP_403_FORBIDDEN, 'Se necesita permiso para verificar sesiones SQL antes de reanudar.')
            # ODBC can keep a closed connection visible in its pool after the worker exits.
            cur.execute("""
                SELECT COUNT(*)
                FROM sys.dm_exec_sessions s WITH (NOLOCK)
                WHERE s.program_name = ?
                  AND (s.status NOT IN ('sleeping', 'dormant')
                       OR s.open_transaction_count > 0
                       OR EXISTS (SELECT 1 FROM sys.dm_exec_requests r WITH (NOLOCK) WHERE r.session_id = s.session_id))
            """, _drain_application_name(run_id))
            if cur.fetchone()[0]:
                raise _PreviousDrainSessionActive()
        finally:
            conn.close()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f'No se pudo verificar la sesión anterior: {str(e)[:200]}')


@router.get("/parse/active-drains", dependencies=[Depends(require_admin)])
def get_active_drains():
    saved = _DRAIN_STORE.unfinished()
    interrupted = [
        {**item, 'interrupted': item['state'] != 'paused', 'paused': item['state'] == 'paused'}
        for item in saved if item['run_id'] not in _ACTIVE_DRAINS
    ]
    return {"drains": list(_ACTIVE_DRAINS.values()) + interrupted}


def _read_drain_buffer_stats(cur, station_op: int, dt_from, dt_to) -> dict:
    cur.execute(
        "SELECT PROCESSING_ERROR, COUNT_BIG(*) AS cnt "
        "FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? "
        "AND (? IS NULL OR [Timestamp] >= ?) AND (? IS NULL OR [Timestamp] < ?) "
        "GROUP BY PROCESSING_ERROR ORDER BY cnt DESC, PROCESSING_ERROR",
        station_op, dt_from, dt_from, dt_to, dt_to,
    )
    remaining = 0
    errors_total = 0
    breakdown = []
    for code, count in cur.fetchall():
        if code == 0:
            remaining = count
        else:
            errors_total += count
            if code is not None:
                breakdown.append({'code': int(code), 'count': int(count)})
    return {'remaining': remaining, 'errors_total': errors_total, 'error_breakdown': breakdown}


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
    date_from/date_to (fecha o fecha y hora, opcionales): acota a un drenado por rango
    (botón "Parse this range" del Data Structure Timeline) — sin ellos, mismo
    comportamiento de siempre (estación completa).
    db_name (opcional): base contra la que corre ESE drain — si no se manda,
    cae a la base activa global (compatibilidad con llamadas viejas).
    """
    if db_manager.is_simulation:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Sin conexión a SQL Server.")
    dt_from, dt_to = _parse_drain_bounds(date_from, date_to)
    try:
        with closing(_pyodbc.connect(_drain_conn_string(db_name), autocommit=True, timeout=20)) as conn:
            return _read_drain_buffer_stats(conn.cursor(), station_op, dt_from, dt_to)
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
    """Fecha o fecha y hora sin zona horaria, con precisión máxima de milisegundos."""
    if not value:
        return None
    try:
        if not _re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)?", value):
            raise ValueError
        return _datetime.datetime.fromisoformat(value)
    except ValueError:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{field_name} inválido, usar YYYY-MM-DD o YYYY-MM-DDTHH:MM:SS[.mmm]")


def _parse_drain_bounds(date_from: Optional[str], date_to: Optional[str]):
    dt_from = _parse_drain_date(date_from, "date_from")
    dt_to = _parse_drain_date(date_to, "date_to")
    if dt_from is not None and dt_to is not None and dt_from >= dt_to:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "date_from debe ser anterior a date_to")
    return dt_from, dt_to


def _drain_ranges_overlap(a_from, a_to, b_from, b_to) -> bool:
    return ((a_from is None or b_to is None or a_from < b_to)
            and (b_from is None or a_to is None or b_from < a_to))


def _drain_conflicts(station_op: int, db_name: str, bounds: tuple, other_op: int, other_db: str, other_bounds: tuple) -> bool:
    return (station_op == other_op and db_name.casefold() == other_db.casefold()
            and _drain_ranges_overlap(*bounds, *other_bounds))


def _parse_job_name(db_name) -> str:
    job_prefix = (db_name or 'NexTrace CD6').replace('_', ' ')
    return f"{job_prefix} - Parse Results"


def _can_retry_drain(event: dict | None) -> bool:
    return bool(event and event.get('done') and not event.get('cancelled') and (event.get('error') or event.get('stalled') or event.get('paused')))


def _is_parse_job_enabled(db_name) -> bool:
    """Reusa db_manager.get_sql_agent_jobs() (ya usado por /config/agent-jobs) en vez de abrir otra conexión msdb."""
    job_name = _parse_job_name(db_name)
    jobs = db_manager.get_sql_agent_jobs()
    return any(j.get('name') == job_name and j.get('enabled') for j in jobs)


class DrainCancelRequest(BaseModel):
    run_id: str


@router.post("/parse/drain-station/pause", dependencies=[Depends(require_admin)])
async def pause_drain_station(req: DrainCancelRequest):
    run = _ACTIVE_DRAINS.get(req.run_id)
    if run is None or _DRAIN_RUNS[req.run_id].get('finished_at') is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Drenado activo no encontrado.')
    run['pause_requested'] = True
    return {'ok': True}


@router.post("/parse/drain-station/cancel", dependencies=[Depends(require_admin)])
def cancel_drain_station(req: DrainCancelRequest, background_tasks: BackgroundTasks):
    active = _request_drain_stop(req.run_id)
    if active is not None and _ACTIVE_DRAINS.get(req.run_id) is active:
        command = _DRAIN_CURSORS.get(req.run_id)
        if command is not None:
            background_tasks.add_task(command.cancel)
    return {"ok": True}


def _request_drain_stop(run_id: str) -> dict | None:
    active = _ACTIVE_DRAINS.get(run_id)
    if active is None:
        saved = _DRAIN_STORE.get(run_id)
        if saved and saved.get('state') == 'finished':
            return None
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Drenado activo no encontrado.')
    requested_at = active.get('cancel_requested_at') or int(_time.time() * 1000)
    changes = {'cancel_requested': True, 'cancel_requested_at': requested_at}
    _DRAIN_CANCEL[run_id] = True
    active.update(changes)
    _DRAIN_STORE.update(run_id, changes)
    return active


@router.post("/parse/drain-station/discard-recovery", dependencies=[Depends(require_admin)])
def discard_drain_recovery(req: DrainCancelRequest):
    if req.run_id in _ACTIVE_DRAINS:
        raise HTTPException(status.HTTP_409_CONFLICT, 'El drenado está activo en esta instancia.')
    saved = _DRAIN_STORE.get(req.run_id)
    if not saved or saved.get('state') not in ('queued', 'running', 'interrupted', 'paused'):
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Drenado interrumpido no encontrado.')
    _verify_recovery_session(req.run_id, saved, saved['db_name'])
    _DRAIN_STORE.update(req.run_id, {'state': 'dismissed'})
    _DRAIN_RUNS.pop(req.run_id, None)
    return {'ok': True}


@router.post("/parse/drain-station/force-kill", dependencies=[Depends(require_admin)])
def force_kill_drain_station(req: DrainCancelRequest):
    """Mata la sesión SQL Server del drenado (KILL <spid>) cuando cancel() normal no surte
    efecto porque el lote actual sigue ejecutando. Las filas ya commiteadas no se pierden;
    el resto queda pendiente para el próximo drenado."""
    run_id = req.run_id
    active = _request_drain_stop(run_id)
    if active is None:
        return {"ok": True, "kill_sent": False}
    saved = _DRAIN_STORE.get(run_id)
    if not saved or saved.get('server') != _drain_server_identity():
        raise HTTPException(status.HTTP_409_CONFLICT, 'El servidor actual no coincide con el drenado guardado.')
    spid = _DRAIN_SPIDS.get(run_id)
    try:
        conn = _pyodbc.connect(_drain_conn_string(active['db_name']), autocommit=True, timeout=10)
        try:
            conn.timeout = 8
            cur = conn.cursor()
            cur.execute("""
                SET NOCOUNT ON;
                DECLARE @expected int = ?, @target int, @sent bit = 0;
                SELECT TOP (1) @target = s.session_id
                FROM sys.dm_exec_sessions s WITH (NOLOCK)
                WHERE s.program_name = ? AND s.database_id = DB_ID()
                  AND s.session_id <> @@SPID
                  AND (s.session_id = @expected OR
                    (@expected IS NULL AND (s.open_transaction_count > 0 OR EXISTS (
                        SELECT 1 FROM sys.dm_exec_requests r WITH (NOLOCK) WHERE r.session_id = s.session_id
                    ))));
                IF @target IS NOT NULL
                BEGIN
                    DECLARE @statement nvarchar(32) = N'KILL ' + CONVERT(nvarchar(12), @target);
                    EXEC (@statement);
                    SET @sent = 1;
                END;
                SELECT @sent;
            """, spid, _drain_application_name(run_id))
            kill_sent = bool(cur.fetchone()[0])
        finally:
            conn.close()
    except Exception as e:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, f'No se pudo terminar la sesión SQL: {str(e)[:300]}') from e
    return {"ok": True, "kill_sent": kill_sent}


@router.get("/parse/drain-station", dependencies=[Depends(require_admin)])
async def drain_station(
    station_op: int,
    run_id: str,
    db_name: str = _Query(None),
    chunk_size: int = _Query(500, ge=10, le=2500),
    date_from: str = _Query(None),
    date_to: str = _Query(None),
    queue: bool = False,
    recover: bool = False,
    reconnect: bool = False,
    retry_id: Optional[str] = None,
    snapshot: bool = False,
):
    """
    SSE: drena el pendiente (PROCESSING_ERROR=0) de una estación en lotes de
    _TA_PARSE_RESULTS_NHC, emitiendo {processed_total, errors_total, remaining} por lote.
    date_from/date_to (fecha o fecha y hora, opcionales): acota el drenado a [Timestamp] en ese
    rango — botón "Parse this range" del Data Structure Timeline. Sin ellos, estación completa.
    """
    if db_manager.is_simulation:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sin conexión a SQL Server.")

    db_name = db_name or db_manager.engine.url.database
    dt_from, dt_to = _parse_drain_bounds(date_from, date_to)

    now = _time.monotonic()
    for old_id, old_run in list(_DRAIN_RUNS.items()):
        if old_run.get('finished_at') is not None and now - old_run['finished_at'] > 86400:
            del _DRAIN_RUNS[old_id]
    identity = (station_op, db_name, chunk_size, date_from, date_to, queue)
    existing = _DRAIN_RUNS.get(run_id)
    if existing is not None:
        if existing["identity"] != identity:
            raise HTTPException(status.HTTP_409_CONFLICT, "El identificador de drenado ya está en uso.")
        if recover and retry_id and retry_id != existing.get('retry_id') and _can_retry_drain(existing.get('event')):
            previous_task = existing['task']
            try:
                await _asyncio.shield(previous_task)
            except _asyncio.CancelledError:
                if not previous_task.cancelled():
                    raise
            existing = _DRAIN_RUNS.get(run_id)

    if existing is not None:
        if existing['identity'] != identity:
            raise HTTPException(status.HTTP_409_CONFLICT, 'El identificador de drenado ya está en uso.')
        can_recover = existing['state'] == 'interrupted' and (retry_id is None or retry_id != existing.get('retry_id'))
        can_retry = bool(retry_id and retry_id != existing.get('retry_id') and _can_retry_drain(existing.get('event')))
    else:
        can_recover = can_retry = False

    if existing is not None and not (recover and (can_recover or can_retry)):
        if snapshot:
            return dict(_ACTIVE_DRAINS.get(run_id) or existing['event'] or {})

        async def _follow():
            version = -1
            ticks = 0
            while True:
                current = existing
                if current["version"] != version:
                    version = current["version"]
                    event = current["event"]
                    if event is not None:
                        yield f"data: {_json_db.dumps(event)}\n\n"
                        if event.get("done"):
                            return
                else:
                    ticks += 1
                    if ticks % 4 == 0:
                        yield ': keepalive\n\n'
                await _asyncio.sleep(1)

        return _StreamingResponse(
            _follow(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    saved = _DRAIN_STORE.get(run_id)
    if saved:
        saved_identity = (saved['station_op'], saved['db_name'], saved['chunk_size'], saved.get('date_from'), saved.get('date_to'), saved['queue'])
        if saved_identity != identity:
            raise HTTPException(status.HTTP_409_CONFLICT, 'Los parámetros no coinciden con el drenado guardado.')
        terminal_event = saved.get('terminal_event')
        retrying_failure = bool(
            saved['state'] == 'finished' and recover and retry_id
            and retry_id != saved.get('retry_id') and _can_retry_drain(terminal_event)
        )
        same_attempt = saved['state'] in ('interrupted', 'paused') and retry_id and retry_id == saved.get('retry_id')
        if terminal_event and not retrying_failure and (saved['state'] == 'finished' or same_attempt or (saved['state'] == 'paused' and not recover)):
            if snapshot:
                return terminal_event

            async def _replay():
                yield f"data: {_json_db.dumps(terminal_event)}\n\n"
            return _StreamingResponse(_replay(), media_type="text/event-stream")
        if not recover or (not retrying_failure and saved['state'] not in ('running', 'queued', 'interrupted', 'paused')):
            raise HTTPException(status.HTTP_409_CONFLICT, 'Este identificador ya pertenece a un drenado guardado.')
        if saved.get('cancel_requested'):
            raise HTTPException(status.HTTP_409_CONFLICT, 'Este drenado tenía una cancelación pendiente y no puede reanudarse.')
        _verify_recovery_session(run_id, saved, db_name)
    elif recover and not reconnect:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'No existe un drenado interrumpido con ese identificador.')

    for other in _DRAIN_STORE.unfinished():
        if (other['run_id'] != run_id and other['run_id'] not in _ACTIVE_DRAINS
                and other.get('server') == _drain_server_identity()
                and _drain_conflicts(station_op, db_name, (dt_from, dt_to), other['station_op'], other['db_name'],
                                     _parse_drain_bounds(other.get('date_from'), other.get('date_to')))):
            if not recover:
                raise HTTPException(status.HTTP_409_CONFLICT, 'Hay un drenado interrumpido de esta operación. Revísalo en Processes antes de iniciar otro.')
            _verify_recovery_session(other['run_id'], other, db_name)

    if not queue and any(run.get('state') == 'running'
                         and _drain_conflicts(station_op, db_name, (dt_from, dt_to), run['identity'][0], run['identity'][1], run['bounds'])
                         for run in _DRAIN_RUNS.values()):
        raise HTTPException(status.HTTP_409_CONFLICT, 'Ya existe un drenado activo para esta operación y base en un rango que se traslapa.')

    try:
        job_enabled = _is_parse_job_enabled(db_name)
    except Exception as error:
        if is_process_connection_error(error):
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, 'No se pudo consultar el job de Parse Results.') from error
        raise
    if job_enabled:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"El job '{_parse_job_name(db_name)}' sigue activo. Desactívalo antes de drenar manualmente.",
        )

    previous_processed = saved.get('processed_total', 0) if saved else 0
    started_at = None if queue else (saved or {}).get('started_at') or int(_time.time() * 1000)
    saved_record = {
        'run_id': run_id, 'station_op': station_op, 'db_name': db_name,
        'server': _drain_server_identity(), 'chunk_size': chunk_size, 'queue': queue,
        'date_from': date_from, 'date_to': date_to, 'state': 'queued' if queue else 'running',
        'processed_total': previous_processed, 'errors_total': saved.get('errors_total', 0) if saved else 0,
        'remaining': saved.get('remaining', 0) if saved else 0,
        'initial_remaining': saved.get('initial_remaining') if saved else None,
        'error_breakdown': saved.get('error_breakdown', []) if saved else [],
        'buffer_total': saved.get('buffer_total') if saved else None,
        'started_at': started_at, 'cancel_requested': False, 'retry_id': retry_id,
    }
    try:
        _DRAIN_STORE.put(run_id, saved_record)
    except Exception as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f'No se pudo guardar el drenado: {str(e)[:200]}')

    _DRAIN_CANCEL.pop(run_id, None)
    running_count = sum(1 for run in _DRAIN_RUNS.values() if run.get("state") == "running")
    if not queue:
        for waiting_id in _DRAIN_QUEUE:
            _DRAIN_RUNS[waiting_id]["capacity"] += 1
    _DRAIN_RUNS[run_id] = {
        "identity": identity, "bounds": (dt_from, dt_to), "event": None, "version": 0, "finished_at": None,
        "state": "queued" if queue else "running", "capacity": max(1, running_count),
        "started_at": started_at, "retry_id": retry_id,
    }
    if queue:
        _DRAIN_QUEUE.append(run_id)
    _ACTIVE_DRAINS[run_id] = {
        'run_id': run_id, 'station_op': station_op, 'db_name': db_name,
        'processed_total': previous_processed, 'errors_total': saved_record['errors_total'], 'remaining': saved_record['remaining'],
        'initial_remaining': saved_record['initial_remaining'],
        'error_breakdown': saved_record['error_breakdown'], 'date_from': date_from, 'date_to': date_to,
        'queue': queue, 'chunk_size': chunk_size,
        'queued': queue, 'starting': not queue, 'started_at': _DRAIN_RUNS[run_id]["started_at"],
        'recent_records_per_minute': None,
    }

    q = None if snapshot else _asyncio.Queue()
    stream_open = not snapshot
    loop = _asyncio.get_event_loop()

    def _put(event: dict):
        run = _DRAIN_RUNS[run_id]
        changes = {key: event[key] for key in ('processed_total', 'errors_total', 'remaining', 'initial_remaining', 'error_breakdown', 'started_at', 'buffer_total', 'msg') if key in event}
        changes['state'] = 'paused' if event.get('paused') else 'interrupted' if event.get('recoverable') else 'finished' if event.get('done') else run['state']
        if event.get('done'):
            changes['terminal_event'] = event
        _DRAIN_STORE.update(run_id, changes)
        run["event"] = event
        run["version"] += 1
        if event.get("done"):
            run["finished_at"] = _time.monotonic()
        if stream_open and q is not None:
            loop.call_soon_threadsafe(q.put_nowait, event)

    def _execute():
        recent_batches: deque[tuple[int, float]] = deque(maxlen=_DRAIN_RATE_BATCHES)
        checkpoint = {
            key: saved_record[key] for key in (
                'processed_total', 'errors_total', 'remaining', 'initial_remaining',
                'error_breakdown', 'buffer_total',
            )
        }
        iteration = stalled = retry_index = 0
        had_sql_connection = False
        check_queued_job = queue

        def _record_counts(cur) -> int:
            stats = _read_drain_buffer_stats(cur, station_op, dt_from, dt_to)
            total = stats['remaining'] + stats['errors_total']
            before = checkpoint['buffer_total']
            if before is not None:
                checkpoint['processed_total'] += max(0, before - total)
            if checkpoint['initial_remaining'] is None:
                checkpoint['initial_remaining'] = stats['remaining']
            checkpoint.update(stats, buffer_total=total)
            return next((error['count'] for error in stats['error_breakdown'] if error['code'] == 12), 0)

        def _progress(**event):
            elapsed = sum(seconds for _, seconds in recent_batches)
            rate = sum(records for records, _ in recent_batches) * 60 / elapsed if elapsed > 0 else None
            current = _ACTIVE_DRAINS.get(run_id)
            if current is not None:
                current.update(checkpoint, retry_attempt=event.get('retry_attempt'), recent_records_per_minute=rate)
                if checkpoint['initial_remaining'] is not None:
                    current['starting'] = False
            _put({**checkpoint, 'recent_records_per_minute': rate, **event})

        def _stop_at_boundary(error_12_count: int = 0):
            if _DRAIN_CANCEL.get(run_id):
                _progress(done=True, cancelled=True)
                return True
            if error_12_count > _DRAIN_ERROR_12_PAUSE_LIMIT:
                _progress(
                    done=True, paused=True,
                    msg=f'Automatically paused at {error_12_count:,} records with error 12 (limit {_DRAIN_ERROR_12_PAUSE_LIMIT:,}).',
                )
                return True
            if _ACTIVE_DRAINS[run_id].get('pause_requested'):
                _progress(done=True, paused=True)
                return True
            return False

        while True:
            if _stop_at_boundary():
                return

            conn = cur = None
            command = None
            recount_after_cancel = False
            stage = 'conectando a SQL Server'
            try:
                if check_queued_job:
                    if _is_parse_job_enabled(db_name):
                        _progress(done=True, error=True, msg=f"El job '{_parse_job_name(db_name)}' está activo.")
                        return
                    check_queued_job = False
                if had_sql_connection:
                    _verify_recovery_session(run_id, saved_record, db_name)
                conn = _pyodbc.connect(
                    _drain_conn_string(db_name) + f'APP={_drain_application_name(run_id)};',
                    autocommit=True, timeout=10,
                )
                had_sql_connection = True
                cur = conn.cursor()
                command = _DrainCursor(cur)
                _DRAIN_CURSORS[run_id] = command
                if _DRAIN_CANCEL.get(run_id):
                    continue
                try:
                    _DRAIN_SPIDS[run_id] = int(cur.execute("SELECT @@SPID").fetchone()[0])
                except Exception as error:
                    if _DRAIN_CANCEL.get(run_id) or is_process_connection_error(error):
                        raise

                stage = 'consultando el buffer'
                if _DRAIN_CANCEL.get(run_id):
                    continue
                # SQL Server may have committed part of the last batch before the socket closed.
                error_12_count = _record_counts(cur)
                if _stop_at_boundary(error_12_count):
                    return
                _progress()

                while checkpoint['remaining'] > 0 and iteration < 5000:
                    if _stop_at_boundary():
                        return
                    remaining_before = checkpoint['remaining']
                    stage = 'ejecutando SP'
                    recount_after_cancel = True
                    batch_started_at = _time.monotonic()
                    cur.execute(
                        "EXEC dbo._TA_PARSE_RESULTS_NHC @TOP=?, @StatOP=?, @Debug=0, "
                        "@ReturnDetails=0, @DateFrom=?, @DateTo=?;",
                        chunk_size, station_op, dt_from, dt_to,
                    )
                    while True:
                        if cur.description:
                            cur.fetchall()
                        if not cur.nextset():
                            break

                    if _DRAIN_CANCEL.get(run_id):
                        break
                    stage = 'consultando el buffer'
                    error_12_count = _record_counts(cur)
                    recount_after_cancel = False
                    if _DRAIN_CANCEL.get(run_id):
                        break
                    iteration += 1
                    retry_index = 0
                    chunk_attempted = max(0, remaining_before - checkpoint['remaining'])
                    stalled = 0 if chunk_attempted else stalled + 1
                    recent_batches.append((chunk_attempted, _time.monotonic() - batch_started_at))
                    if _stop_at_boundary(error_12_count):
                        return
                    _progress(chunk_attempted=chunk_attempted)
                    if stalled >= 20:
                        _progress(done=True, stalled=True)
                        return
                    for _ in range(min(stalled, 5)):
                        if _DRAIN_CANCEL.get(run_id) or _ACTIVE_DRAINS[run_id].get('pause_requested'):
                            break
                        _time.sleep(1)

                if _DRAIN_CANCEL.get(run_id):
                    continue
                if checkpoint['remaining']:
                    _progress(done=True, stalled=True, msg='Drain reached the batch limit with records remaining.')
                else:
                    _progress(done=True)
                return
            except Exception as error:
                recent_batches.clear()
                deadlocked = is_deadlock_error(error)
                retryable = deadlocked or is_process_connection_error(error) or isinstance(error, _PreviousDrainSessionActive) or (
                    isinstance(error, HTTPException) and error.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
                )
                detail = error.detail if isinstance(error, HTTPException) else str(error)[:300]
                message = f'Error {stage}: {detail}'
            finally:
                _DRAIN_CURSORS.pop(run_id, None)
                _DRAIN_SPIDS.pop(run_id, None)
                if command is not None:
                    command.detach()
                if cur is not None:
                    if _DRAIN_CANCEL.get(run_id):
                        try:
                            # SQLCancel stops the statement. An explicit SQL transaction can survive it.
                            cur.execute("IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION")
                            if recount_after_cancel:
                                _record_counts(cur)
                        except _pyodbc.Error as error:
                            logger.warning("Could not refresh the stopped drain (SQLSTATE %s)",
                                           error.args[0] if error.args else "unknown")
                    with suppress(_pyodbc.Error):
                        cur.close()
                if conn is not None:
                    with suppress(_pyodbc.Error):
                        conn.close()

            if _stop_at_boundary():
                return
            delays = DEADLOCK_RETRY_DELAYS if deadlocked else PROCESS_RETRY_DELAYS
            if not retryable or retry_index >= len(delays):
                _progress(done=True, error=True, recoverable=retryable, msg=message)
                return
            delay = delays[retry_index]
            retry_index += 1
            _progress(retry_attempt=retry_index)
            _time.sleep(delay)

    async def _run():
        try:
            if queue:
                _put({'queued': True, 'processed_total': previous_processed, 'errors_total': saved_record['errors_total'], 'remaining': saved_record['remaining']})
                while True:
                    cancelled = _DRAIN_CANCEL.get(run_id, False)
                    paused = _ACTIVE_DRAINS[run_id].get('pause_requested', False)
                    if cancelled or paused:
                        _put({'done': True, 'cancelled': cancelled, 'paused': paused and not cancelled,
                              'processed_total': previous_processed, 'errors_total': saved_record['errors_total'],
                              'remaining': saved_record['remaining']})
                        return
                    running = [run for run in _DRAIN_RUNS.values() if run.get("state") == "running"]
                    same_station = any(
                        run["identity"][0] == station_op and run["identity"][1].casefold() == db_name.casefold()
                        for run in running
                    )
                    if _DRAIN_QUEUE[0] == run_id and len(running) < _DRAIN_RUNS[run_id]["capacity"] and not same_station:
                        _DRAIN_QUEUE.pop(0)
                        _DRAIN_RUNS[run_id]["state"] = "running"
                        _DRAIN_RUNS[run_id]["started_at"] = int(_time.time() * 1000)
                        _ACTIVE_DRAINS[run_id].update(queued=False, starting=True, started_at=_DRAIN_RUNS[run_id]["started_at"])
                        _put({'queued': False, 'starting': True, 'started_at': _DRAIN_RUNS[run_id]["started_at"], 'processed_total': previous_processed, 'errors_total': saved_record['errors_total'], 'remaining': saved_record['remaining']})
                        break
                    await _asyncio.sleep(1)
            await loop.run_in_executor(None, _execute)
        except Exception as e:
            _put({'done': True, 'error': True, 'msg': f'Error iniciando el drenado: {str(e)[:300]}'})
        finally:
            if run_id in _DRAIN_QUEUE:
                _DRAIN_QUEUE.remove(run_id)
            run = _DRAIN_RUNS[run_id]
            result = run['event'] or {}
            run['state'] = 'paused' if result.get('paused') else 'interrupted' if result.get('recoverable') else 'finished'
            _ACTIVE_DRAINS.pop(run_id, None)
            _DRAIN_CANCEL.pop(run_id, None)

    task = loop.create_task(_run())
    _DRAIN_RUNS[run_id]['task'] = task
    _DRAIN_TASKS.add(task)
    task.add_done_callback(_DRAIN_TASKS.discard)

    if snapshot:
        return dict(_ACTIVE_DRAINS[run_id])

    async def _stream():
        nonlocal stream_open
        try:
            while True:
                try:
                    event = await _asyncio.wait_for(q.get(), timeout=4.0)
                    if event.get('done'):
                        # The client closes the stream as soon as it sees the terminal event.
                        await _asyncio.shield(task)
                    yield f"data: {_json_db.dumps(event)}\n\n"
                    if event.get('done'):
                        return
                except _asyncio.TimeoutError:
                    yield ': keepalive\n\n'
        finally:
            stream_open = False

    return _StreamingResponse(
        _stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

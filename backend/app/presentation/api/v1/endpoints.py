from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, OperationalError
from typing import List

from ....data.database import get_db_session, db_manager
from ....data.repositories.sql_repositories import (
    CellRepositoryImpl,
    AssemblyRepositoryImpl,
    GroupRepositoryImpl,
    OperationRepositoryImpl,
    DbConfigRepositoryImpl
)
from ....usecases.hierarchy_usecases import (
    CellsUseCase,
    AssembliesUseCase,
    GroupsUseCase,
    OperationsUseCase,
    DbConfigUseCase
)
from ...schemas.hierarchy_schemas import (
    CellCreate, CellResponse,
    AssemblyCreate, AssemblyResponse,
    GroupCreate, GroupResponse,
    OperationCreate, OperationResponse,
    DbConfigSchema, DashboardMetricsResponse
)
from ....domain.entities import AssemblyDef, LineGroup, LineOperation, DbConfig

router = APIRouter()

# Exception Handler Helper
def handle_exception(e: Exception):
    err_str = str(e)
    print(f"Exception intercepted: {err_str}")
    
    if isinstance(e, ValueError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        
    if isinstance(e, IntegrityError):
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
            
    if isinstance(e, OperationalError) or "Shared memory connection failure" in err_str.lower() or "timeout" in err_str.lower():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El servidor de base de datos no responde. Los queries del Wizard han sido guardados temporalmente en cola de descarga local."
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

# Cells
@router.get("/cells", response_model=List[CellResponse])
def get_cells(cells_uc: CellsUseCase = Depends(get_cells_usecase)):
    try:
        return cells_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/cells", response_model=CellResponse)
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

@router.post("/assemblies", response_model=AssemblyResponse)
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

# Groups
@router.get("/groups", response_model=List[GroupResponse])
def get_groups(groups_uc: GroupsUseCase = Depends(get_groups_usecase)):
    try:
        return groups_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/groups", response_model=GroupResponse)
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

# Operations
@router.get("/operations", response_model=List[OperationResponse])
def get_operations(ops_uc: OperationsUseCase = Depends(get_operations_usecase)):
    try:
        return ops_uc.get_all()
    except Exception as e:
        handle_exception(e)

@router.post("/operations", response_model=OperationResponse)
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

# Config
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

@router.post("/config", status_code=status.HTTP_204_NO_CONTENT)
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

RELATIONS_FILE = "db_relations.json"

@router.get("/config/relations")
def get_db_relations():
    if os.path.exists(RELATIONS_FILE):
        try:
            with open(RELATIONS_FILE, "r") as f:
                return json.load(f)
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Error reading relations: {str(e)}")
    return {}

@router.post("/config/relations", status_code=status.HTTP_204_NO_CONTENT)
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

@router.post("/audit/blacklist")
def add_stations_to_blacklist(req: BlacklistRequest):
    try:
        success = db_manager.add_to_blacklist(
            station_ids=req.station_ids,
            db_context=req.database_context,
            reason=req.reason
        )
        if not success:
            raise HTTPException(status_code=500, detail="No se pudieron omitir las estaciones.")
        return {"success": True, "message": f"Se omitieron {len(req.station_ids)} estaciones exitosamente."}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy import text
from typing import List, Optional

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
import re as _re
import pyodbc as _pyodbc
from ...schemas.hierarchy_schemas import (
    CellCreate, CellResponse,
    AssemblyCreate, AssemblyResponse,
    GroupCreate, GroupResponse,
    OperationCreate, OperationResponse,
    DbConfigSchema, DashboardMetricsResponse,
    AssistantQueryRequest, AssistantQueryResponse,
    RunParseRequest, RunParseResponse, RunParseRecord, ParseStep,
    ExecutionDetail, TraceabilityInsertInfo, GenealogyInfo, BufferMoveInfo,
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

@router.post("/config/record-pull-sources", status_code=status.HTTP_201_CREATED)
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

@router.get("/config/record-pull-groups")
def get_record_pull_groups():
    try:
        return {"groups": db_manager.get_record_pull_groups()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-groups", status_code=status.HTTP_201_CREATED)
def create_record_pull_group(req: RecordPullGroupCreate):
    try:
        inserted_id = db_manager.insert_record_pull_group(
            description=req.description,
            data_functions=req.data_functions,
            num_recs_pull=req.num_recs_pull,
            source_id=req.source_id,
            freq_sec=req.freq_sec,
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

@router.post("/config/record-pull-stations", status_code=status.HTTP_201_CREATED)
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

@router.post("/config/agent-jobs")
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

@router.patch("/config/agent-jobs/{job_name}/toggle")
def toggle_agent_job(job_name: str, payload: AgentJobToggle):
    try:
        return db_manager.toggle_sql_agent_job(job_name, payload.enabled)
    except Exception as e:
        handle_exception(e)


@router.post("/config/record-pull-groups/{group_id}/test")
def test_record_pull_sp(group_id: int, debug: int = 1):
    try:
        return db_manager.execute_sp_record_pull_debug(group_id, debug)
    except Exception as e:
        handle_exception(e)

@router.get("/config/record-pull-models")
def get_record_pull_models():
    try:
        return {"models": db_manager.get_record_pull_models()}
    except Exception as e:
        handle_exception(e)

@router.post("/config/record-pull-models", status_code=status.HTTP_201_CREATED)
def create_record_pull_model(req: RecordPullModelCreate):
    try:
        inserted_id = db_manager.insert_record_pull_model(
            model=req.model,
            destination_id=req.destination_id,
        )
        return {"id": inserted_id}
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

class SaveMapRequest(BaseModel):
    rows: list[dict]
    target_db: str

@router.post("/mapping/save-map")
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


@router.delete("/mapping/delete-group/{group_id}")
def delete_mapping_group(group_id: int, target_db: str):
    try:
        return db_manager.delete_mapping_for_group(group_id, target_db)
    except Exception as e:
        handle_exception(e)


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


# ─── Workflow Projects ────────────────────────────────────────────────────────

import uuid
from datetime import datetime, timezone
from typing import Optional, List as TypingList

WORKFLOW_FILE = "workflow_projects.json"


class WorkflowProjectCreate(BaseModel):
    name: str
    cell_id: int
    cell_name: str


class WorkflowProjectUpdate(BaseModel):
    name: Optional[str] = None
    nodes: TypingList[dict] = []
    edges: TypingList[dict] = []


def _load_workflows() -> list:
    if not os.path.exists(WORKFLOW_FILE):
        return []
    try:
        with open(WORKFLOW_FILE, "r") as f:
            return json.load(f)
    except Exception:
        return []


def _save_workflows(projects: list) -> None:
    with open(WORKFLOW_FILE, "w") as f:
        json.dump(projects, f, indent=2)


@router.get("/workflow/projects")
def get_workflow_projects():
    return _load_workflows()


@router.post("/workflow/projects", status_code=201)
def create_workflow_project(body: WorkflowProjectCreate):
    projects = _load_workflows()
    now = datetime.now(timezone.utc).isoformat()
    project = {
        "id": str(uuid.uuid4()),
        "name": body.name,
        "cell_id": body.cell_id,
        "cell_name": body.cell_name,
        "nodes": [],
        "edges": [],
        "created_at": now,
        "updated_at": now,
    }
    projects.append(project)
    _save_workflows(projects)
    return project


@router.put("/workflow/projects/{project_id}")
def update_workflow_project(project_id: str, body: WorkflowProjectUpdate):
    projects = _load_workflows()
    for proj in projects:
        if proj["id"] == project_id:
            if body.name is not None:
                proj["name"] = body.name
            proj["nodes"] = body.nodes
            proj["edges"] = body.edges
            proj["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_workflows(projects)
            return proj
    raise HTTPException(status_code=404, detail="Workflow project not found")


@router.delete("/workflow/projects/{project_id}", status_code=204)
def delete_workflow_project(project_id: str):
    projects = _load_workflows()
    filtered = [p for p in projects if p["id"] != project_id]
    if len(filtered) == len(projects):
        raise HTTPException(status_code=404, detail="Workflow project not found")
    _save_workflows(filtered)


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

@router.post("/assistant/query", response_model=AssistantQueryResponse)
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


# ─── Parse Results Executor ────────────────────────────────────────────────────

@router.post("/parse/run", response_model=RunParseResponse)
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

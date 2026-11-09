from fastapi import APIRouter, HTTPException, Query, Depends
from pydantic import BaseModel
from typing import Optional, List
from dataclasses import asdict
import re

from sqlalchemy.orm import Session
from ....data.database import get_db_session, get_nhc_session
from ....data.repositories.sql_repositories import CellRepositoryImpl
from ....data.repositories.nhc_sql_repositories import SqlWorkflowRepositoryImpl, AreaRepositoryImpl
from ....usecases.workflow_usecases import WorkflowUseCase
from ....core.security import require_admin
from .endpoints import handle_exception
from .lookup_router import _get_pyodbc_conn, _sim_check

router = APIRouter()


def get_workflow_usecase(session: Session = Depends(get_db_session), nhc_session: Session = Depends(get_nhc_session)) -> WorkflowUseCase:
    return WorkflowUseCase(SqlWorkflowRepositoryImpl(nhc_session), CellRepositoryImpl(session), AreaRepositoryImpl(nhc_session))


class WorkflowProjectCreate(BaseModel):
    name: str
    cell_id: int
    cell_name: str
    area_id: Optional[int] = None
    theme: Optional[str] = "light"


class WorkflowProjectUpdate(BaseModel):
    name: Optional[str] = None
    theme: Optional[str] = None
    nodes: List[dict] = []
    edges: List[dict] = []


# ── GET /projects ──────────────────────────────────────────────────────────────

@router.get("/projects")
def get_workflow_projects(uc: WorkflowUseCase = Depends(get_workflow_usecase)):
    try:
        return [asdict(p) for p in uc.get_all()]
    except Exception as e:
        handle_exception(e)


# ── POST /projects ─────────────────────────────────────────────────────────────

@router.post("/projects", status_code=201, dependencies=[Depends(require_admin)])
def create_workflow_project(body: WorkflowProjectCreate, uc: WorkflowUseCase = Depends(get_workflow_usecase)):
    try:
        project = uc.create(body.name, body.cell_id, body.cell_name, body.area_id, body.theme or "light")
        return asdict(project)
    except Exception as e:
        handle_exception(e)


# ── PUT /projects/{id} ─────────────────────────────────────────────────────────

@router.put("/projects/{project_id}", dependencies=[Depends(require_admin)])
def update_workflow_project(project_id: str, body: WorkflowProjectUpdate, uc: WorkflowUseCase = Depends(get_workflow_usecase)):
    try:
        project = uc.update(project_id, body.name, body.theme, body.nodes, body.edges)
        return asdict(project)
    except Exception as e:
        handle_exception(e)


# ── DELETE /projects/{id} ──────────────────────────────────────────────────────

@router.delete("/projects/{project_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_workflow_project(project_id: str, uc: WorkflowUseCase = Depends(get_workflow_usecase)):
    try:
        uc.delete(project_id)
    except Exception as e:
        handle_exception(e)


# ── GET /model-numbers ─────────────────────────────────────────────────────────

@router.get("/model-numbers")
def get_model_numbers(project_id: str = Query(...), station_id: str = Query(...), uc: WorkflowUseCase = Depends(get_workflow_usecase)):
    """Distinct part numbers (model) seen for a station, from [database].[dbo].[_status_backup]."""
    _sim_check()
    try:
        database = uc.resolve_database_for_project(project_id)
    except Exception as e:
        handle_exception(e)
        return
    if not re.match(r"^[\w]+$", database):
        raise HTTPException(status_code=400, detail="Identificador de base de datos inválido.")
    try:
        conn = _get_pyodbc_conn(db_name=database)
        cur = conn.cursor()
        cur.execute(
            "SELECT DISTINCT TOP 500 [model] FROM [dbo].[_status_backup] WITH (NOLOCK) "
            "WHERE [stationID] = ? AND [model] IS NOT NULL ORDER BY [model]",
            [station_id]
        )
        values = [str(r[0]) for r in cur.fetchall()]
        conn.close()
        return {"values": values}
    except Exception as e:
        handle_exception(e)

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import List
from dataclasses import asdict

from sqlalchemy.orm import Session
from ....data.database import get_nhc_session
from ....data.repositories.nhc_sql_repositories import AreaFlowRepositoryImpl, ClientRepositoryImpl
from ....usecases.area_flow_usecases import AreaFlowUseCase
from ....core.security import require_admin
from .endpoints import handle_exception

router = APIRouter()


def get_area_flow_usecase(session: Session = Depends(get_nhc_session)) -> AreaFlowUseCase:
    return AreaFlowUseCase(AreaFlowRepositoryImpl(session), ClientRepositoryImpl(session))


class AreaFlowUpdate(BaseModel):
    nodes: List[dict] = []
    edges: List[dict] = []


def _serialize(nodes, edges):
    return {"nodes": [asdict(n) for n in nodes], "edges": [asdict(e) for e in edges]}


@router.get("/{client_id}")
def get_area_flow(client_id: int, uc: AreaFlowUseCase = Depends(get_area_flow_usecase)):
    try:
        nodes, edges = uc.get_by_client(client_id)
        return _serialize(nodes, edges)
    except Exception as e:
        handle_exception(e)


@router.put("/{client_id}", dependencies=[Depends(require_admin)])
def update_area_flow(client_id: int, body: AreaFlowUpdate, uc: AreaFlowUseCase = Depends(get_area_flow_usecase)):
    try:
        nodes, edges = uc.update(client_id, body.nodes, body.edges)
        return _serialize(nodes, edges)
    except Exception as e:
        handle_exception(e)

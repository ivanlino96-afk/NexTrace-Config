from fastapi import APIRouter, Depends, Query
from dataclasses import asdict
from typing import Optional
from sqlalchemy.orm import Session

from ....data.database import get_nhc_session
from ....data.repositories.nhc_sql_repositories import PlantRepositoryImpl, ClientRepositoryImpl, AreaRepositoryImpl, SqlWorkflowRepositoryImpl
from ....usecases.nhc_hierarchy_usecases import PlantUseCase, ClientUseCase, AreaUseCase
from ....core.security import require_admin
from .endpoints import handle_exception
from ...schemas.nhc_hierarchy_schemas import (
    PlantCreate, PlantUpdate, PlantResponse,
    ClientCreate, ClientUpdate, ClientResponse,
    AreaCreate, AreaUpdate, AreaResponse,
)

router = APIRouter()


def get_plant_usecase(session: Session = Depends(get_nhc_session)) -> PlantUseCase:
    return PlantUseCase(PlantRepositoryImpl(session))


def get_client_usecase(session: Session = Depends(get_nhc_session)) -> ClientUseCase:
    return ClientUseCase(ClientRepositoryImpl(session), PlantRepositoryImpl(session))


def get_area_usecase(session: Session = Depends(get_nhc_session)) -> AreaUseCase:
    return AreaUseCase(AreaRepositoryImpl(session), ClientRepositoryImpl(session))


# ── Plants ──────────────────────────────────────────────────────────────────

@router.get("/plants")
def get_plants(uc: PlantUseCase = Depends(get_plant_usecase)):
    try:
        return [asdict(p) for p in uc.get_all()]
    except Exception as e:
        handle_exception(e)


@router.post("/plants", status_code=201, dependencies=[Depends(require_admin)])
def create_plant(body: PlantCreate, uc: PlantUseCase = Depends(get_plant_usecase)):
    try:
        return asdict(uc.create(body.name))
    except Exception as e:
        handle_exception(e)


@router.put("/plants/{plant_id}", dependencies=[Depends(require_admin)])
def update_plant(plant_id: int, body: PlantUpdate, uc: PlantUseCase = Depends(get_plant_usecase)):
    try:
        return asdict(uc.update(plant_id, body.name))
    except Exception as e:
        handle_exception(e)


@router.delete("/plants/{plant_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_plant(plant_id: int, uc: PlantUseCase = Depends(get_plant_usecase)):
    try:
        uc.delete(plant_id)
    except Exception as e:
        handle_exception(e)


# ── Clients ─────────────────────────────────────────────────────────────────

@router.get("/clients")
def get_clients(plant_id: Optional[int] = Query(None), uc: ClientUseCase = Depends(get_client_usecase)):
    try:
        return [asdict(c) for c in uc.get_all(plant_id)]
    except Exception as e:
        handle_exception(e)


@router.post("/clients", status_code=201, dependencies=[Depends(require_admin)])
def create_client(body: ClientCreate, uc: ClientUseCase = Depends(get_client_usecase)):
    try:
        return asdict(uc.create(body.plant_id, body.name))
    except Exception as e:
        handle_exception(e)


@router.put("/clients/{client_id}", dependencies=[Depends(require_admin)])
def update_client(client_id: int, body: ClientUpdate, uc: ClientUseCase = Depends(get_client_usecase)):
    try:
        return asdict(uc.update(client_id, body.name))
    except Exception as e:
        handle_exception(e)


@router.delete("/clients/{client_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_client(client_id: int, uc: ClientUseCase = Depends(get_client_usecase)):
    try:
        uc.delete(client_id)
    except Exception as e:
        handle_exception(e)


# ── Areas ───────────────────────────────────────────────────────────────────

@router.get("/areas")
def get_areas(client_id: Optional[int] = Query(None), uc: AreaUseCase = Depends(get_area_usecase)):
    try:
        return [asdict(a) for a in uc.get_all(client_id)]
    except Exception as e:
        handle_exception(e)


@router.post("/areas", status_code=201, dependencies=[Depends(require_admin)])
def create_area(body: AreaCreate, uc: AreaUseCase = Depends(get_area_usecase)):
    try:
        return asdict(uc.create(body.client_id, body.name, body.database_name))
    except Exception as e:
        handle_exception(e)


@router.put("/areas/{area_id}", dependencies=[Depends(require_admin)])
def update_area(area_id: int, body: AreaUpdate, uc: AreaUseCase = Depends(get_area_usecase)):
    try:
        return asdict(uc.update(area_id, body.name, body.database_name))
    except Exception as e:
        handle_exception(e)


@router.delete("/areas/{area_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_area(area_id: int, uc: AreaUseCase = Depends(get_area_usecase)):
    try:
        uc.delete(area_id)
    except Exception as e:
        handle_exception(e)


# ── Reporting: part numbers por estación ───────────────────────────────────

@router.get("/part-numbers/{model_number}/stations")
def get_stations_for_model(model_number: str, session: Session = Depends(get_nhc_session)):
    try:
        return SqlWorkflowRepositoryImpl(session).get_stations_for_model(model_number)
    except Exception as e:
        handle_exception(e)

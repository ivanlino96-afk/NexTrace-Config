import json
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import select, delete, update, func

from ...domain.entities import Plant, Client, Area, WorkflowProject, WorkflowNode, WorkflowEdge, AreaFlowNode, AreaFlowEdge
from ...domain.repositories import IPlantRepository, IClientRepository, IAreaRepository, IWorkflowRepository, IAreaFlowRepository
from ...domain.exceptions import EntityInUseError
from ..nhc_models import (
    nhc_plant,
    nhc_client,
    nhc_area,
    nhc_workflow_project,
    nhc_workflow_node,
    nhc_workflow_edge,
    nhc_workflow_node_model,
    nhc_area_flow_node,
    nhc_area_flow_edge,
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class PlantRepositoryImpl(IPlantRepository):
    def __init__(self, session: Session):
        self.session = session

    def get_all(self) -> List[Plant]:
        rows = self.session.execute(
            select(nhc_plant).order_by(nhc_plant.c.name).with_hint(nhc_plant, 'WITH (NOLOCK)', 'mssql')
        ).all()
        return [Plant(id=r.id, name=r.name, created_at=r.created_at, updated_at=r.updated_at) for r in rows]

    def get_by_id(self, id: int) -> Optional[Plant]:
        row = self.session.execute(
            select(nhc_plant).where(nhc_plant.c.id == id).with_hint(nhc_plant, 'WITH (NOLOCK)', 'mssql')
        ).first()
        if row:
            return Plant(id=row.id, name=row.name, created_at=row.created_at, updated_at=row.updated_at)
        return None

    def create(self, name: str) -> Plant:
        now = _now()
        res = self.session.execute(nhc_plant.insert().values(name=name, created_at=now, updated_at=now))
        self.session.commit()
        return Plant(id=res.inserted_primary_key[0], name=name, created_at=now, updated_at=now)

    def update(self, id: int, name: str) -> Optional[Plant]:
        now = _now()
        self.session.execute(update(nhc_plant).where(nhc_plant.c.id == id).values(name=name, updated_at=now))
        self.session.commit()
        return self.get_by_id(id)

    def delete(self, id: int) -> None:
        count = self.session.execute(
            select(func.count()).select_from(nhc_client).where(nhc_client.c.plant_id == id)
        ).scalar()
        if count:
            raise EntityInUseError("No se puede eliminar la planta: tiene clientes asociados.")
        self.session.execute(delete(nhc_plant).where(nhc_plant.c.id == id))
        self.session.commit()


class ClientRepositoryImpl(IClientRepository):
    def __init__(self, session: Session):
        self.session = session

    def get_all(self, plant_id: Optional[int] = None) -> List[Client]:
        stmt = select(nhc_client).with_hint(nhc_client, 'WITH (NOLOCK)', 'mssql')
        if plant_id is not None:
            stmt = stmt.where(nhc_client.c.plant_id == plant_id)
        rows = self.session.execute(stmt.order_by(nhc_client.c.name)).all()
        return [Client(id=r.id, plant_id=r.plant_id, name=r.name, created_at=r.created_at, updated_at=r.updated_at) for r in rows]

    def get_by_id(self, id: int) -> Optional[Client]:
        row = self.session.execute(
            select(nhc_client).where(nhc_client.c.id == id).with_hint(nhc_client, 'WITH (NOLOCK)', 'mssql')
        ).first()
        if row:
            return Client(id=row.id, plant_id=row.plant_id, name=row.name, created_at=row.created_at, updated_at=row.updated_at)
        return None

    def create(self, plant_id: int, name: str) -> Client:
        now = _now()
        res = self.session.execute(
            nhc_client.insert().values(plant_id=plant_id, name=name, created_at=now, updated_at=now)
        )
        self.session.commit()
        return Client(id=res.inserted_primary_key[0], plant_id=plant_id, name=name, created_at=now, updated_at=now)

    def update(self, id: int, name: str) -> Optional[Client]:
        now = _now()
        self.session.execute(update(nhc_client).where(nhc_client.c.id == id).values(name=name, updated_at=now))
        self.session.commit()
        return self.get_by_id(id)

    def delete(self, id: int) -> None:
        count = self.session.execute(
            select(func.count()).select_from(nhc_area).where(nhc_area.c.client_id == id)
        ).scalar()
        if count:
            raise EntityInUseError("No se puede eliminar el cliente: tiene áreas asociadas.")
        self.session.execute(delete(nhc_client).where(nhc_client.c.id == id))
        self.session.commit()


class AreaRepositoryImpl(IAreaRepository):
    def __init__(self, session: Session):
        self.session = session

    def get_all(self, client_id: Optional[int] = None) -> List[Area]:
        stmt = select(nhc_area).with_hint(nhc_area, 'WITH (NOLOCK)', 'mssql')
        if client_id is not None:
            stmt = stmt.where(nhc_area.c.client_id == client_id)
        rows = self.session.execute(stmt.order_by(nhc_area.c.name)).all()
        return [
            Area(id=r.id, client_id=r.client_id, name=r.name, database_name=r.database_name, created_at=r.created_at, updated_at=r.updated_at)
            for r in rows
        ]

    def get_by_id(self, id: int) -> Optional[Area]:
        row = self.session.execute(
            select(nhc_area).where(nhc_area.c.id == id).with_hint(nhc_area, 'WITH (NOLOCK)', 'mssql')
        ).first()
        if row:
            return Area(id=row.id, client_id=row.client_id, name=row.name, database_name=row.database_name, created_at=row.created_at, updated_at=row.updated_at)
        return None

    def create(self, client_id: int, name: str, database_name: str) -> Area:
        now = _now()
        res = self.session.execute(
            nhc_area.insert().values(client_id=client_id, name=name, database_name=database_name, created_at=now, updated_at=now)
        )
        self.session.commit()
        return Area(id=res.inserted_primary_key[0], client_id=client_id, name=name, database_name=database_name, created_at=now, updated_at=now)

    def update(self, id: int, name: str, database_name: str) -> Optional[Area]:
        now = _now()
        self.session.execute(
            update(nhc_area).where(nhc_area.c.id == id).values(name=name, database_name=database_name, updated_at=now)
        )
        self.session.commit()
        return self.get_by_id(id)

    def delete(self, id: int) -> None:
        count = self.session.execute(
            select(func.count()).select_from(nhc_workflow_project).where(nhc_workflow_project.c.area_id == id)
        ).scalar()
        if count:
            raise EntityInUseError("No se puede eliminar el área: tiene proyectos de workflow asociados.")
        self.session.execute(delete(nhc_area).where(nhc_area.c.id == id))
        self.session.commit()


class SqlWorkflowRepositoryImpl(IWorkflowRepository):
    def __init__(self, session: Session):
        self.session = session

    def _area_join(self):
        return nhc_workflow_project.outerjoin(nhc_area, nhc_workflow_project.c.area_id == nhc_area.c.id)

    def _load_nodes(self, project_id: str) -> List[WorkflowNode]:
        rows = self.session.execute(
            select(nhc_workflow_node).where(nhc_workflow_node.c.project_id == project_id)
            .with_hint(nhc_workflow_node, 'WITH (NOLOCK)', 'mssql')
        ).all()
        return [
            WorkflowNode(
                id=r.id,
                type=r.type,
                position={"x": r.position_x, "y": r.position_y},
                data=json.loads(r.data) if r.data else {}
            )
            for r in rows
        ]

    def _load_edges(self, project_id: str) -> List[WorkflowEdge]:
        rows = self.session.execute(
            select(nhc_workflow_edge).where(nhc_workflow_edge.c.project_id == project_id)
            .with_hint(nhc_workflow_edge, 'WITH (NOLOCK)', 'mssql')
        ).all()
        return [
            WorkflowEdge(
                id=r.id,
                source=r.source,
                target=r.target,
                sourceHandle=r.source_handle,
                targetHandle=r.target_handle,
                label=r.label,
                type=r.type,
                animated=bool(r.animated)
            )
            for r in rows
        ]

    def _to_entity(self, row) -> WorkflowProject:
        return WorkflowProject(
            id=row.id,
            name=row.name,
            cell_id=row.cell_id,
            cell_name=row.cell_name,
            area_id=row.area_id,
            area_name=row.area_name,
            database_name=row.database_name,
            nodes=self._load_nodes(row.id),
            edges=self._load_edges(row.id),
            theme=row.theme,
            created_at=row.created_at,
            updated_at=row.updated_at,
        )

    def get_all(self) -> List[WorkflowProject]:
        rows = self.session.execute(
            select(
                nhc_workflow_project,
                nhc_area.c.name.label("area_name"),
                nhc_area.c.database_name.label("database_name"),
            ).select_from(self._area_join())
            .order_by(nhc_workflow_project.c.updated_at.desc())
            .with_hint(nhc_workflow_project, 'WITH (NOLOCK)', 'mssql')
        ).all()
        return [self._to_entity(r) for r in rows]

    def get_by_id(self, id: str) -> Optional[WorkflowProject]:
        row = self.session.execute(
            select(
                nhc_workflow_project,
                nhc_area.c.name.label("area_name"),
                nhc_area.c.database_name.label("database_name"),
            ).select_from(self._area_join())
            .where(nhc_workflow_project.c.id == id)
            .with_hint(nhc_workflow_project, 'WITH (NOLOCK)', 'mssql')
        ).first()
        if row:
            return self._to_entity(row)
        return None

    def create(self, name: str, cell_id: int, cell_name: str, area_id: Optional[int], theme: str) -> WorkflowProject:
        now = _now()
        project_id = str(uuid.uuid4())
        self.session.execute(
            nhc_workflow_project.insert().values(
                id=project_id,
                name=name,
                cell_id=cell_id,
                cell_name=cell_name,
                area_id=area_id,
                theme=theme,
                created_at=now,
                updated_at=now,
            )
        )
        self.session.commit()
        return self.get_by_id(project_id)

    def _sync_node_models(self, node_id: str, model_numbers: List[str]) -> None:
        self.session.execute(delete(nhc_workflow_node_model).where(nhc_workflow_node_model.c.node_id == node_id))
        if model_numbers:
            now = _now()
            self.session.execute(
                nhc_workflow_node_model.insert(),
                [{"node_id": node_id, "model_number": m, "created_at": now} for m in model_numbers]
            )

    def update(self, id: str, name: Optional[str], theme: Optional[str], nodes: list, edges: list) -> Optional[WorkflowProject]:
        existing = self.get_by_id(id)
        if not existing:
            return None

        now = _now()
        values = {"updated_at": now}
        if name is not None:
            values["name"] = name
        if theme is not None:
            values["theme"] = theme
        self.session.execute(update(nhc_workflow_project).where(nhc_workflow_project.c.id == id).values(**values))

        self.session.execute(delete(nhc_workflow_edge).where(nhc_workflow_edge.c.project_id == id))
        self.session.execute(delete(nhc_workflow_node).where(nhc_workflow_node.c.project_id == id))

        for node in nodes:
            node_id = node["id"]
            data = node.get("data") or {}
            self.session.execute(
                nhc_workflow_node.insert().values(
                    id=node_id,
                    project_id=id,
                    type=node["type"],
                    position_x=node["position"]["x"],
                    position_y=node["position"]["y"],
                    data=json.dumps(data),
                )
            )
            self._sync_node_models(node_id, data.get("selectedModels") or [])

        if edges:
            self.session.execute(
                nhc_workflow_edge.insert(),
                [
                    {
                        "id": e["id"],
                        "project_id": id,
                        "source": e["source"],
                        "target": e["target"],
                        "source_handle": e.get("sourceHandle"),
                        "target_handle": e.get("targetHandle"),
                        "label": e.get("label"),
                        "type": e.get("type"),
                        "animated": 1 if e.get("animated") else 0,
                    }
                    for e in edges
                ]
            )

        self.session.commit()
        return self.get_by_id(id)

    def delete(self, id: str) -> None:
        node_ids = self.session.execute(
            select(nhc_workflow_node.c.id).where(nhc_workflow_node.c.project_id == id)
        ).scalars().all()
        if node_ids:
            self.session.execute(delete(nhc_workflow_node_model).where(nhc_workflow_node_model.c.node_id.in_(node_ids)))
        self.session.execute(delete(nhc_workflow_edge).where(nhc_workflow_edge.c.project_id == id))
        self.session.execute(delete(nhc_workflow_node).where(nhc_workflow_node.c.project_id == id))
        self.session.execute(delete(nhc_workflow_project).where(nhc_workflow_project.c.id == id))
        self.session.commit()

    def get_stations_for_model(self, model_number: str) -> List[dict]:
        rows = self.session.execute(
            select(
                nhc_workflow_project.c.id.label("project_id"),
                nhc_workflow_project.c.name.label("project_name"),
                nhc_workflow_node.c.id.label("node_id"),
                nhc_workflow_node.c.data.label("data"),
            )
            .select_from(
                nhc_workflow_node_model
                .join(nhc_workflow_node, nhc_workflow_node_model.c.node_id == nhc_workflow_node.c.id)
                .join(nhc_workflow_project, nhc_workflow_node.c.project_id == nhc_workflow_project.c.id)
            )
            .where(nhc_workflow_node_model.c.model_number == model_number)
            .with_hint(nhc_workflow_node_model, 'WITH (NOLOCK)', 'mssql')
        ).all()

        results = []
        for r in rows:
            data = json.loads(r.data) if r.data else {}
            results.append({
                "project_id": r.project_id,
                "project_name": r.project_name,
                "node_id": r.node_id,
                "station_id_code": data.get("stationIdCode"),
                "station_name": data.get("stationName"),
            })
        return results


class AreaFlowRepositoryImpl(IAreaFlowRepository):
    def __init__(self, session: Session):
        self.session = session

    def _load_nodes(self, client_id: int) -> List[AreaFlowNode]:
        rows = self.session.execute(
            select(
                nhc_area_flow_node,
                nhc_workflow_project.c.name.label("workflow_project_name"),
            )
            .select_from(
                nhc_area_flow_node.outerjoin(
                    nhc_workflow_project,
                    nhc_area_flow_node.c.workflow_project_id == nhc_workflow_project.c.id,
                )
            )
            .where(nhc_area_flow_node.c.client_id == client_id)
            .with_hint(nhc_area_flow_node, 'WITH (NOLOCK)', 'mssql')
        ).all()
        return [
            AreaFlowNode(
                id=r.id,
                type=r.type,
                position={"x": r.position_x, "y": r.position_y},
                workflow_project_id=r.workflow_project_id,
                workflow_project_name=r.workflow_project_name,
                data=json.loads(r.data) if r.data else {},
            )
            for r in rows
        ]

    def _load_edges(self, client_id: int) -> List[AreaFlowEdge]:
        rows = self.session.execute(
            select(nhc_area_flow_edge).where(nhc_area_flow_edge.c.client_id == client_id)
            .with_hint(nhc_area_flow_edge, 'WITH (NOLOCK)', 'mssql')
        ).all()
        return [
            AreaFlowEdge(
                id=r.id,
                source=r.source,
                target=r.target,
                sourceHandle=r.source_handle,
                targetHandle=r.target_handle,
                label=r.label,
                type=r.type,
                animated=bool(r.animated),
            )
            for r in rows
        ]

    def get_by_client(self, client_id: int) -> tuple[List[AreaFlowNode], List[AreaFlowEdge]]:
        return self._load_nodes(client_id), self._load_edges(client_id)

    def update(self, client_id: int, nodes: list, edges: list) -> tuple[List[AreaFlowNode], List[AreaFlowEdge]]:
        self.session.execute(delete(nhc_area_flow_edge).where(nhc_area_flow_edge.c.client_id == client_id))
        self.session.execute(delete(nhc_area_flow_node).where(nhc_area_flow_node.c.client_id == client_id))

        for node in nodes:
            data = node.get("data") or {}
            self.session.execute(
                nhc_area_flow_node.insert().values(
                    id=node["id"],
                    client_id=client_id,
                    type=node["type"],
                    workflow_project_id=data.get("workflowProjectId"),
                    position_x=node["position"]["x"],
                    position_y=node["position"]["y"],
                    data=json.dumps(data),
                )
            )

        if edges:
            self.session.execute(
                nhc_area_flow_edge.insert(),
                [
                    {
                        "id": e["id"],
                        "client_id": client_id,
                        "source": e["source"],
                        "target": e["target"],
                        "source_handle": e.get("sourceHandle"),
                        "target_handle": e.get("targetHandle"),
                        "label": e.get("label"),
                        "type": e.get("type"),
                        "animated": 1 if e.get("animated") else 0,
                    }
                    for e in edges
                ]
            )

        self.session.commit()
        return self.get_by_client(client_id)

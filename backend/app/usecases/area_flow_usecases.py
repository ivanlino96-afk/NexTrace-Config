from typing import List
from ..domain.entities import AreaFlowNode, AreaFlowEdge
from ..domain.repositories import IAreaFlowRepository, IClientRepository


class AreaFlowUseCase:
    def __init__(self, area_flow_repo: IAreaFlowRepository, client_repo: IClientRepository):
        self.area_flow_repo = area_flow_repo
        self.client_repo = client_repo

    def _ensure_client(self, client_id: int) -> None:
        if not self.client_repo.get_by_id(client_id):
            raise ValueError(f"El cliente con ID {client_id} no existe.")

    def get_by_client(self, client_id: int) -> tuple[List[AreaFlowNode], List[AreaFlowEdge]]:
        self._ensure_client(client_id)
        return self.area_flow_repo.get_by_client(client_id)

    def update(self, client_id: int, nodes: list, edges: list) -> tuple[List[AreaFlowNode], List[AreaFlowEdge]]:
        self._ensure_client(client_id)
        return self.area_flow_repo.update(client_id, nodes, edges)

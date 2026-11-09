from typing import List, Optional
from ..domain.entities import WorkflowProject
from ..domain.repositories import IWorkflowRepository, ICellRepository, IAreaRepository


class WorkflowUseCase:
    def __init__(self, workflow_repo: IWorkflowRepository, cell_repo: ICellRepository, area_repo: IAreaRepository):
        self.workflow_repo = workflow_repo
        self.cell_repo = cell_repo
        self.area_repo = area_repo

    def get_all(self) -> List[WorkflowProject]:
        return self.workflow_repo.get_all()

    def create(self, name: str, cell_id: int, cell_name: str, area_id: Optional[int] = None, theme: str = "light") -> WorkflowProject:
        if not name.strip():
            raise ValueError("El nombre del workflow es obligatorio.")
        cell = self.cell_repo.get_by_id(cell_id)
        if not cell:
            raise ValueError(f"Error de Estructura: La celda con ID {cell_id} no existe.")
        if area_id is not None and not self.area_repo.get_by_id(area_id):
            raise ValueError(f"Error de Estructura: El área con ID {area_id} no existe.")
        return self.workflow_repo.create(name.strip(), cell_id, cell_name, area_id, theme)

    def update(self, id: str, name: Optional[str], theme: Optional[str], nodes: list, edges: list) -> WorkflowProject:
        project = self.workflow_repo.update(id, name, theme, nodes, edges)
        if not project:
            raise ValueError("Workflow no encontrado.")
        return project

    def delete(self, id: str) -> None:
        self.workflow_repo.delete(id)

    def resolve_database_for_project(self, project_id: str) -> str:
        project = self.workflow_repo.get_by_id(project_id)
        if not project:
            raise ValueError("Workflow no encontrado.")
        if not project.database_name:
            raise ValueError("Este workflow no tiene un área asignada para consultar modelos.")
        return project.database_name

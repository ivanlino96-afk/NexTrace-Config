from typing import List, Optional
from ..domain.entities import Plant, Client, Area
from ..domain.repositories import IPlantRepository, IClientRepository, IAreaRepository


class PlantUseCase:
    def __init__(self, plant_repo: IPlantRepository):
        self.plant_repo = plant_repo

    def get_all(self) -> List[Plant]:
        return self.plant_repo.get_all()

    def create(self, name: str) -> Plant:
        if not name.strip():
            raise ValueError("El nombre de la planta es obligatorio.")
        return self.plant_repo.create(name.strip())

    def update(self, id: int, name: str) -> Plant:
        if not name.strip():
            raise ValueError("El nombre de la planta es obligatorio.")
        plant = self.plant_repo.update(id, name.strip())
        if not plant:
            raise ValueError("Planta no encontrada.")
        return plant

    def delete(self, id: int) -> None:
        self.plant_repo.delete(id)


class ClientUseCase:
    def __init__(self, client_repo: IClientRepository, plant_repo: IPlantRepository):
        self.client_repo = client_repo
        self.plant_repo = plant_repo

    def get_all(self, plant_id: Optional[int] = None) -> List[Client]:
        return self.client_repo.get_all(plant_id)

    def create(self, plant_id: int, name: str) -> Client:
        if not name.strip():
            raise ValueError("El nombre del cliente es obligatorio.")
        if not self.plant_repo.get_by_id(plant_id):
            raise ValueError(f"La planta con ID {plant_id} no existe.")
        return self.client_repo.create(plant_id, name.strip())

    def update(self, id: int, name: str) -> Client:
        if not name.strip():
            raise ValueError("El nombre del cliente es obligatorio.")
        client = self.client_repo.update(id, name.strip())
        if not client:
            raise ValueError("Cliente no encontrado.")
        return client

    def delete(self, id: int) -> None:
        self.client_repo.delete(id)


class AreaUseCase:
    def __init__(self, area_repo: IAreaRepository, client_repo: IClientRepository):
        self.area_repo = area_repo
        self.client_repo = client_repo

    def get_all(self, client_id: Optional[int] = None) -> List[Area]:
        return self.area_repo.get_all(client_id)

    def create(self, client_id: int, name: str, database_name: str) -> Area:
        if not name.strip():
            raise ValueError("El nombre del área es obligatorio.")
        if not database_name.strip():
            raise ValueError("La base de datos del área es obligatoria.")
        if not self.client_repo.get_by_id(client_id):
            raise ValueError(f"El cliente con ID {client_id} no existe.")
        return self.area_repo.create(client_id, name.strip(), database_name.strip())

    def update(self, id: int, name: str, database_name: str) -> Area:
        if not name.strip():
            raise ValueError("El nombre del área es obligatorio.")
        if not database_name.strip():
            raise ValueError("La base de datos del área es obligatoria.")
        area = self.area_repo.update(id, name.strip(), database_name.strip())
        if not area:
            raise ValueError("Área no encontrada.")
        return area

    def delete(self, id: int) -> None:
        self.area_repo.delete(id)

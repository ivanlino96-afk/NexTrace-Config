from abc import ABC, abstractmethod
from typing import List, Optional
from .entities import LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, BufferRecord

class ICellRepository(ABC):
    @abstractmethod
    def get_all(self) -> List[LineCell]:
        pass

    @abstractmethod
    def create(self, name: str) -> LineCell:
        pass

    @abstractmethod
    def get_by_id(self, id: int) -> Optional[LineCell]:
        pass


class IAssemblyRepository(ABC):
    @abstractmethod
    def get_all(self) -> List[AssemblyDef]:
        pass

    @abstractmethod
    def create(self, assembly: AssemblyDef) -> AssemblyDef:
        pass

    @abstractmethod
    def get_by_name(self, name: str) -> Optional[AssemblyDef]:
        pass

    @abstractmethod
    def update_main_serial(self, name: str, main_serial: int) -> None:
        pass


class IGroupRepository(ABC):
    @abstractmethod
    def get_all(self) -> List[LineGroup]:
        pass

    @abstractmethod
    def create(self, group: LineGroup) -> LineGroup:
        pass

    @abstractmethod
    def get_by_id(self, id: int) -> Optional[LineGroup]:
        pass


class IOperationRepository(ABC):
    @abstractmethod
    def get_all(self) -> List[LineOperation]:
        pass

    @abstractmethod
    def create(self, operation: LineOperation) -> LineOperation:
        pass

    @abstractmethod
    def delete(self, id: int) -> None:
        pass

    @abstractmethod
    def get_by_station_id(self, station_id: str) -> Optional[LineOperation]:
        pass


class IDbConfigRepository(ABC):
    @abstractmethod
    def get_config(self) -> DbConfig:
        pass

    @abstractmethod
    def save_config(self, config: DbConfig) -> None:
        pass

    @abstractmethod
    def test_connection(self, config: DbConfig) -> bool:
        pass

    @abstractmethod
    def discover_databases(self, config: DbConfig) -> List[str]:
        pass


class ITraceRepository(ABC):
    @abstractmethod
    def get_buffer_records(self) -> List[dict]:
        pass

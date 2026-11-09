from typing import List, Optional
from ..domain.entities import LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, GroupComponentsResult
from ..domain.repositories import (
    ICellRepository,
    IAssemblyRepository,
    IGroupRepository,
    IOperationRepository,
    IDbConfigRepository,
    ITraceRepository,
    IGroupComponentsRepository,
    IDashboardKpiRepository
)

class CellsUseCase:
    def __init__(self, repo: ICellRepository):
        self.repo = repo

    def get_all(self) -> List[LineCell]:
        return self.repo.get_all()

    def create(self, name: str) -> LineCell:
        if not name.strip():
            raise ValueError("El nombre de la celda no puede estar vacío")
        return self.repo.create(name.strip())


class AssembliesUseCase:
    def __init__(self, repo: IAssemblyRepository):
        self.repo = repo

    def get_all(self) -> List[AssemblyDef]:
        return self.repo.get_all()

    def create(self, assembly: AssemblyDef) -> AssemblyDef:
        if not assembly.Name.strip():
            raise ValueError("El nombre del componente es obligatorio")
        # Check duplicate
        exists = self.repo.get_by_name(assembly.Name.strip())
        if exists:
            raise ValueError(f"El componente '{assembly.Name}' ya está registrado en el catálogo.")
        assembly.Name = assembly.Name.strip().upper().replace(" ", "_")
        return self.repo.create(assembly)


class GroupsUseCase:
    def __init__(self, group_repo: IGroupRepository, cell_repo: ICellRepository, assembly_repo: IAssemblyRepository):
        self.group_repo = group_repo
        self.cell_repo = cell_repo
        self.assembly_repo = assembly_repo

    def get_all(self) -> List[LineGroup]:
        return self.group_repo.get_all()

    def create(self, group: LineGroup) -> LineGroup:
        # 1. Validate parent Cell exists
        cell = self.cell_repo.get_by_id(group.id_CELL)
        if not cell:
            raise ValueError(f"Error de Estructura: La celda padre con ID {group.id_CELL} no existe.")
        
        # 2. Validate Assembly Name exists in TA_ASSEMBLY_DEF (satisfy check constraint CHK_TA_LINE_GROUP_AssemblyName)
        asm_name = group.AssemblyName.strip()
        if asm_name:
            exists = self.assembly_repo.get_by_name(asm_name)
            if not exists:
                if asm_name.upper() == 'NONE':
                    # Auto-seed 'NONE' component with MainSerial = 1 to satisfy constraint
                    none_asm = AssemblyDef(
                        id=0,
                        Name='NONE',
                        Description='Default None Component',
                        Parent=None,
                        MainSerial=1,
                        SerialLength=None
                    )
                    self.assembly_repo.create(none_asm)
                else:
                    raise ValueError(f"Error de Estructura: El componente '{asm_name}' no existe en el catálogo [TA_ASSEMBLY_DEF]. Favor de registrarlo primero.")
            else:
                # If the component exists but MainSerial is not 1, update it to 1 to satisfy the CHECK constraint
                if exists.MainSerial == 0 or not exists.MainSerial:
                    self.assembly_repo.update_main_serial(exists.Name, 1)
        
        if not group.Description.strip():
            raise ValueError("La descripción del grupo es requerida.")

        return self.group_repo.create(group)


class OperationsUseCase:
    def __init__(self, operation_repo: IOperationRepository, group_repo: IGroupRepository):
        self.operation_repo = operation_repo
        self.group_repo = group_repo

    def get_all(self) -> List[LineOperation]:
        return self.operation_repo.get_all()

    def create(self, operation: LineOperation) -> LineOperation:
        # 1. Validate parent Group exists
        group = self.group_repo.get_by_id(operation.id_GROUP)
        if not group:
            raise ValueError(f"Error de Estructura: El grupo de operaciones padre con ID {operation.id_GROUP} no existe.")
        
        # 2. Check duplicate StationID
        exists = self.operation_repo.get_by_station_id(operation.StationID.strip().upper())
        if exists:
            raise ValueError(f"El identificador de estación '{operation.StationID}' ya existe en el cluster de la planta.")

        if not operation.StationID.strip():
            raise ValueError("El identificador de estación (StationID) es obligatorio.")
        if not operation.StationName.strip():
            raise ValueError("El nombre de la estación es obligatorio.")

        operation.StationID = operation.StationID.strip().upper()
        # Set StationOP to match the parent group's OP for logical consistency
        operation.StationOP = group.OP

        return self.operation_repo.create(operation)

    def delete(self, id: int) -> None:
        self.operation_repo.delete(id)


class GroupComponentsUseCase:
    def __init__(self, repo: IGroupComponentsRepository):
        self.repo = repo

    def get_group_components(self, group_id: int) -> GroupComponentsResult:
        return self.repo.get_group_components(group_id)


class UpdateStationFieldsUseCase:
    def __init__(self, operation_repo: IOperationRepository, group_repo: IGroupRepository):
        self.operation_repo = operation_repo
        self.group_repo = group_repo

    def execute(self, op_id: int, id_group: int, station_name: str, station_id: str, new_op: int, current_op: int) -> LineOperation:
        if not station_name.strip():
            raise ValueError("El nombre de la estación es obligatorio.")
        if not station_id.strip():
            raise ValueError("El identificador de estación es obligatorio.")

        updated = self.operation_repo.update_fields(op_id, station_name.strip(), station_id.strip().upper())

        if new_op != current_op:
            self.group_repo.update_op(id_group, new_op)
            updated.StationOP = new_op

        return updated


class DbConfigUseCase:
    def __init__(self, repo: IDbConfigRepository):
        self.repo = repo

    def get_config(self) -> DbConfig:
        return self.repo.get_config()

    def save_config(self, config: DbConfig) -> None:
        self.repo.save_config(config)

    def test_connection(self, config: DbConfig) -> bool:
        return self.repo.test_connection(config)

    def discover_databases(self, config: DbConfig) -> List[str]:
        return self.repo.discover_databases(config)


class TraceAuditUseCase:
    def __init__(self, repository: ITraceRepository):
        self.repository = repository

    def get_buffer_records(self, top: int = 200) -> List[dict]:
        """Get the most recent records from TA_BUFFER_TABLE with payload and error information"""
        return self.repository.get_buffer_records(top)


class DashboardKpiUseCase:
    def __init__(self, repo: IDashboardKpiRepository):
        self.repo = repo

    def capture_and_diff(
        self,
        db_name: str,
        cells_count: int,
        groups_count: int,
        machines_count: int,
        active_pct: float,
        mapped_pct: float,
    ) -> dict:
        return self.repo.get_and_store_snapshot(
            db_name, cells_count, groups_count, machines_count, active_pct, mapped_pct
        )

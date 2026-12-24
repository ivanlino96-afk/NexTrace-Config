from typing import List, Optional
from ..domain.plc_header_repair import PlcBufferLayouts, PlcHeaderPreview, StationHeaderSample, ZeroDataCleanupPreview, ZeroDataCleanupSelection
from ..domain.entities import LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, GroupComponentsResult
from ..domain.entities import ServerHealth, ParseJobProgress, ParseJobHistoryEntry, ProcessMonitorSnapshot, QueuedEmptyTokenRepairPreview
from ..domain.entities import (
    IndividualRecordPullJobCreated, IndividualRecordPullJobSetup,
    IndividualRecordPullSourceChange, IndividualRecordPullSourceState,
    EmptyHeaderBufferScope, EmptyHeaderBufferPage,
)
from ..domain.repositories import (
    ICellRepository,
    IAssemblyRepository,
    IGroupRepository,
    IOperationRepository,
    IDbConfigRepository,
    IServerHealthRepository,
    IProcessMonitorRepository,
    IParseJobRepository,
    ITraceRepository,
    IGroupComponentsRepository,
    IDashboardKpiRepository,
    IStationReadyRepository,
    IMappingAuditRepository
)

class ServerHealthUseCase:
    def __init__(self, repo: IServerHealthRepository):
        self.repo = repo

    def get_snapshot(self) -> ServerHealth:
        return self.repo.get_snapshot()


class ProcessMonitorUseCase:
    def __init__(self, repo: IProcessMonitorRepository):
        self.repo = repo

    def get_snapshot(self, include_history: bool) -> ProcessMonitorSnapshot:
        return self.repo.get_snapshot(include_history)


class ParseJobUseCase:
    def __init__(self, repo: IParseJobRepository):
        self.repo = repo

    def get_progress(self, db_name: str) -> ParseJobProgress:
        return self.repo.get_progress(db_name)

    def get_history(self, db_name: str, top: int) -> list[ParseJobHistoryEntry]:
        return self.repo.get_history(db_name, top)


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

    def update(self, id: int, assembly: AssemblyDef) -> AssemblyDef:
        current = self.repo.get_by_id(id)
        if not current:
            raise ValueError(f"El componente con ID {id} no existe.")

        if not assembly.Name.strip():
            raise ValueError("El nombre del componente es obligatorio")
        assembly.Name = assembly.Name.strip().upper().replace(" ", "_")

        existing = self.repo.get_by_name(assembly.Name)
        if existing and existing.id != id:
            raise ValueError(f"El componente '{assembly.Name}' ya está registrado en el catálogo.")

        if assembly.Parent:
            if assembly.Parent == current.Name or assembly.Parent == assembly.Name:
                raise ValueError("Un componente no puede ser su propio padre.")
            by_name = {a.Name: a for a in self.repo.get_all()}
            seen = set()
            cursor = assembly.Parent
            while cursor:
                if cursor == current.Name:
                    raise ValueError("Asignación de padre inválida: generaría un ciclo en la genealogía.")
                if cursor in seen:
                    break
                seen.add(cursor)
                parent_asm = by_name.get(cursor)
                cursor = parent_asm.Parent if parent_asm else None

        return self.repo.update(id, assembly)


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

    def update_assembly(self, group_id: int, assembly_name: str) -> LineGroup:
        group = self.group_repo.get_by_id(group_id)
        if not group:
            raise ValueError(f"El grupo con ID {group_id} no existe.")

        asm_name = assembly_name.strip()
        exists = self.assembly_repo.get_by_name(asm_name)
        if not exists:
            raise ValueError(f"El componente '{asm_name}' no existe en el catálogo [TA_ASSEMBLY_DEF].")
        if exists.MainSerial == 0 or not exists.MainSerial:
            self.assembly_repo.update_main_serial(exists.Name, 1)

        self.group_repo.update_assembly_name(group_id, asm_name)
        return self.group_repo.get_by_id(group_id)

    def update_asm_flag(self, group_id: int, value: int) -> LineGroup:
        group = self.group_repo.get_by_id(group_id)
        if not group:
            raise ValueError(f"El grupo con ID {group_id} no existe.")
        self.group_repo.update_asm_flag(group_id, value)
        return self.group_repo.get_by_id(group_id)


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

    def list_sites(self):
        return self.repo.list_sites()

    def switch_site(self, site_id: str) -> DbConfig:
        return self.repo.switch_site(site_id)

    def create_individual_record_pull_job(self, setup: IndividualRecordPullJobSetup) -> IndividualRecordPullJobCreated:
        return self.repo.create_individual_record_pull_job(setup)

    def update_individual_record_pull_source(
        self, group_id: int, change: IndividualRecordPullSourceChange,
    ) -> IndividualRecordPullSourceState:
        if (change.source_id is None or change.source_id == change.expected_source_id) and not change.reset_last_rec_id:
            raise ValueError("Select a different source or choose to reset LastRecID.")
        return self.repo.update_individual_record_pull_source(group_id, change)


class TraceAuditUseCase:
    def __init__(self, repository: ITraceRepository):
        self.repository = repository

    def get_buffer_records(self, top: int = 200) -> List[dict]:
        """Get the most recent records from TA_BUFFER_TABLE with payload and error information"""
        return self.repository.get_buffer_records(top)

    def preview_queued_empty_token_repair(
        self, db_name: str, station_op: int, after_id: int | None = None, through_id: int | None = None,
    ) -> QueuedEmptyTokenRepairPreview:
        return self.repository.preview_queued_empty_token_repair(db_name, station_op, after_id, through_id)

    def scan_empty_header_buffer_page(
        self, db_name: str, station_op: int, scope: EmptyHeaderBufferScope, after_id: int, through_id: int | None,
    ) -> EmptyHeaderBufferPage:
        return self.repository.scan_empty_header_buffer_page(db_name, station_op, scope, after_id, through_id)

    def preview_zero_data_cleanup(
        self, db_name: str, station_op: int, selection: ZeroDataCleanupSelection | None,
    ) -> ZeroDataCleanupPreview:
        return self.repository.preview_zero_data_cleanup(db_name, station_op, selection)

    def scan_plc_buffer_layouts(self, db_name: str, station_op: int, station_id: str, marker: str) -> PlcBufferLayouts:
        return self.repository.scan_plc_buffer_layouts(db_name, station_op, station_id, marker)

    def station_header_samples(self, db_name: str, station_op: int, station_id: str) -> list[StationHeaderSample]:
        return self.repository.station_header_samples(db_name, station_op, station_id)

    def preview_plc_header_repair(self, db_name: str, station_op: int, sample_id: int, verify_buffer: bool = False) -> PlcHeaderPreview:
        return self.repository.preview_plc_header_repair(db_name, station_op, sample_id, verify_buffer)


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


class StationReadyUseCase:
    def __init__(self, repo: IStationReadyRepository):
        self.repo = repo

    def get_ready_ids(self, db_name: str) -> List[int]:
        return self.repo.get_ready_ids(db_name)

    def set_ready(self, db_name: str, operation_id: int, ready: bool) -> List[int]:
        return self.repo.set_ready(db_name, operation_id, ready)


class MappingAuditUseCase:
    def __init__(self, repo: IMappingAuditRepository):
        self.repo = repo

    def get_mapped_keys(self, db_name: str) -> List[str]:
        return self.repo.get_mapped_keys(db_name)

    def set_mapped_key(self, db_name: str, station_key: str, mapped: bool) -> List[str]:
        return self.repo.set_mapped_key(db_name, station_key, mapped)

from abc import ABC, abstractmethod
from typing import List, Optional
from .entities import SiteInfo, LineCell, AssemblyDef, LineGroup, LineOperation, DbConfig, BufferRecord, GroupComponentsResult, WorkflowProject, Plant, Client, Area, AreaFlowNode, AreaFlowEdge
from .fix_advisor_entities import FixCatalogEntry
from .plc_header_repair import PlcBufferLayouts, PlcHeaderPreview, StationHeaderSample, ZeroDataCleanupPreview, ZeroDataCleanupSelection
from .entities import ServerHealth, ParseJobProgress, ParseJobHistoryEntry, ProcessMonitorSnapshot, QueuedEmptyTokenRepairPreview
from .entities import (
    IndividualRecordPullJobCreated, IndividualRecordPullJobSetup,
    IndividualRecordPullSourceChange, IndividualRecordPullSourceState,
    EmptyHeaderBufferScope, EmptyHeaderBufferPage,
)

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

    @abstractmethod
    def get_by_id(self, id: int) -> Optional[AssemblyDef]:
        pass

    @abstractmethod
    def update(self, id: int, assembly: AssemblyDef) -> AssemblyDef:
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

    @abstractmethod
    def update_op(self, group_id: int, new_op: int) -> None:
        pass

    @abstractmethod
    def update_assembly_name(self, group_id: int, assembly_name: str) -> None:
        pass

    @abstractmethod
    def update_asm_flag(self, group_id: int, value: int) -> None:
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

    @abstractmethod
    def update_fields(self, id: int, station_name: str, station_id: str) -> LineOperation:
        pass


class IDbConfigRepository(ABC):
    @abstractmethod
    def create_individual_record_pull_job(self, setup: IndividualRecordPullJobSetup) -> IndividualRecordPullJobCreated: ...
    @abstractmethod
    def update_individual_record_pull_source(
        self, group_id: int, change: IndividualRecordPullSourceChange,
    ) -> IndividualRecordPullSourceState:
        pass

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

    @abstractmethod
    def list_sites(self) -> List[SiteInfo]:
        pass

    @abstractmethod
    def switch_site(self, site_id: str) -> DbConfig:
        pass


class IServerHealthRepository(ABC):
    @abstractmethod
    def get_snapshot(self) -> ServerHealth:
        pass


class IProcessMonitorRepository(ABC):
    @abstractmethod
    def get_snapshot(self, include_history: bool) -> ProcessMonitorSnapshot:
        pass


class IParseJobRepository(ABC):
    @abstractmethod
    def get_progress(self, db_name: str) -> ParseJobProgress:
        pass

    @abstractmethod
    def get_history(self, db_name: str, top: int) -> list[ParseJobHistoryEntry]:
        pass


class IGroupComponentsRepository(ABC):
    @abstractmethod
    def get_group_components(self, group_id: int) -> GroupComponentsResult:
        pass


class ITraceRepository(ABC):
    @abstractmethod
    def scan_plc_buffer_layouts(self, db_name: str, station_op: int, station_id: str, marker: str) -> PlcBufferLayouts:
        pass

    @abstractmethod
    def get_buffer_records(self, top: int = 200) -> List[dict]:
        pass

    @abstractmethod
    def preview_queued_empty_token_repair(
        self, db_name: str, station_op: int, after_id: int | None = None, through_id: int | None = None,
    ) -> QueuedEmptyTokenRepairPreview:
        pass

    @abstractmethod
    def scan_empty_header_buffer_page(
        self, db_name: str, station_op: int, scope: EmptyHeaderBufferScope, after_id: int, through_id: int | None,
    ) -> EmptyHeaderBufferPage:
        pass

    @abstractmethod
    def preview_zero_data_cleanup(
        self, db_name: str, station_op: int, selection: ZeroDataCleanupSelection | None,
    ) -> ZeroDataCleanupPreview:
        pass

    @abstractmethod
    def station_header_samples(self, db_name: str, station_op: int, station_id: str) -> list[StationHeaderSample]:
        pass

    @abstractmethod
    def preview_plc_header_repair(self, db_name: str, station_op: int, sample_id: int, verify_buffer: bool = False) -> PlcHeaderPreview:
        pass


class IDashboardKpiRepository(ABC):
    @abstractmethod
    def get_and_store_snapshot(
        self,
        db_name: str,
        cells_count: int,
        groups_count: int,
        machines_count: int,
        active_pct: float,
        mapped_pct: float,
    ) -> dict:
        pass


class IStationReadyRepository(ABC):
    @abstractmethod
    def get_ready_ids(self, db_name: str) -> List[int]:
        pass

    @abstractmethod
    def set_ready(self, db_name: str, operation_id: int, ready: bool) -> List[int]:
        pass


class IMappingAuditRepository(ABC):
    @abstractmethod
    def get_mapped_keys(self, db_name: str) -> List[str]:
        pass

    @abstractmethod
    def set_mapped_key(self, db_name: str, station_key: str, mapped: bool) -> List[str]:
        pass


class IWorkflowRepository(ABC):
    @abstractmethod
    def get_all(self) -> List[WorkflowProject]:
        pass

    @abstractmethod
    def get_by_id(self, id: str) -> Optional[WorkflowProject]:
        pass

    @abstractmethod
    def create(self, name: str, cell_id: int, cell_name: str, area_id: Optional[int], theme: str) -> WorkflowProject:
        pass

    @abstractmethod
    def update(self, id: str, name: Optional[str], theme: Optional[str], nodes: list, edges: list) -> Optional[WorkflowProject]:
        pass

    @abstractmethod
    def delete(self, id: str) -> None:
        pass


class IPlantRepository(ABC):
    @abstractmethod
    def get_all(self) -> List[Plant]:
        pass

    @abstractmethod
    def get_by_id(self, id: int) -> Optional[Plant]:
        pass

    @abstractmethod
    def create(self, name: str) -> Plant:
        pass

    @abstractmethod
    def update(self, id: int, name: str) -> Optional[Plant]:
        pass

    @abstractmethod
    def delete(self, id: int) -> None:
        pass


class IClientRepository(ABC):
    @abstractmethod
    def get_all(self, plant_id: Optional[int] = None) -> List[Client]:
        pass

    @abstractmethod
    def get_by_id(self, id: int) -> Optional[Client]:
        pass

    @abstractmethod
    def create(self, plant_id: int, name: str) -> Client:
        pass

    @abstractmethod
    def update(self, id: int, name: str) -> Optional[Client]:
        pass

    @abstractmethod
    def delete(self, id: int) -> None:
        pass


class IAreaRepository(ABC):
    @abstractmethod
    def get_all(self, client_id: Optional[int] = None) -> List[Area]:
        pass

    @abstractmethod
    def get_by_id(self, id: int) -> Optional[Area]:
        pass

    @abstractmethod
    def create(self, client_id: int, name: str, database_name: str) -> Area:
        pass

    @abstractmethod
    def update(self, id: int, name: str, database_name: str) -> Optional[Area]:
        pass

    @abstractmethod
    def delete(self, id: int) -> None:
        pass


class IAreaFlowRepository(ABC):
    @abstractmethod
    def get_by_client(self, client_id: int) -> tuple[List[AreaFlowNode], List[AreaFlowEdge]]:
        pass

    @abstractmethod
    def update(self, client_id: int, nodes: list, edges: list) -> tuple[List[AreaFlowNode], List[AreaFlowEdge]]:
        pass


class IFixCatalogRepository(ABC):
    @abstractmethod
    def get_entry(self, code: int) -> Optional[FixCatalogEntry]:
        pass

    @abstractmethod
    def create_learned_entry(self, code: int, raw_context: str, suggested_body: str) -> FixCatalogEntry:
        pass

    @abstractmethod
    def record_success(self, code: int, variant: Optional[str]) -> None:
        pass

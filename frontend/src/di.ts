import { HierarchyRepositoryImpl, DbConfigRepositoryImpl, TraceAuditRepositoryImpl, IndexHealthRepositoryImpl, FixAdvisorRepositoryImpl } from './data/repositories';
import {
  GetMetricsUseCase,
  GetCellsUseCase,
  CreateCellUseCase,
  GetAssembliesUseCase,
  CreateAssemblyUseCase,
  UpdateAssemblyUseCase,
  GetGroupComponentsUseCase,
  GetGroupsUseCase,
  CreateGroupUseCase,
  GetOperationsUseCase,
  CreateOperationUseCase,
  DeleteOperationUseCase,
  GetDbConfigUseCase,
  PrepareBackendRestartUseCase,
  GetServerHealthUseCase,
  GetProcessMonitorUseCase,
  GetRecordPullPendingByStationUseCase,
  GetIndividualRecordPullJobsUseCase,
  ConfigureIndividualRecordPullUseCase,
  GetIndividualRecordPullSourceUseCase,
  UpdateIndividualRecordPullJobUseCase,
  SaveDbConfigUseCase,
  SwitchSiteUseCase,
  TestConnectionUseCase,
  DiscoverDatabasesUseCase,
  GetStationsByErrorUseCase,
  WizardErrorAnalysisUseCase,
  GetParseJobProgressUseCase,
  ProcessPauseUseCase,
  GetTraceMappingForGroupUseCase,
  UpdateMappingRowUseCase,
  DeleteMappingRowUseCase,
  UpdateStationFieldsUseCase,
  UpdateGroupAssemblyUseCase,
  UpdateGroupAsmFlagUseCase,
  SubmitDashboardKpiSnapshotUseCase,
  GetStationReadyStateUseCase,
  SetStationReadyUseCase,
  GetStationsByErrorForDbUseCase,
  GetMappingAuditStateUseCase,
  GetMappedHeadersUseCase,
  SetMappingAuditReadyUseCase,
  GetIndexHealthAlertsUseCase,
  GetFixRecommendationUseCase,
  RecordFixSuccessUseCase,
  GetFixAdvisorStatusUseCase
} from './domain/usecases';

// Instantiate Repository Implementations
const hierarchyRepo = new HierarchyRepositoryImpl();
const dbConfigRepo = new DbConfigRepositoryImpl();
const traceAuditRepo = new TraceAuditRepositoryImpl();
const indexHealthRepo = new IndexHealthRepositoryImpl();
const fixAdvisorRepo = new FixAdvisorRepositoryImpl();

// Instantiate Use Cases
export const getMetricsUseCase = new GetMetricsUseCase(hierarchyRepo);
export const getCellsUseCase = new GetCellsUseCase(hierarchyRepo);
export const createCellUseCase = new CreateCellUseCase(hierarchyRepo);
export const getAssembliesUseCase = new GetAssembliesUseCase(hierarchyRepo);
export const createAssemblyUseCase = new CreateAssemblyUseCase(hierarchyRepo);
export const updateAssemblyUseCase = new UpdateAssemblyUseCase(hierarchyRepo);
export const getGroupComponentsUseCase = new GetGroupComponentsUseCase(hierarchyRepo);
export const getGroupsUseCase = new GetGroupsUseCase(hierarchyRepo);
export const createGroupUseCase = new CreateGroupUseCase(hierarchyRepo);
export const getOperationsUseCase = new GetOperationsUseCase(hierarchyRepo);
export const createOperationUseCase = new CreateOperationUseCase(hierarchyRepo);
export const deleteOperationUseCase = new DeleteOperationUseCase(hierarchyRepo);

export const getDbConfigUseCase = new GetDbConfigUseCase(dbConfigRepo);
export const prepareBackendRestartUseCase = new PrepareBackendRestartUseCase(dbConfigRepo);
export const getServerHealthUseCase = new GetServerHealthUseCase(dbConfigRepo);
export const getProcessMonitorUseCase = new GetProcessMonitorUseCase(dbConfigRepo);
export const getRecordPullPendingByStationUseCase = new GetRecordPullPendingByStationUseCase(dbConfigRepo);
export const getIndividualRecordPullJobsUseCase = new GetIndividualRecordPullJobsUseCase(dbConfigRepo);
export const configureIndividualRecordPullUseCase = new ConfigureIndividualRecordPullUseCase(dbConfigRepo);
export const getIndividualRecordPullSourceUseCase = new GetIndividualRecordPullSourceUseCase(dbConfigRepo);
export const updateIndividualRecordPullJobUseCase = new UpdateIndividualRecordPullJobUseCase(dbConfigRepo, getIndividualRecordPullJobsUseCase);
export const saveDbConfigUseCase = new SaveDbConfigUseCase(dbConfigRepo);
export const switchSiteUseCase = new SwitchSiteUseCase(dbConfigRepo);
export const testConnectionUseCase = new TestConnectionUseCase(dbConfigRepo);
export const discoverDatabasesUseCase = new DiscoverDatabasesUseCase(dbConfigRepo);

export const getStationsByErrorUseCase = new GetStationsByErrorUseCase(traceAuditRepo);
export const wizardErrorAnalysisUseCase = new WizardErrorAnalysisUseCase(traceAuditRepo);
export const getParseJobProgressUseCase = new GetParseJobProgressUseCase(traceAuditRepo);
export const processPauseUseCase = new ProcessPauseUseCase(traceAuditRepo);
export const getTraceMappingForGroupUseCase = new GetTraceMappingForGroupUseCase(traceAuditRepo);
export const updateMappingRowUseCase = new UpdateMappingRowUseCase(traceAuditRepo);
export const deleteMappingRowUseCase = new DeleteMappingRowUseCase(traceAuditRepo);
export const updateStationFieldsUseCase = new UpdateStationFieldsUseCase(hierarchyRepo);
export const updateGroupAssemblyUseCase = new UpdateGroupAssemblyUseCase(hierarchyRepo);
export const updateGroupAsmFlagUseCase = new UpdateGroupAsmFlagUseCase(hierarchyRepo);
export const submitDashboardKpiSnapshotUseCase = new SubmitDashboardKpiSnapshotUseCase(hierarchyRepo);
export const getStationReadyStateUseCase = new GetStationReadyStateUseCase(hierarchyRepo);
export const setStationReadyUseCase = new SetStationReadyUseCase(hierarchyRepo);
export const getStationsByErrorForDbUseCase = new GetStationsByErrorForDbUseCase(traceAuditRepo);
export const getMappingAuditStateUseCase = new GetMappingAuditStateUseCase(traceAuditRepo);
export const getMappedHeadersUseCase = new GetMappedHeadersUseCase(traceAuditRepo);
export const setMappingAuditReadyUseCase = new SetMappingAuditReadyUseCase(traceAuditRepo);
export const getIndexHealthAlertsUseCase = new GetIndexHealthAlertsUseCase(indexHealthRepo);

export const getFixRecommendationUseCase = new GetFixRecommendationUseCase(fixAdvisorRepo);
export const recordFixSuccessUseCase = new RecordFixSuccessUseCase(fixAdvisorRepo);
export const getFixAdvisorStatusUseCase = new GetFixAdvisorStatusUseCase(fixAdvisorRepo);

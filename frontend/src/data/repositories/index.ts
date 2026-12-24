import { IHierarchyRepository, IDbConfigRepository, ITraceAuditRepository, IIndexHealthRepository, IFixAdvisorRepository } from '../../domain/repositories';
import type { RecordPullRouting, RecordPullSetup } from '../../domain/repositories';
import { ApiService } from '../datasources/api';
import type { IndividualRecordPullJobSetup, IndividualRecordPullSourceUpdate, LookupFilter, WizardAnalysisStatus, ZeroDataCleanupScope, EmptyHeaderBufferScope } from '../../domain/entities';
import { recordPullDatabasesByJob } from '../../domain/processMonitor';
import { buildZeroDataCleanupPreview, isBlankOrZeroData } from '../../domain/zeroDataCleanup';
import { plcHeaderMarkersInData, plcHeaderMarkerText, type PlcBufferLayout, type PlcBufferLayouts, type PlcHeaderMarker, type PlcHeaderSampleLookup } from '../../domain/plcHeaderEdit';
import {
  LineCell,
  AssemblyDef,
  LineGroup,
  LineOperation,
  DbConfig,
  ServerHealthSnapshot,
  ParseJobProgress,
  DashboardMetrics,
  DashboardKpiMetrics,
  DashboardKpiSnapshotDiff,
  StationReadyState,
  MappingAuditState,
  MappedHeadersResponse,
  TraceBufferByStation,
  GroupComponents,
  TraceMappingRow,
  IndexHealthSnapshot,
  FixRecommendationRequest,
  FixRecommendation,
  FixAdvisorStatus
} from '../../domain/entities';

export class HierarchyRepositoryImpl implements IHierarchyRepository {
  async getMetrics(): Promise<DashboardMetrics> {
    return ApiService.getMetrics();
  }

  async submitDashboardKpiSnapshot(dbName: string, metrics: DashboardKpiMetrics): Promise<DashboardKpiSnapshotDiff> {
    return ApiService.submitDashboardKpiSnapshot(dbName, metrics);
  }

  async getStationReadyState(dbName: string): Promise<StationReadyState> {
    return ApiService.getStationReadyState(dbName);
  }

  async setStationReady(dbName: string, operationId: number, ready: boolean): Promise<StationReadyState> {
    return ApiService.setStationReady(dbName, operationId, ready);
  }

  async getCells(): Promise<LineCell[]> {
    return ApiService.getCells();
  }

  async createCell(name: string): Promise<LineCell> {
    return ApiService.createCell(name);
  }

  async getAssemblies(): Promise<AssemblyDef[]> {
    return ApiService.getAssemblies();
  }

  async createAssembly(assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return ApiService.createAssembly(assembly);
  }

  async updateAssembly(id: number, assembly: Omit<AssemblyDef, 'id'>): Promise<AssemblyDef> {
    return ApiService.updateAssembly(id, assembly);
  }

  async getGroupComponents(groupId: number): Promise<GroupComponents> {
    return ApiService.getGroupComponents(groupId);
  }

  async getGroups(): Promise<LineGroup[]> {
    return ApiService.getGroups();
  }

  async createGroup(group: Omit<LineGroup, 'id'>): Promise<LineGroup> {
    return ApiService.createGroup(group);
  }

  async getOperations(): Promise<LineOperation[]> {
    return ApiService.getOperations();
  }

  async createOperation(operation: Omit<LineOperation, 'ID'>): Promise<LineOperation> {
    return ApiService.createOperation(operation);
  }

  async deleteOperation(id: number): Promise<void> {
    return ApiService.deleteOperation(id);
  }

  async updateStationFields(id: number, data: { station_name: string; station_id: string; op: number; id_group: number; current_op: number }): Promise<LineOperation> {
    return ApiService.updateStationFields(id, data);
  }

  async updateGroupAssembly(groupId: number, assemblyName: string): Promise<LineGroup> {
    return ApiService.updateGroupAssembly(groupId, assemblyName);
  }

  async updateGroupAsmFlag(groupId: number, value: number): Promise<LineGroup> {
    return ApiService.updateGroupAsmFlag(groupId, value);
  }
}

export class DbConfigRepositoryImpl implements IDbConfigRepository {
  getActiveDrains(signal: AbortSignal) {
    return ApiService.getActiveDrains(signal);
  }

  async getConfig(): Promise<DbConfig> {
    return ApiService.getDbConfig();
  }

  getServerHealth(signal: AbortSignal): Promise<ServerHealthSnapshot> {
    return ApiService.getServerHealth(signal);
  }

  getProcessMonitor(includeHistory: boolean, signal: AbortSignal) {
    return ApiService.getProcessMonitor(includeHistory, signal);
  }

  async getRecordPullJobDatabases(signal: AbortSignal) {
    const [groups, destinations, statuses] = await Promise.all([
      ApiService.getRecordPullGroups(signal),
      ApiService.getRecordPullDestinations(signal),
      this.getRecordPullJobStatus(signal),
    ]);
    return recordPullDatabasesByJob(groups, destinations, statuses);
  }

  async getRecordPullRouting(signal?: AbortSignal): Promise<RecordPullRouting> {
    const [groups, stations, destinations] = await Promise.all([
      ApiService.getRecordPullGroups(signal),
      ApiService.getRecordPullStations(signal),
      ApiService.getRecordPullDestinations(signal),
    ]);
    return { groups, stations, destinations };
  }

  async getRecordPullSetup(signal?: AbortSignal): Promise<RecordPullSetup> {
    const [routing, sources, jobStatus] = await Promise.all([
      this.getRecordPullRouting(signal),
      ApiService.getRecordPullSources(signal),
      this.getRecordPullJobStatus(signal),
    ]);
    return { ...routing, sources, jobStatus };
  }

  getRecordPullJobStatus(signal?: AbortSignal) {
    return ApiService.getRecordPullGroupsJobStatus(signal);
  }

  createIndividualRecordPullJob(setup: IndividualRecordPullJobSetup) {
    return ApiService.createIndividualRecordPullJob(setup);
  }

  getRecordPullPendingCounts(groupId: number, signal?: AbortSignal) {
    return ApiService.getRecordPullPendingCounts(groupId, signal, true);
  }

  async setRecordsPerPull(groupId: number, recordsPerPull: number): Promise<void> {
    await ApiService.updateRecordPullGroup(groupId, { num_recs_pull: String(recordsPerPull) });
  }

  async setRecordPullJobEnabled(jobName: string, enabled: boolean) {
    const result = await ApiService.toggleAgentJob(jobName, enabled);
    if (!result.success || result.enabled !== enabled || result.job_name !== jobName) {
      throw new Error('SQL Agent did not confirm the job change.');
    }
    return { job_name: result.job_name, enabled: result.enabled, running: result.running, queued: result.queued };
  }

  updateIndividualRecordPullSource(groupId: number, payload: IndividualRecordPullSourceUpdate) {
    return ApiService.updateIndividualRecordPullSource(groupId, payload);
  }

  async saveConfig(config: DbConfig): Promise<void> {
    return ApiService.saveDbConfig(config);
  }

  async switchSite(siteId: string): Promise<DbConfig> {
    return ApiService.switchSite(siteId);
  }

  async testConnection(config: DbConfig): Promise<boolean> {
    const res = await ApiService.testDbConnection(config);
    return res.success;
  }

  async discoverDatabases(config: DbConfig): Promise<string[]> {
    const res = await ApiService.discoverDatabases(config);
    return res.databases;
  }
}

export class TraceAuditRepositoryImpl implements ITraceAuditRepository {
  previewQueuedEmptyTokenRepairPage(stationOp: number, dbName: string, afterId: number, throughId: number | null, signal: AbortSignal) {
    return ApiService.previewQueuedEmptyTokenRepairPage(stationOp, dbName, afterId, throughId, signal);
  }

  scanEmptyHeaderBufferPage(
    stationOp: number, dbName: string, scope: EmptyHeaderBufferScope,
    afterId: number, throughId: number | null, signal: AbortSignal,
  ) {
    return ApiService.scanEmptyHeaderBufferPage(stationOp, dbName, scope, afterId, throughId, signal);
  }

  stationHeaderSamples(stationOp: number, stationId: string, dbName: string, signal: AbortSignal) {
    return ApiService.stationHeaderSamples(stationOp, stationId, dbName, signal);
  }

  previewPlcHeaderRepair(stationOp: number, sampleId: number, dbName: string, signal: AbortSignal, verifyBuffer = false) {
    return ApiService.previewPlcHeaderRepair(stationOp, sampleId, dbName, signal, verifyBuffer);
  }

  async previewZeroDataCleanup(scope: ZeroDataCleanupScope, signal: AbortSignal) {
    const preview = await ApiService.previewZeroDataCleanup(scope, signal);
    if (preview) return preview;

    const { dbName, stationOp, selection } = scope;
    if (!Number.isSafeInteger(stationOp) || (selection && (
      !Number.isSafeInteger(selection.oldestId) || !Number.isSafeInteger(selection.latestId)
      || selection.oldestId <= 0 || selection.oldestId > selection.latestId
    ))) {
      throw new Error('Refresh the wizard to get a valid operation and record range.');
    }
    const filters: LookupFilter[] = [
      { column: 'StationOP', operator: '=', value: String(stationOp), value2: '' },
      { column: 'DATA', operator: 'LIKE', value: ',%,%,', value2: '' },
      { column: 'DATA', operator: 'NOT LIKE', value: ',%,%,%,', value2: '' },
    ];
    if (selection) {
      filters.push(
        { column: 'StationID', operator: '=', value: selection.stationId, value2: '' },
        { column: 'PROCESSING_ERROR', operator: '=', value: '12', value2: '' },
        { column: 'ID', operator: 'BETWEEN', value: String(selection.oldestId), value2: String(selection.latestId) },
      );
    }

    const patterns = new Set<string>();
    let records = 0;
    let latestId: bigint | null = null;
    for await (const row of this.lookupBufferRows(dbName, filters, signal)) {
      if (row.ID === null || row.DATA === null || !isBlankOrZeroData(row.DATA)) continue;
      latestId ??= BigInt(row.ID);
      patterns.add(row.DATA);
      records++;
    }
    return buildZeroDataCleanupPreview(scope, records, latestId, patterns);
  }

  async scanPlcHeaderMarkers(stationOp: number, dbName: string, signal: AbortSignal, stationId?: string) {
    const filters: LookupFilter[] = [
      { column: 'StationOP', operator: '=', value: String(stationOp), value2: '' },
      { column: 'DATA', operator: 'LIKE', value: plcHeaderMarkerText, value2: '' },
    ];
    if (stationId) filters.push({ column: 'StationID', operator: '=', value: stationId, value2: '' });
    const markers = new Map<string, PlcHeaderMarker>();
    for await (const { ID, DATA, StationID } of this.lookupBufferRows(dbName, filters, signal)) {
      if (!ID || !DATA || !StationID) continue;
      for (const token of plcHeaderMarkersInData(DATA)) {
        const key = JSON.stringify([StationID, token]);
        const marker = markers.get(key);
        if (marker) marker.records++;
        else markers.set(key, { stationId: StationID, token, records: 1, latestId: BigInt(ID) });
      }
    }
    return [...markers.values()].sort((a, b) => b.records - a.records);
  }

  async getPlcHeaderSampleScope(selection: PlcHeaderSampleLookup, signal: AbortSignal) {
    const position = 2 * (selection.pairPosition - 1);
    const filters: LookupFilter[] = [
      { column: 'StationOP', operator: '=', value: String(selection.stationOp), value2: '' },
      { column: 'StationID', operator: '=', value: selection.stationId, value2: '' },
    ];
    const { rows: [reference] } = await ApiService.runLookupQuery({
      db: selection.dbName, table: 'TA_BUFFER_TABLE', top: 1,
      filters: [...filters, { column: 'ID', operator: '=', value: String(selection.sampleId), value2: '' }],
    }, signal);
    const fields = reference?.DATA?.split(',') ?? [];
    const marker = fields[position];
    if (!reference?.ID || !plcHeaderMarkersInData(reference.DATA ?? '').includes(marker)
      || fields[position + 1] !== selection.reading || (reference.Model ?? '') !== selection.model
      || (reference.DataFunction ?? '') !== selection.dataFunction) {
      throw new Error('The sample changed. Find the original header again.');
    }
    const headers = fields.filter((_, index) => index % 2 === 0).join(',');
    let oldest = BigInt(reference.ID);
    let latest = oldest;
    const error = reference.PROCESSING_ERROR === null ? null : Number(reference.PROCESSING_ERROR);
    if (error === 12) {
      filters.push(
        { column: 'DATA', operator: 'LIKE', value: marker, value2: '' },
        { column: 'PROCESSING_ERROR', operator: '=', value: '12', value2: '' },
      );
      for await (const row of this.lookupBufferRows(selection.dbName, filters, signal)) {
        if (!row.ID || !row.DATA || (row.Model ?? '') !== selection.model
          || (row.DataFunction ?? '') !== selection.dataFunction || row.ERROR_MESSAGE !== reference.ERROR_MESSAGE) continue;
        const tokens = row.DATA.split(',');
        if (tokens.length !== fields.length || tokens[position + 1] !== selection.reading
          || tokens.filter((_, index) => index % 2 === 0).join(',') !== headers) continue;
        const id = BigInt(row.ID);
        if (id < oldest) oldest = id;
        if (id > latest) latest = id;
      }
    }
    return {
      headers, oldest_id: String(oldest), latest_id: String(latest),
      processing_error: error, error_message: reference.ERROR_MESSAGE ?? null,
    };
  }

  async scanPlcBufferLayouts(stationOp: number, dbName: string, marker: PlcHeaderMarker, signal: AbortSignal): Promise<PlcBufferLayouts> {
    const result = await ApiService.scanPlcBufferLayouts(stationOp, dbName, marker, signal);
    if (result) return result;
    const filters: LookupFilter[] = [
      { column: 'StationOP', operator: '=', value: String(stationOp), value2: '' },
      { column: 'StationID', operator: '=', value: marker.stationId, value2: '' },
    ];
    const [layouts, mappedHeaders] = await Promise.all([
      this.readLookupPlcLayouts(dbName, filters, marker.token, signal),
      this.readLookupPlcMapping(dbName, filters, signal),
    ]);
    return { layouts, mapped_headers: mappedHeaders };
  }

  private async readLookupPlcLayouts(dbName: string, filters: LookupFilter[], marker: string, signal: AbortSignal) {
    const layouts = new Map<string, PlcBufferLayout>();
    const diagnostic = `UNKNOWN COLUMN(s) ${marker.trim()}.`.toUpperCase();
    for await (const row of this.lookupBufferRows(dbName, filters, signal)) {
      if (!row.ID || !row.DATA) continue;
      const tokens = row.DATA.split(',');
      if (tokens.length % 2 !== 0) continue;
      const headers = tokens.filter((_, index) => index % 2 === 0).join(',');
      const model = row.Model ?? '';
      const dataFunction = row.DataFunction ?? '';
      const key = JSON.stringify([headers, model, dataFunction]);
      let layout = layouts.get(key);
      if (!layout) {
        layout = { headers, model, data_function: dataFunction, latest_id: row.ID, records: 0, pending: 0, requeue: 0 };
        layouts.set(key, layout);
      }
      layout.records++;
      if (row.PROCESSING_ERROR === '0') layout.pending++;
      if (row.PROCESSING_ERROR === '12' && row.ERROR_MESSAGE?.trim().toUpperCase() === diagnostic) layout.requeue++;
    }
    return [...layouts.values()];
  }

  private async readLookupPlcMapping(dbName: string, filters: LookupFilter[], signal: AbortSignal) {
    const { rows } = await ApiService.runLookupQuery({ db: dbName, table: 'TA_LINE_OPERATION', filters }, signal);
    const groups = new Set(rows.flatMap(row => row.id_GROUP ? [row.id_GROUP] : []));
    const mapping = await Promise.all([...groups].map(id => ApiService.getTraceMappingForGroup(Number(id), dbName, signal)));
    return mapping.flatMap(rows => rows.flatMap(row => row.NAME_IN_HEADER ? [row.NAME_IN_HEADER] : []));
  }

  private async *lookupBufferRows(dbName: string, filters: LookupFilter[], signal: AbortSignal) {
    const pageSize = 5000;
    let beforeId: string | null = null;
    for (;;) {
      const { rows } = await ApiService.runLookupQuery({
        db: dbName, table: 'TA_BUFFER_TABLE', order_by: 'ID', order_dir: 'DESC', top: pageSize,
        filters: beforeId ? [...filters, { column: 'ID', operator: '<', value: beforeId, value2: '' }] : filters,
      }, signal);
      yield* rows;
      if (rows.length < pageSize) return;
      const nextId = rows[rows.length - 1].ID;
      if (nextId === null || (beforeId !== null && BigInt(nextId) >= BigInt(beforeId))) {
        throw new Error('The buffer scan could not advance. Try again.');
      }
      beforeId = nextId;
    }
  }

  runQueuedEmptyTokenRepair(sql: string) {
    return ApiService.runTraceAuditSql(sql);
  }

  getWizardErrorSummary(stationOp: number, dbName: string, signal: AbortSignal) {
    return ApiService.getWizardErrorSummary(stationOp, dbName, signal);
  }

  watchWizardAnalysis(
    stationOp: number, errorCode: number, dbName: string, runId: string,
    onStatus: (status: WizardAnalysisStatus) => void, signal: AbortSignal,
  ) {
    return ApiService.watchWizardAnalysis(stationOp, errorCode, dbName, runId, onStatus, signal);
  }

  pauseDrain(runId: string): Promise<{ ok: boolean }> {
    return ApiService.retryConnection(() => ApiService.pauseDrainStation(runId));
  }

  setAuditProcessPaused(runId: string, paused: boolean): Promise<{ ok: boolean }> {
    return ApiService.retryConnection(() => ApiService.setAuditProcessPaused(runId, paused));
  }

  getParseJobProgress(dbName: string, signal: AbortSignal): Promise<ParseJobProgress> {
    return ApiService.getParseJobProgress(dbName, signal);
  }

  async getStationsByError(): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStation();
  }

  async getStationsByErrorForDb(dbName: string): Promise<TraceBufferByStation[]> {
    return ApiService.getTraceBufferByStationForDb(dbName);
  }

  getMappedHeaders(stationOp: number, dbName: string, signal: AbortSignal): Promise<MappedHeadersResponse> {
    return ApiService.getMappedHeaders(stationOp, dbName, signal);
  }

  async getMappingAuditState(dbName: string): Promise<MappingAuditState> {
    return ApiService.getMappingAuditState(dbName);
  }

  async setMappingAuditReady(dbName: string, stationKey: string, mapped: boolean): Promise<MappingAuditState> {
    return ApiService.setMappingAuditReady(dbName, stationKey, mapped);
  }

  async getTraceMappingForGroup(groupId: number, targetDb: string): Promise<TraceMappingRow[]> {
    return ApiService.getTraceMappingForGroup(groupId, targetDb);
  }

  async updateMappingRowName(rowId: number, displayName: string, targetDb: string): Promise<{ status: string }> {
    return ApiService.updateMappingRowName(rowId, displayName, targetDb);
  }

  async deleteMappingRow(rowId: number, targetDb: string): Promise<{ status: string }> {
    return ApiService.deleteMappingRow(rowId, targetDb);
  }
}

export class IndexHealthRepositoryImpl implements IIndexHealthRepository {
  async getAlerts(): Promise<IndexHealthSnapshot> {
    return ApiService.getIndexHealthAlerts();
  }
}

export class FixAdvisorRepositoryImpl implements IFixAdvisorRepository {
  async getRecommendation(req: FixRecommendationRequest, signal?: AbortSignal): Promise<FixRecommendation> {
    return ApiService.getFixRecommendation(req, signal);
  }
  async recordSuccess(code: number, variant: string | null): Promise<{ recorded: boolean }> {
    return ApiService.recordFixSuccess(code, variant);
  }
  async getStatus(signal?: AbortSignal): Promise<FixAdvisorStatus> {
    return ApiService.getFixAdvisorStatus(signal);
  }
}

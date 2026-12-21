import type { ErrorVariantDetail, TraceActiveError, TraceDataRow, WizardErrorSummary } from '../../domain/entities';
import { findPlcHeaderMarker } from '../../domain/plcHeaderEdit';
import type { PlcHeaderRepairTarget } from './usePlcHeaderRepair';

const plcHeaderMarker = /\bBlank\s+NAME\s+found\s+in\s+PLC\s+element\s*\(\s*\d{1,3}\s*\)/i;

export function hasTwoUnnamedHeaders(headers?: string[]) {
  return headers?.length === 2 && headers.every(header => !header.trim());
}

export function zeroDataCleanupStations(messages: WizardErrorSummary['messages'], variants: ErrorVariantDetail[]) {
  const stations = new Set<string>();
  for (const { station_id, message } of messages) {
    if (station_id && /^UNKNOWN\s+COLUMN\(s\)\s*,\s*\.\s*$/i.test(message.trim())) stations.add(station_id);
  }
  for (const variant of variants) {
    if (variant.station_id && hasTwoUnnamedHeaders(variant.headers)) stations.add(variant.station_id);
  }
  return [...stations];
}

export function canAnalyzeMissingHeader(variant: Pick<ErrorVariantDetail, 'variant' | 'headers' | 'sample_message' | 'message'>) {
  return variant.variant === 'empty_headers'
    || hasTwoUnnamedHeaders(variant.headers)
    || (variant.headers?.some(header => plcHeaderMarker.test(header)) ?? false)
    || plcHeaderMarker.test(variant.sample_message ?? variant.message ?? '');
}

export function getDetectedPlcMarker(headers: string[] = [], message = ''): string | undefined {
  return headers.map(findPlcHeaderMarker).find(Boolean) ?? findPlcHeaderMarker(message);
}

export function getPlcHeaderTarget(
  dbName: string, stationOp: number | null, error: TraceActiveError | null,
  summary?: WizardErrorSummary, variants: ErrorVariantDetail[] = [],
  sampleHasMissingHeader = false,
): PlcHeaderRepairTarget | null {
  if (stationOp === null || !error) return null;

  const sampleId = error.sample_id ?? error.Oldest_ID;
  if (error.Error_Code !== 12) {
    return sampleId > 0 && sampleHasMissingHeader ? { dbName, stationOp, sampleId } : null;
  }

  const variant = variants.find(item => item.sample_id === error.sample_id)
    ?? variants.find(item => error.data_filter_sql && item.pattern_sql === error.data_filter_sql);
  const variantStations = variant ? zeroDataCleanupStations([{
    station_id: variant.station_id ?? null,
    message: variant.sample_message ?? variant.message ?? '',
    records: variant.Records,
  }], [variant]) : [];
  const zeroDataCandidate = hasTwoUnnamedHeaders(error.headers) || variantStations.length > 0;
  if (zeroDataCandidate && summary) {
    const stations = zeroDataCleanupStations(summary.messages, variants);
    const stationId = variant?.station_id ?? (stations.length === 1 ? stations[0] : undefined);
    if (stationId && summary.Oldest_ID > 0 && summary.Latest_ID >= summary.Oldest_ID) {
      return { dbName, stationOp, selection: { stationId, oldestId: summary.Oldest_ID, latestId: summary.Latest_ID } };
    }
  }

  const canSearch = sampleHasMissingHeader || zeroDataCandidate || (variant && canAnalyzeMissingHeader(variant));
  return sampleId > 0 && canSearch
    ? { dbName, stationOp, sampleId }
    : null;
}

export interface EmptyHeaderRepairAction {
  pairIndex: number;
  action: 'delete' | 'rename';
  newName: string;
}

export function getEmptyHeaderRepairScope(
  recordId: number, variantFilter: string | null | undefined, raw: string,
  rows: Pick<TraceDataRow, 'header' | 'value'>[],
) {
  const parts = raw.split(',');
  if (!rows.length || parts.length !== rows.length * 2 || rows.some((row, index) =>
    row.header !== parts[index * 2].trim() || row.value !== parts[index * 2 + 1].trim(),
  )) return null;

  const filter = variantFilter?.trim() || (Number.isSafeInteger(recordId) && recordId > 0 ? `ID = ${recordId}` : null);
  if (!filter) return null;

  return { filter, headers: rows.map((_, index) => parts[index * 2]) };
}

export function buildHeaderStructureGuard(headers: string[], column = 'DATA'): string {
  const quote = (value: string) => `N'${value.replace(/'/g, "''")}'`;
  const json = `N'["' + REPLACE(STRING_ESCAPE(CAST(${column} AS NVARCHAR(MAX)), 'json'), N',', N'","') + N'"]'`;
  const expected = headers.map((header, index) => `WHEN ${index * 2} THEN ${quote(header)}`).join(' ');
  return `${column} IS NOT NULL AND (SELECT COUNT(*) FROM OPENJSON(${json})) = ${headers.length * 2} AND NOT EXISTS (SELECT 1 FROM OPENJSON(${json}) AS token WHERE CONVERT(int, token.[key]) % 2 = 0 AND token.[value] COLLATE Latin1_General_100_BIN2 <> (CASE CONVERT(int, token.[key]) ${expected} END) COLLATE Latin1_General_100_BIN2)`;
}

export function buildEmptyHeaderRepairSql(
  dbName: string, stationOp: number, errorCode: number, filter: string,
  headers: string[], actions: EmptyHeaderRepairAction[],
): string {
  return buildScopedHeaderUpdate(dbName, stationOp, errorCode,
    `(${filter}) AND (${buildHeaderStructureGuard(headers, 'b.DATA')})`, actions);
}

export function buildScopedHeaderUpdate(
  dbName: string, stationOp: number, errorCode: number, filter: string,
  actions: EmptyHeaderRepairAction[], reset = false,
): string {
  const quote = (value: string) => `N'${value.replace(/'/g, "''")}'`;
  const json = `N'["' + REPLACE(STRING_ESCAPE(CAST(b.DATA AS NVARCHAR(MAX)), 'json'), N',', N'","') + N'"]'`;
  const replacements = actions.filter(action => action.action === 'rename')
    .map(action => `WHEN ${action.pairIndex * 2} THEN ${quote(action.newName.trim())}`).join(' ');
  const deleted = actions.filter(action => action.action === 'delete').map(action => action.pairIndex);
  const keep = deleted.length ? `WHERE CONVERT(int, token.[key]) / 2 NOT IN (${deleted.join(', ')})` : '';
  const value = replacements ? `CASE CONVERT(int, token.[key]) ${replacements} ELSE token.[value] END` : 'token.[value]';
  const counter = reset && deleted.length ? `, [Counter] = [Counter] - ${deleted.length}` : '';
  const requeue = reset ? ', PROCESSING_ERROR = 0' : '';
  return `UPDATE b WITH (ROWLOCK)\nSET DATA = (SELECT STRING_AGG(CONVERT(NVARCHAR(MAX), ${value}), N',') WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) FROM OPENJSON(${json}) AS token ${keep})${counter}${requeue}\nFROM [${dbName.replace(/]/g, ']]')}].[dbo].[TA_BUFFER_TABLE] AS b\nWHERE b.StationOP = ${stationOp} AND b.PROCESSING_ERROR = ${errorCode}\n  AND (${filter});`;
}

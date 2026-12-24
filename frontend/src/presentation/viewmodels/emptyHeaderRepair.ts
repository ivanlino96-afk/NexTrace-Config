import type { EmptyHeaderBufferScope, ErrorVariantDetail, TraceActiveError, TraceBufferDataScope, TraceDataRow, WizardErrorSummary } from '../../domain/entities';
import { findPlcHeaderMarker } from '../../domain/plcHeaderEdit';
import { isBlankOrZeroData } from '../../domain/zeroDataCleanup';
import type { PlcHeaderRepairTarget } from './usePlcHeaderRepair';

const plcHeaderMarker = /\bBlank\s+NAME\s+found\s+in\s+PLC\s+element\s*\(\s*\d{1,3}\s*\)/i;

export function hasTwoUnnamedHeaders(headers?: string[]) {
  return headers?.length === 2 && headers.every(header => !header.trim());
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
  sample?: { data?: string; stationId?: string | null; hasMissingHeader?: boolean },
): PlcHeaderRepairTarget | null {
  if (stationOp === null || !error) return null;

  const sampleId = error.sample_id ?? error.Oldest_ID;
  if (sampleId <= 0) return null;
  const variant = variants.find(item => item.sample_id === error.sample_id)
    ?? variants.find(item => error.data_filter_sql && item.pattern_sql === error.data_filter_sql);
  if (error.Error_Code === 12 && sample?.data !== undefined && isBlankOrZeroData(sample.data)) {
    const stations = [...new Set(summary?.messages.flatMap(item => item.station_id ? [item.station_id] : []))];
    const stationId = sample.stationId ?? variant?.station_id ?? (stations.length === 1 ? stations[0] : undefined);
    if (!stationId) return null;
    const hasRange = summary && summary.Oldest_ID > 0 && summary.Latest_ID >= summary.Oldest_ID;
    const oldestId = hasRange ? summary.Oldest_ID : sampleId;
    const latestId = hasRange ? summary.Latest_ID : sampleId;
    return { dbName, stationOp, selection: { stationId, oldestId, latestId } };
  }

  const tokens = sample?.data?.split(',').map(token => token.trim());
  const hasReadingWithoutHeader = tokens && tokens.length % 2 === 0 && tokens.some((token, index) =>
    index % 2 === 0 && (token ? findPlcHeaderMarker(token) === token : !!tokens[index + 1]),
  );
  const canSearch = sample?.hasMissingHeader || hasReadingWithoutHeader || (
    sample?.data === undefined && error.Error_Code === 12
    && (hasTwoUnnamedHeaders(error.headers) || (variant && canAnalyzeMissingHeader(variant)))
  );
  return canSearch ? { dbName, stationOp, sampleId } : null;
}

export interface EmptyHeaderRepairAction {
  pairIndex: number;
  action: 'delete' | 'rename';
  newName: string;
}

export function getOtherBufferHeaderScope(
  stationOp: number, sample: Partial<TraceBufferDataScope> | undefined, headers: string[],
  actions: (EmptyHeaderRepairAction & { numeric: boolean })[],
): EmptyHeaderBufferScope | null {
  if (sample?.station_op !== stationOp || !sample.station_id?.trim()) return null;
  const renames = actions.filter(item => item.action === 'rename').map(item => ({
    pair_index: item.pairIndex, new_name: item.newName.trim(), numeric: item.numeric,
  }));
  if (!renames.length) return null;
  return { station_id: sample.station_id, headers: [...headers], renames };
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
  actions: EmptyHeaderRepairAction[], reset = false, numericPositions: number[] = [],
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
  const readings = numericPositions.map(pos => pos * 2 + 1).join(', ');
  const numericGuard = readings ? `\n  AND NOT EXISTS (SELECT 1 FROM OPENJSON(${json}) AS token\n    WHERE CONVERT(int, token.[key]) IN (${readings})\n      AND (DATALENGTH(token.[value]) > 8000 OR TRY_CONVERT(float, NULLIF(TRIM(CONVERT(nvarchar(4000), token.[value])), N'')) IS NULL))` : '';
  return `UPDATE b WITH (ROWLOCK)\nSET DATA = (SELECT STRING_AGG(CONVERT(NVARCHAR(MAX), ${value}), N',') WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) FROM OPENJSON(${json}) AS token ${keep})${counter}${requeue}\nFROM [${dbName.replace(/]/g, ']]')}].[dbo].[TA_BUFFER_TABLE] AS b\nWHERE b.StationOP = ${stationOp} AND b.PROCESSING_ERROR = ${errorCode}\n  AND (${filter})${numericGuard};`;
}

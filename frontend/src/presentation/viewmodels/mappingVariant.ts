import type { ErrorVariantDetail } from '../../domain/entities';
import { buildHeaderStructureGuard } from './emptyHeaderRepair';

export function scopeHeaderVariant(variant: ErrorVariantDetail, latestId: number): ErrorVariantDetail {
  const duplicate = variant.variant === 'duplicate_columns';
  if (!duplicate && variant.variant !== 'missing_columns') return variant;
  const { headers, station_id: station, sample_id: first } = variant;
  if (!headers?.length || headers.some(h => !h.trim()) || duplicate !== (new Set(headers).size !== headers.length)) {
    return { ...variant, pattern_sql: null };
  }
  let scope = variant.pattern_sql;
  // A shared error message and thousands of interleaved IDs defeat the range filter.
  if (!scope) {
    if (!station || !Number.isSafeInteger(first) || first < 1 || !Number.isSafeInteger(latestId) || latestId < first) {
      return variant;
    }
    const literal = `N'${station.replace(/'/g, "''")}'`;
    scope = `StationID COLLATE Latin1_General_100_BIN2 = ${literal} AND DATALENGTH(CONVERT(nvarchar(max), StationID)) = DATALENGTH(${literal}) AND ID BETWEEN ${first} AND ${latestId}`;
  }
  return { ...variant, pattern_sql: `((${scope}) AND (${buildHeaderStructureGuard(headers)}))` };
}

// Recheck the effective station mapping at execution time. A numeric mapping can
// silently turn a nonempty identifier into NULL even when every header exists.
export function buildMappedRetryFilter(dbName: string, groupId: number, filter: string) {
  const db = `[${dbName.replace(/]/g, ']]')}].[dbo]`;
  return `(${filter})
  AND EXISTS (
    SELECT 1 FROM ${db}.[TA_LINE_OPERATION] AS op WITH (NOLOCK)
    WHERE op.StationOP = TA_BUFFER_TABLE.StationOP AND op.StationID = TA_BUFFER_TABLE.StationID
      AND op.id_GROUP = ${groupId}
      AND NOT EXISTS (
        SELECT 1 FROM (
          SELECT CONVERT(int, [key]) AS pos, [value] AS header,
                 LEAD([value]) OVER (ORDER BY CONVERT(int, [key])) AS reading
          FROM OPENJSON(N'["' + REPLACE(STRING_ESCAPE(CAST(TA_BUFFER_TABLE.DATA AS NVARCHAR(MAX)), 'json'), N',', N'","') + N'"]')
        ) AS pair
        LEFT JOIN ${db}.[TA_LINE_OPERATION_MAPPING] AS m WITH (NOLOCK)
          ON m.LINE_OPERATION = op.ID AND m.NAME_IN_HEADER = pair.header COLLATE DATABASE_DEFAULT
        WHERE pair.pos % 2 = 0 AND (
          m.DISPLAY_NAME IS NULL OR
          (m.[Numeric] = 1 AND pair.reading <> N'' AND
           (ISNUMERIC(pair.reading) = 0 OR PATINDEX(N'%[0-9]%', COALESCE(pair.reading, N'')) = 0))
        )
      )
  )`;
}

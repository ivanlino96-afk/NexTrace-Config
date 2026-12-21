import type { ZeroDataCleanupPreview, ZeroDataCleanupScope } from './entities';

const whitespace = /^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;
const zero = /^(?:[+-]?(?:0+(?:\.0*)?|\.0+)(?:[eE][+-]?[0-9]+)?)?$/;

export function isBlankOrZeroData(data: string): boolean {
  const tokens = data.split(',');
  if (tokens.length !== 4) return false;
  const [firstHeader, firstValue, secondHeader, secondValue] = tokens.map(token => token.replace(whitespace, ''));
  return !firstHeader && !secondHeader && zero.test(firstValue) && zero.test(secondValue);
}

export function buildZeroDataCleanupPreview(
  scope: ZeroDataCleanupScope,
  records: number,
  latestId: bigint | null,
  dataPatterns: ReadonlySet<string>,
): ZeroDataCleanupPreview {
  const { dbName, stationOp, selection } = scope;
  const result = { station_id: selection?.stationId ?? null, records, recommendation: 'clear_zero_data' as const };
  if (latestId === null) return { ...result, sql: null };
  const literal = (value: string) => `N'${value.replace(/'/g, "''")}'`;
  const selectionFilter = selection
    ? `\n  AND b.PROCESSING_ERROR = 12 AND b.StationID = ${literal(selection.stationId)} AND b.ID >= ${selection.oldestId}`
    : '';
  const patterns = literal(JSON.stringify([...dataPatterns]));
  return {
    ...result,
    sql: `UPDATE b WITH (ROWLOCK)
SET DATA = '',
    PROCESSING_ERROR = CASE WHEN b.PROCESSING_ERROR = 12 THEN 0 ELSE b.PROCESSING_ERROR END,
    ERROR_MESSAGE = CASE WHEN b.PROCESSING_ERROR = 12 THEN NULL ELSE b.ERROR_MESSAGE END
FROM [${dbName.replace(/]/g, ']]')}].[dbo].[TA_BUFFER_TABLE] b
WHERE b.StationOP = ${stationOp} AND b.ID <= ${latestId}${selectionFilter}
  AND EXISTS (
    SELECT 1 FROM OPENJSON(${patterns}) p
    WHERE DATALENGTH(CONVERT(nvarchar(max), b.DATA)) = DATALENGTH(p.[value])
      AND CONVERT(nvarchar(max), b.DATA) COLLATE Latin1_General_100_BIN2 = p.[value]
  )
OPTION (MAXDOP 2);`,
  };
}

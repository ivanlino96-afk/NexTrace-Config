export interface ZeroDataCleanupScope {
  stationOp: number;
  stationId: string;
  dbName: string;
  oldestId: number;
  latestId: number;
}

const whitespace = [9, 10, 11, 12, 13, 28, 29, 30, 31, 32, 133, 160, 5760,
  8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288];
const sqlWhitespace = `CONCAT(${whitespace.map(code => `NCHAR(${code})`).join(', ')})`;

// Check the original digits so even a nonzero value smaller than SQL's numeric precision is preserved.
const zeroDataPredicate = `EXISTS (
    SELECT 1
    FROM OPENJSON(N'["' + REPLACE(STRING_ESCAPE(COALESCE(CONVERT(nvarchar(max), DATA), N''), 'json'), N',', N'","') + N'"]') token
    CROSS APPLY (VALUES (TRIM(${sqlWhitespace} FROM token.[value]) COLLATE Latin1_General_100_BIN2)) clean(token_text)
    CROSS APPLY (VALUES (PATINDEX(N'%[eE]%', clean.token_text))) exp(position)
    CROSS APPLY (VALUES (
        CASE WHEN exp.position = 0 THEN clean.token_text ELSE LEFT(clean.token_text, exp.position - 1) END,
        SUBSTRING(clean.token_text, exp.position + 1, 2147483647)
    )) parts(mantissa, exponent)
    CROSS APPLY (VALUES (
        CASE WHEN LEFT(parts.mantissa, 1) IN (N'+', N'-') THEN STUFF(parts.mantissa, 1, 1, N'') ELSE parts.mantissa END,
        CASE WHEN LEFT(parts.exponent, 1) IN (N'+', N'-') THEN STUFF(parts.exponent, 1, 1, N'') ELSE parts.exponent END
    )) unsigned(mantissa, exponent)
    HAVING COUNT(*) = 4 AND SUM(CASE
        WHEN token.[key] IN ('0', '2') AND DATALENGTH(clean.token_text) = 0 THEN 1
        WHEN token.[key] IN ('1', '3')
         AND CHARINDEX(N'0', unsigned.mantissa) > 0
         AND unsigned.mantissa NOT LIKE N'%[^0.]%'
         AND DATALENGTH(unsigned.mantissa) - DATALENGTH(REPLACE(unsigned.mantissa, N'.', N'')) <= 2
         AND (exp.position = 0 OR (DATALENGTH(unsigned.exponent) > 0 AND unsigned.exponent NOT LIKE N'%[^0-9]%'))
         THEN 1 ELSE 0 END) = 4
)`;

export function buildZeroDataCleanup(scope: ZeroDataCleanupScope) {
  const { dbName, stationId, stationOp, oldestId, latestId } = scope;
  if (![stationOp, oldestId, latestId].every(value => Number.isSafeInteger(value) && value > 0) || oldestId > latestId || !stationId.trim()) {
    throw new Error('Refresh the error summary to get the current station and record range.');
  }
  const filter = `[StationID] = N'${stationId.replace(/'/g, "''")}'
  AND [ID] BETWEEN ${oldestId} AND ${latestId}
  AND ${zeroDataPredicate}`;
  const sql = `UPDATE [${dbName.replace(/]/g, ']]')}].[dbo].[TA_BUFFER_TABLE] WITH (ROWLOCK)
SET DATA = '', PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL
WHERE [StationOP] = ${stationOp} AND PROCESSING_ERROR = 12
  AND ${filter};`;
  return { filter, sql };
}

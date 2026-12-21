export const plcHeaderMarkerText = 'Blank NAME found in PLC';
const markerInMessage = /\bBlank\s+NAME\s+found\s+in\s+PLC(?:\s+element\s*\(\s*\d+\s*\))?/i;

export interface PlcHeaderMarker {
  stationId: string;
  token: string;
  records: number;
  latestId: bigint;
}

export interface PlcBufferLayout {
  headers: string;
  model: string;
  data_function: string;
  records: number;
  pending: number;
  requeue: number;
  latest_id: string;
}

export interface PlcBufferLayouts {
  layouts: PlcBufferLayout[];
  mapped_headers: string[];
}

export function findPlcHeaderMarker(text: string): string | undefined {
  return text.match(markerInMessage)?.[0];
}

export function plcHeaderMarkersInData(data: string): string[] {
  const tokens = data.split(',');
  if (tokens.length % 2 !== 0) return [];
  const markers = tokens.filter((token, index) => {
    const name = token.trim();
    return index % 2 === 0 && findPlcHeaderMarker(name) === name;
  });
  return markers.filter((marker, index) => markers.indexOf(marker) === index && markers.lastIndexOf(marker) === index);
}

export function buildPlcHeaderEditSql(
  dbName: string, stationOp: number, marker: PlcHeaderMarker, edit: 'header' | 'value', input: string,
  layouts?: PlcBufferLayout[],
): string | null {
  const replacement = edit === 'header' ? input.trim() : input;
  if (!Number.isSafeInteger(stationOp) || /[,\r\n\u0000]/.test(replacement) || (edit === 'header' && (
    !replacement || replacement.length > 128 || findPlcHeaderMarker(replacement)
  )) || (layouts && (edit !== 'header' || layouts.length === 0))) return null;

  const quote = (value: string) => `N'${value.replace(/'/g, "''")}'`;
  const source = quote(marker.token);
  const destination = quote(replacement);
  const markerMatch = `CONVERT(int, token.[key]) % 2 = 0
          AND DATALENGTH(token.[value]) = DATALENGTH(${source})
          AND token.[value] COLLATE Latin1_General_100_BIN2 = ${source}`;
  const duplicateCount = edit === 'header'
    ? `, COUNT(CASE WHEN CONVERT(int, token.[key]) % 2 = 0
        AND TRIM(token.[value]) COLLATE Latin1_General_100_CI_AS = ${destination} THEN 1 END) AS duplicates`
    : '';
  const duplicateGuard = edit === 'header' ? ' AND structure.duplicates = 0' : '';
  const diagnostic = quote(`UNKNOWN COLUMN(s) ${marker.token.trim()}.`);
  const tablePrefix = `[${dbName.replace(/]/g, ']]')}].[dbo]`;
  const reviewedLayouts = layouts?.map(({ headers, model, data_function, latest_id }) => ({ headers, model, data_function, latest_id }));
  const idGuard = layouts ? '' : ` AND b.ID <= ${marker.latestId}`;
  const headerShape = layouts ? `,
           STRING_AGG(CASE WHEN CONVERT(int, token.[key]) % 2 = 0 THEN token.[value] END, N',')
             WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) AS headers` : '';
  const layoutGuard = reviewedLayouts ? `
  AND EXISTS (
      SELECT 1 FROM OPENJSON(${quote(JSON.stringify(reviewedLayouts))}) WITH (
          headers nvarchar(max), model nvarchar(256), data_function nvarchar(256), latest_id bigint
      ) matched
      WHERE b.ID <= matched.latest_id
        AND ISNULL(CONVERT(nvarchar(256), b.Model), N'') COLLATE Latin1_General_100_CI_AS = matched.model
        AND ISNULL(CONVERT(nvarchar(256), b.DataFunction), N'') COLLATE Latin1_General_100_CI_AS = matched.data_function
        AND DATALENGTH(structure.headers) = DATALENGTH(matched.headers)
        AND structure.headers COLLATE Latin1_General_100_BIN2 = matched.headers
  )
  AND EXISTS (
      SELECT 1 FROM ${tablePrefix}.[TA_LINE_OPERATION] o WITH (NOLOCK)
      JOIN ${tablePrefix}.[TA_LINE_OPERATION_MAP] m WITH (NOLOCK) ON m.id_GROUP = o.id_GROUP
      WHERE o.StationOP = b.StationOP AND o.StationID = b.StationID
        AND TRIM(m.NAME_IN_HEADER) COLLATE Latin1_General_100_CI_AS = ${destination}
  )` : '';
  const requeue = edit === 'header' ? `,
    PROCESSING_ERROR = CASE WHEN b.PROCESSING_ERROR = 12 AND TRIM(CONVERT(nvarchar(max), b.ERROR_MESSAGE)) = ${diagnostic} THEN 0 ELSE b.PROCESSING_ERROR END,
    ERROR_MESSAGE = CASE WHEN b.PROCESSING_ERROR = 12 AND TRIM(CONVERT(nvarchar(max), b.ERROR_MESSAGE)) = ${diagnostic} THEN NULL ELSE b.ERROR_MESSAGE END` : '';
  return `UPDATE b WITH (ROWLOCK)
SET DATA = repaired.data${requeue}
FROM ${tablePrefix}.[TA_BUFFER_TABLE] b
CROSS APPLY (VALUES (
    N'["' + REPLACE(STRING_ESCAPE(CONVERT(nvarchar(max), b.DATA), 'json'), N',', N'","') + N'"]'
)) src(tokens)
CROSS APPLY (
    SELECT COUNT(*) AS tokens, COUNT(CASE WHEN marker_flag.is_marker = 1 THEN 1 END) AS markers,
           MIN(CASE WHEN marker_flag.is_marker = 1 THEN CONVERT(int, token.[key]) END) AS position${duplicateCount}${headerShape}
    FROM OPENJSON(src.tokens) token
    CROSS APPLY (VALUES (CASE WHEN ${markerMatch} THEN 1 ELSE 0 END)) marker_flag(is_marker)
) structure
CROSS APPLY (
    SELECT STRING_AGG(replacement.part, N',') WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) AS data
    FROM OPENJSON(src.tokens) token
    CROSS APPLY (VALUES (CONVERT(nvarchar(max), CASE
        WHEN CONVERT(int, token.[key]) = structure.position${edit === 'value' ? ' + 1' : ''} THEN ${destination}
        ELSE token.[value] END))) replacement(part)
) repaired
WHERE b.StationOP = ${stationOp} AND b.StationID = ${quote(marker.stationId)}${idGuard}
  AND CHARINDEX(${source}, CONVERT(nvarchar(max), b.DATA) COLLATE Latin1_General_100_BIN2) > 0
  AND structure.tokens % 2 = 0 AND structure.markers = 1${duplicateGuard}${layoutGuard}
OPTION (MAXDOP 2);`;
}

from ...domain.entities import EmptyHeaderBufferScope

PAGE_SIZE = 10_000


def _literal(value: str) -> str:
    return "N'" + value.replace("'", "''") + "'"


def _scope_filter(scope: EmptyHeaderBufferScope, station_op: int | None = None) -> str:
    operation = ':station_op' if station_op is None else str(station_op)
    station = ':station_id' if station_op is None else _literal(scope.station_id)
    other_statuses = ' AND b.PROCESSING_ERROR <> 12' if scope.mode == 'unnamed' else ''
    return f'b.StationOP = {operation} AND b.StationID = {station}{other_statuses}'


_DATA = 'CONVERT(nvarchar(max), b.DATA)'
_TOKENS = f"OPENJSON(N'[\"' + REPLACE(STRING_ESCAPE({_DATA}, 'json'), N',', N'\",\"') + N'\"]')"


def _structure_filter(scope: EmptyHeaderBufferScope) -> str:
    # The comma count forces each wildcard to consume exactly one reading.
    pattern = ','.join(token for header in scope.headers for token in (
        ''.join('~' + ch if ch in '~%_[' else ch for ch in header), '%',
    ))
    if len(pattern.encode('utf-16-le')) <= 8000:
        structure = f"{_DATA} COLLATE Latin1_General_100_BIN2 LIKE {_literal(pattern)} ESCAPE N'~'"
    else:
        expected = ' '.join(f'WHEN {index * 2} THEN {_literal(header)}' for index, header in enumerate(scope.headers))
        structure = f"""NOT EXISTS (SELECT 1 FROM {_TOKENS} token
          WHERE CONVERT(int, token.[key]) % 2 = 0 AND CONVERT(varbinary(max), token.[value]) <>
          CONVERT(varbinary(max), CASE CONVERT(int, token.[key]) {expected} END))"""

    return f"""b.DATA IS NOT NULL
      AND DATALENGTH({_DATA}) - DATALENGTH(REPLACE({_DATA}, N',', N'')) = {2 * (len(scope.headers) * 2 - 1)}
      AND {structure}"""


def _numeric_filter(scope: EmptyHeaderBufferScope) -> str:
    numeric_positions = ', '.join(str(rename.pair_index * 2 + 1) for rename in scope.renames if rename.numeric)
    if not numeric_positions:
        return '1 = 1'
    return f"""NOT EXISTS (SELECT 1 FROM {_TOKENS} token
        WHERE CONVERT(int, token.[key]) IN ({numeric_positions})
          AND (DATALENGTH(token.[value]) > 8000 OR
            TRY_CONVERT(float, NULLIF(TRIM(CONVERT(nvarchar(4000), token.[value])), N'')) IS NULL))"""


def empty_header_scan_sql(db_name: str, scope: EmptyHeaderBufferScope) -> str:
    table = f"[{db_name.replace(']', ']]')}].[dbo].[TA_BUFFER_TABLE]"
    scope_filter = _scope_filter(scope)
    return f"""
DECLARE @restore_nocount bit = CASE WHEN (@@OPTIONS & 512) = 0 THEN 1 ELSE 0 END;
SET NOCOUNT ON;
DECLARE @upper bigint = :through_id, @last bigint, @scanned int;
IF @upper IS NULL
    SELECT @upper = MAX(b.ID) FROM {table} b WITH (NOLOCK) WHERE {scope_filter};

DECLARE @page TABLE (ID bigint NOT NULL PRIMARY KEY);
INSERT @page (ID)
SELECT DISTINCT TOP ({PAGE_SIZE}) b.ID
FROM {table} b WITH (NOLOCK)
WHERE {scope_filter} AND b.ID > :after_id AND b.ID <= @upper
ORDER BY b.ID OPTION (MAXDOP 2, RECOMPILE);

SELECT @last = MAX(ID), @scanned = COUNT(*) FROM @page;
IF @restore_nocount = 1 SET NOCOUNT OFF;

SELECT b.PROCESSING_ERROR, COUNT_BIG(eligible.ID), MAX(eligible.ID), @scanned, @last, @upper,
    COUNT_BIG(b.ID) - COUNT_BIG(eligible.ID)
FROM @page p LEFT JOIN {table} b WITH (NOLOCK) ON b.ID = p.ID AND {scope_filter}
    AND {_structure_filter(scope)}
CROSS APPLY (SELECT CASE WHEN {_numeric_filter(scope)} THEN b.ID END AS ID) AS eligible
GROUP BY b.PROCESSING_ERROR OPTION (MAXDOP 2, RECOMPILE);
"""


def empty_header_update_sql(db_name: str, station_op: int, scope: EmptyHeaderBufferScope, latest_id: int) -> str:
    table = f"[{db_name.replace(']', ']]')}].[dbo].[TA_BUFFER_TABLE]"
    replacements = ' '.join(f'WHEN {rename.pair_index * 2} THEN {_literal(rename.new_name)}' for rename in scope.renames)
    return f"""UPDATE b WITH (ROWLOCK)
SET DATA = (SELECT STRING_AGG(CONVERT(nvarchar(max), CASE CONVERT(int, token.[key])
    {replacements} ELSE token.[value] END), N',') WITHIN GROUP (ORDER BY CONVERT(int, token.[key]))
    FROM {_TOKENS} AS token)
FROM {table} b
WHERE {_scope_filter(scope, station_op)} AND b.ID <= {latest_id}
  AND {_structure_filter(scope)}
  AND {_numeric_filter(scope)}
OPTION (MAXDOP 2);"""

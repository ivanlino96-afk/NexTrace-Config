"""Shared SQL for previewing and removing surplus trailing DATA tokens."""

_WHITESPACE = " + ".join([
    "N' '",
    *(f"NCHAR({code})" for code in (
        9, 10, 11, 12, 13, 160, 5760, *range(8192, 8203),
        8232, 8233, 8239, 8287, 12288, 65279,
    )),
])
_NON_SPACE = f"(N'%[^' + {_WHITESPACE} + N']%')"
_NON_SUFFIX = f"(N'%[^,' + {_WHITESPACE} + N']%')"
QUEUED_EMPTY_TOKEN_PAGE_SIZE = 20_000

# Keep the final empty value when the last nonempty token is a header.
_TRAILING_TOKEN_PLAN = f"""
CROSS APPLY (VALUES (CONVERT(nvarchar(max), b.DATA) COLLATE Latin1_General_100_BIN2)) src(data)
CROSS APPLY (VALUES (
    CASE WHEN PATINDEX({_NON_SUFFIX}, RIGHT(COALESCE(src.data, N''), 1)) = 0
        THEN NULLIF(PATINDEX({_NON_SUFFIX}, REVERSE(COALESCE(src.data, N''))), 0)
    END
)) tail(offset_from_end)
CROSS APPLY (VALUES (
    NULLIF(CHARINDEX(N',', src.data, LEN(src.data + N'#') - tail.offset_from_end + 1), 0)
)) suffix(first_comma)
CROSS APPLY (VALUES (LEFT(src.data, suffix.first_comma - 1))) prefix(data)
CROSS APPLY (VALUES (
    CASE WHEN (LEN(prefix.data + N'#') - LEN(REPLACE(prefix.data, N',', N'') + N'#')) % 2 = 1
        THEN suffix.first_comma
        ELSE NULLIF(CHARINDEX(N',', src.data, suffix.first_comma + 1), 0)
    END
)) cut(position)
CROSS APPLY (VALUES (LEFT(src.data, cut.position - 1))) cleaned(data)
"""

_TRAILING_TOKEN_FILTER = f"""
  AND cut.position > 1
  AND NOT EXISTS (
      SELECT 1
      FROM OPENJSON(COALESCE(
          N'["' + REPLACE(STRING_ESCAPE(cleaned.data, 'json'), N',', N'","') + N'"]',
          N'[]'
      )) AS token
      WHERE CONVERT(int, token.[key]) % 2 = 0
        AND PATINDEX({_NON_SPACE}, token.[value] COLLATE Latin1_General_100_BIN2) = 0
  )
"""


def _buffer_table(db_name: str) -> str:
    return f"[{db_name.replace(']', ']]')}].[dbo].[TA_BUFFER_TABLE]"


def queued_empty_token_count_sql(db_name: str) -> str:
    return f"""
SELECT COUNT_BIG(*), MAX(b.ID)
FROM {_buffer_table(db_name)} b WITH (NOLOCK)
{_TRAILING_TOKEN_PLAN}
WHERE b.StationOP = :station_op AND b.PROCESSING_ERROR = 0
{_TRAILING_TOKEN_FILTER}
OPTION (MAXDOP 2)
"""


def queued_empty_token_page_sql(db_name: str) -> str:
    table = _buffer_table(db_name)
    return f"""
DECLARE @restore_nocount bit = CASE WHEN (@@OPTIONS & 512) = 0 THEN 1 ELSE 0 END;
SET NOCOUNT ON;
DECLARE @upper bigint = :through_id, @last bigint, @scanned int;

IF @upper IS NULL
    SELECT @upper = MAX(b.ID) FROM {table} b WITH (NOLOCK)
    WHERE b.StationOP = :station_op AND b.PROCESSING_ERROR = 0;

DECLARE @page TABLE (ID bigint NOT NULL PRIMARY KEY);
INSERT @page (ID)
SELECT DISTINCT TOP ({QUEUED_EMPTY_TOKEN_PAGE_SIZE}) b.ID
FROM {table} b WITH (NOLOCK)
WHERE b.StationOP = :station_op AND b.PROCESSING_ERROR = 0
    AND b.ID > :after_id AND b.ID <= @upper
ORDER BY b.ID
OPTION (MAXDOP 2, RECOMPILE);

SELECT @last = MAX(ID), @scanned = COUNT(*) FROM @page;
IF @restore_nocount = 1 SET NOCOUNT OFF;

SELECT COUNT_BIG(*), MAX(b.ID), @scanned, @last, @upper
FROM @page p
JOIN {table} b WITH (NOLOCK) ON b.ID = p.ID
{_TRAILING_TOKEN_PLAN}
WHERE b.StationOP = :station_op AND b.PROCESSING_ERROR = 0
{_TRAILING_TOKEN_FILTER}
OPTION (MAXDOP 2, RECOMPILE);
"""


def queued_empty_token_update_sql(db_name: str, station_op: int, latest_id: int) -> str:
    return f"""UPDATE b WITH (ROWLOCK)
SET DATA = cleaned.data
FROM {_buffer_table(db_name)} b
{_TRAILING_TOKEN_PLAN}
WHERE b.StationOP = {station_op} AND b.PROCESSING_ERROR = 0 AND b.ID <= {latest_id}
{_TRAILING_TOKEN_FILTER}
OPTION (MAXDOP 2);"""

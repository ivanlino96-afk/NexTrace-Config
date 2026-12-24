import gzip
import json
import re
from datetime import datetime, timedelta

from sqlalchemy import text
from sqlalchemy.engine import Connection

from ...domain.plc_header_repair import (
    BufferHeaderCheck, MissingPlcHeader, PlcBufferLayout, PlcBufferLayouts, PlcHeaderPreview, PlcHeaderRepairPreview, PlcHeaderSampleScope, PlcValueGroup, StationHeaderSample, ZeroDataCleanupPreview,
    ZeroDataCleanupSelection, assess_plc_header, find_missing_plc_header, is_two_unnamed_zeros,
)

_HISTORY_DAYS = 7
_HISTORY_LIMIT = 1500
_RECENT_LAYOUT_ID_SPAN = 20_000_000
_RECENT_LAYOUT_LIMIT = 600
_HISTORY_WINDOWS = 10
_WINDOW_IDS = 300_000
_BUFFER_BATCH = 2000
_ID_MARGIN = 10_000
_SERIAL_MARGIN = 100_000
_SOURCE_PAIR = re.compile(r'\bNAME(\d{3})\s+IS\s+NULL\s+AND\s+DATA\1\s+IS\s+NULL\b', re.IGNORECASE)

_PAIRS = """N'["' + REPLACE(STRING_ESCAPE(CONVERT(nvarchar(max), b.DATA), 'json'), N',', N'","') + N'"]'"""

_TOKEN_WHITESPACE = ', '.join(
    f'NCHAR({code})' for code in (
        *range(9, 14), *range(28, 33), 133, 160, 5760, *range(8192, 8203), 8232, 8233, 8239, 8287, 12288,
    )
)

# Check the original digits so a nonzero reading cannot round or underflow to zero.
_ZERO_DATA_FILTER = f"""
  AND b.DATA LIKE '%,%,%,%' AND b.DATA NOT LIKE '%,%,%,%,%'
  AND EXISTS (
    SELECT 1
    FROM OPENJSON({_PAIRS}) token
    CROSS APPLY (VALUES (
        TRIM(CONCAT({_TOKEN_WHITESPACE}) FROM token.[value]) COLLATE Latin1_General_100_BIN2
    )) clean(token_text)
    CROSS APPLY (VALUES (PATINDEX(N'%[eE]%', clean.token_text))) exp(position)
    CROSS APPLY (VALUES (
        LEFT(clean.token_text, COALESCE(NULLIF(exp.position, 0) - 1, LEN(clean.token_text))),
        SUBSTRING(clean.token_text, exp.position + 1, 2147483647)
    )) parts(mantissa, exponent)
    CROSS APPLY (VALUES (
        CASE WHEN LEFT(parts.mantissa, 1) IN (N'+', N'-') THEN STUFF(parts.mantissa, 1, 1, N'') ELSE parts.mantissa END,
        CASE WHEN LEFT(parts.exponent, 1) IN (N'+', N'-') THEN STUFF(parts.exponent, 1, 1, N'') ELSE parts.exponent END
    )) unsigned(mantissa, exponent)
    HAVING COUNT(*) = 4 AND SUM(CASE
        WHEN DATALENGTH(clean.token_text) = 0 THEN 1
        WHEN token.[key] IN ('1', '3')
         AND CHARINDEX(N'0', unsigned.mantissa) > 0
         AND unsigned.mantissa NOT LIKE N'%[^0.]%'
         AND DATALENGTH(unsigned.mantissa) - DATALENGTH(REPLACE(unsigned.mantissa, N'.', N'')) <= 2
         AND (exp.position = 0 OR (DATALENGTH(unsigned.exponent) > 0 AND unsigned.exponent NOT LIKE N'%[^0-9]%'))
         THEN 1 ELSE 0 END) = 4
)"""


def _identifier(value: str) -> str:
    return '[' + value.replace(']', ']]') + ']'


def _literal(value: str) -> str:
    return "N'" + value.replace("'", "''") + "'"


def scan_plc_buffer_layouts(
    conn: Connection, db_name: str, station_op: int, station_id: str, marker: str,
) -> PlcBufferLayouts:
    database = _identifier(db_name)
    params = {"op": station_op, "station": station_id, "message": f"UNKNOWN COLUMN(s) {marker.strip()}."}
    rows = conn.execute(text(f"""
SELECT shape.headers, ISNULL(CONVERT(nvarchar(256), b.Model), N'') AS model,
       ISNULL(CONVERT(nvarchar(256), b.DataFunction), N'') AS data_function,
       COUNT_BIG(*) AS records, CONVERT(varchar(20), MAX(b.ID)) AS latest_id,
       COUNT_BIG(CASE WHEN b.PROCESSING_ERROR = 0 THEN 1 END) AS pending,
       COUNT_BIG(CASE WHEN b.PROCESSING_ERROR = 12
                       AND TRIM(CONVERT(nvarchar(max), b.ERROR_MESSAGE)) COLLATE Latin1_General_100_CI_AS = :message
                      THEN 1 END) AS requeue
FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
CROSS APPLY (
    SELECT COUNT(*) AS tokens,
           STRING_AGG(CASE WHEN CONVERT(int, token.[key]) % 2 = 0
                          THEN token.[value] COLLATE Latin1_General_100_BIN2 END, N',')
               WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) AS headers
    FROM OPENJSON({_PAIRS}) token
) shape
WHERE b.StationOP = :op AND b.StationID = CONVERT(varchar(100), :station)
  AND shape.tokens > 0 AND shape.tokens % 2 = 0 AND b.DATA IS NOT NULL
GROUP BY shape.headers, DATALENGTH(shape.headers),
         ISNULL(CONVERT(nvarchar(256), b.Model), N''), ISNULL(CONVERT(nvarchar(256), b.DataFunction), N'')
OPTION (MAXDOP 2, RECOMPILE)
"""), params).mappings().all()
    mapped = conn.execute(text(f"""
SELECT DISTINCT m.NAME_IN_HEADER
FROM {database}.[dbo].[TA_LINE_OPERATION] o WITH (NOLOCK)
JOIN {database}.[dbo].[TA_LINE_OPERATION_MAP] m WITH (NOLOCK) ON m.id_GROUP = o.id_GROUP
WHERE o.StationOP = :op AND o.StationID = CONVERT(varchar(100), :station) AND m.NAME_IN_HEADER IS NOT NULL
"""), params).scalars().all()
    return PlcBufferLayouts([PlcBufferLayout(**row) for row in rows], list(mapped))


def preview_zero_data_cleanup(
    conn: Connection, db_name: str, station_op: int, selection: ZeroDataCleanupSelection | None,
) -> ZeroDataCleanupPreview:
    table = f"{_identifier(db_name)}.[dbo].[TA_BUFFER_TABLE]"
    station_id = selection.station_id if selection else None
    scope = ""
    params: dict[str, str | int] = {"op": station_op}
    if selection:
        scope = "AND b.PROCESSING_ERROR = 12 AND b.StationID = :station AND b.ID >= :oldest AND b.ID <= :latest"
        params.update(station=selection.station_id, oldest=selection.oldest_id, latest=selection.latest_id)
    records, latest_id = conn.execute(text(f"""
SELECT COUNT_BIG(*), MAX(b.ID)
FROM {table} b WITH (NOLOCK)
WHERE b.StationOP = :op {scope}
{_ZERO_DATA_FILTER}
OPTION (MAXDOP 2)
"""), params).one()
    if not records:
        return ZeroDataCleanupPreview(station_id, 0, None)

    if selection:
        scope = f"AND b.PROCESSING_ERROR = 12 AND b.StationID = {_literal(selection.station_id)} AND b.ID >= {selection.oldest_id}"
    sql = f"""UPDATE b WITH (ROWLOCK)
SET DATA = '',
    PROCESSING_ERROR = CASE WHEN b.PROCESSING_ERROR = 12 THEN 0 ELSE b.PROCESSING_ERROR END,
    ERROR_MESSAGE = CASE WHEN b.PROCESSING_ERROR = 12 THEN NULL ELSE b.ERROR_MESSAGE END
FROM {table} b
WHERE b.StationOP = {station_op} AND b.ID <= {latest_id} {scope}
{_ZERO_DATA_FILTER}
OPTION (MAXDOP 2);"""
    return ZeroDataCleanupPreview(station_id, records, sql)


def _value(value) -> str:
    return '' if value is None else str(value)


def _history_rows(conn: Connection, table: str, columns: list[str], where: str, params: dict):
    # Archive indexes are on ID, not time. Keep both bounded searches on the server
    # and transfer one compressed result instead of hundreds of wide ODBC columns.
    projection = ', '.join(f'{column} AS [c{i}]' for i, column in enumerate(columns))
    # PLC events can arrive out of order. A two-second serial lookup needs
    # more slack than the multi-day history, but still checks the exact time.
    margin = _SERIAL_MARGIN if 'serial' in params else _ID_MARGIN
    packed = conn.execute(text(f"""
        DECLARE @start datetime2 = :start, @end datetime2 = :end;
        DECLARE @maxId bigint = (SELECT MAX(ID) FROM {table} WITH (NOLOCK));
        DECLARE @low bigint, @high bigint, @mid bigint, @found bigint, @stamp datetime2,
                @first bigint, @last bigint, @boundary datetime2 = @start, @pass int = 0;
        WHILE @pass < 2
        BEGIN
            SELECT @low = 1, @high = @maxId;
            WHILE @low < @high
            BEGIN
                SELECT @mid = @low + (@high - @low) / 2, @found = NULL;
                SELECT TOP (1) @found = ID, @stamp = [Timestamp]
                FROM {table} WITH (NOLOCK) WHERE ID >= @mid ORDER BY ID;
                IF @found IS NULL OR @stamp IS NULL OR @stamp >= @boundary
                    SET @high = @mid;
                ELSE
                    SET @low = @found + 1;
            END;
            IF @pass = 0 SET @first = @low - {margin};
            ELSE SET @last = @low + {margin};
            SELECT @boundary = @end, @pass = @pass + 1;
        END;
        -- Sparse PLC events can span tens of millions of IDs. Sample both
        -- ends and the interior instead of scanning until TOP is satisfied.
        DECLARE @span bigint = @last - @first + 1;
        DECLARE @windows int = CASE WHEN @span > {_HISTORY_WINDOWS * _WINDOW_IDS}
                                    THEN {_HISTORY_WINDOWS} ELSE 1 END;
        SELECT COMPRESS((
            SELECT hits.*
            FROM (VALUES {', '.join(f'({i})' for i in range(_HISTORY_WINDOWS))}) AS w(n)
            CROSS APPLY (SELECT @first + w.n * (@span - {_WINDOW_IDS}) /
                                NULLIF(@windows - 1, 0) AS lo) AS bounds
            CROSS APPLY (
                SELECT TOP ({_HISTORY_LIMIT} / @windows) [Timestamp] AS [t], {projection}
                FROM {table} WITH (NOLOCK)
                WHERE ID BETWEEN ISNULL(bounds.lo, @first) AND ISNULL(bounds.lo + {_WINDOW_IDS - 1}, @last)
                  AND [Timestamp] >= @start AND [Timestamp] <= @end
                  AND StationID = :station AND ISNULL(Model, '') = :model
                  AND ISNULL(DataFunction, '') = :data_function
                  {where}
                ORDER BY ID DESC
            ) AS hits
            WHERE w.n < @windows
            FOR JSON PATH
        )) OPTION (MAXDOP 2, RECOMPILE)
    """), params).scalar()
    rows = json.loads(gzip.decompress(packed).decode('utf-16-le')) if packed else []
    keys = [f'c{i}' for i in range(len(columns))]
    return [(datetime.fromisoformat(row['t']), *(row.get(key) for key in keys)) for row in rows]


def _source_evidence(conn: Connection, sample, damaged: MissingPlcHeader, scope: dict, history: dict):
    sources = conn.execute(text("""
        SELECT DISTINCT s.[Database], s.[Schema], s.[Table], CONVERT(nvarchar(max), s.NameDataColumnsString) AS Pairs
        FROM [NexTrace].[dbo].[RecordPullStations] p WITH (NOLOCK)
        JOIN [NexTrace].[dbo].[RecordPullGroups] g WITH (NOLOCK) ON g.ID = p.RecordPullGroupsID
        JOIN [NexTrace].[dbo].[RecordPullSources] s WITH (NOLOCK) ON s.ID = g.SourceID
        WHERE p.StationID = :station AND s.[External] = 0 AND s.IsStatus = 1
    """), scope).all()
    checked = 0
    matches = []
    names_without_reading = set()
    for source in sources:
        pairs = _SOURCE_PAIR.findall(source.Pairs or '')
        if not pairs or len(set(pairs)) != len(pairs):
            continue
        possible_targets = [
            index for index, pair in enumerate(pairs)
            if damaged.element is None or int(pair) == damaged.element
        ]
        if not possible_targets:
            continue

        source_name = '.'.join((source.Database, source.Schema, source.Table))
        table = '.'.join(map(_identifier, (source.Database, source.Schema, source.Table)))
        headers_sql = [
            f"CASE WHEN [Name{pair}] IS NULL AND [Data{pair}] IS NULL THEN NULL "
            f"ELSE COALESCE(CONVERT(nvarchar(max), [Name{pair}]), N'') END"
            for pair in pairs
        ]
        values_sql = [f'CONVERT(nvarchar(max), [Data{pairs[target]}])' for target in possible_targets]
        anchors = _history_rows(
            conn, table, headers_sql + values_sql, 'AND Serial = :serial',
            {
                **scope, 'start': sample.Timestamp - timedelta(seconds=1),
                'end': sample.Timestamp + timedelta(seconds=1), 'serial': sample.Serial,
            },
        )
        raw_structures = set()
        anchor_names = set()
        for row in anchors:
            if row[0] != sample.Timestamp:
                continue
            source_headers = row[1:1 + len(pairs)]
            values = row[1 + len(pairs):]
            for target, value in zip(possible_targets, values, strict=True):
                anchored = damaged.from_source(source_headers, target, _value(value))
                if anchored:
                    raw_structures.add((target, anchored))
                    name = anchored.reference_name(tuple(header for header in source_headers if header is not None))
                    if name:
                        anchor_names.add(name)
        if len(raw_structures) != 1:
            continue

        target, original = next(iter(raw_structures))
        element = pairs[target]
        checked += len(anchor_names)
        matches.extend((name, sample.Timestamp, source_name) for name in anchor_names)
        rows = _history_rows(
            conn, table, [f'CONVERT(nvarchar(max), [Data{element}])', *headers_sql],
            f"AND NULLIF(LTRIM(RTRIM([Name{element}])), '') IS NOT NULL AND [Name{element}] <> :marker",
            {**history, 'marker': original.headers[original.index].strip()},
        )
        checked += len(rows)
        for event, value, *headers in rows:
            if sum(header is not None for header in headers[:target]) != original.index:
                continue
            structure = tuple(header for header in headers if header is not None)
            if not _value(value).strip():
                name = original.reference_name(structure)
                if name:
                    names_without_reading.add(name)
                continue
            name = original.historical_name(structure, _value(value))
            if name:
                matches.append((name, event, source_name))
    return checked, matches, sorted(names_without_reading)


def _processed_evidence(conn: Connection, database: str, damaged: MissingPlcHeader, scope: dict, history: dict):
    table = f'{database}.[dbo].[TA_BUFFER_TABLE_DONE]'
    rows = _history_rows(
        conn, table, ['DATA'], 'AND StationOP = :op AND PROCESSING_ERROR = 0 AND DATA IS NOT NULL',
        {**history, 'op': scope['op']},
    )
    return len(rows), _named_header_matches(rows, damaged, 'TA_BUFFER_TABLE_DONE')


def _recent_processed_layouts(conn: Connection, database: str, scope: dict):
    # Archive IDs follow drain order. Recent successful parses can corroborate a
    # layout even when their PLC timestamps fall outside the incident window.
    return conn.execute(text(f"""
        SELECT TOP ({_RECENT_LAYOUT_LIMIT}) b.[Timestamp], b.DATA
        FROM {database}.[dbo].[TA_BUFFER_TABLE_DONE] b WITH (NOLOCK)
        WHERE b.ID > (SELECT MAX(ID) FROM {database}.[dbo].[TA_BUFFER_TABLE_DONE] WITH (NOLOCK)) - {_RECENT_LAYOUT_ID_SPAN}
          AND b.StationOP = :op AND b.StationID = CONVERT(varchar(100), :station)
          AND ISNULL(b.Model, '') = :model AND ISNULL(b.DataFunction, '') = :data_function
          AND b.PROCESSING_ERROR = 0 AND b.DATA IS NOT NULL AND b.[Timestamp] IS NOT NULL
        ORDER BY b.ID DESC OPTION (MAXDOP 2, RECOMPILE)
    """), scope).all()


def _named_header_matches(rows, damaged: MissingPlcHeader, source: str, *, match_reading: bool = True):
    matches = []
    for event, data in rows:
        tokens = data.split(',')
        if len(tokens) == 2 * len(damaged.headers):
            headers = tuple(tokens[::2])
            name = (damaged.historical_name(headers, tokens[2 * damaged.index + 1])
                    if match_reading else damaged.reference_name(headers))
            if name:
                matches.append((name, event, source))
    return matches


def _buffer_evidence(conn: Connection, database: str, damaged: MissingPlcHeader, history: dict):
    if not damaged.value.strip():
        return 0, []

    # Adjacent PLC events can be present in a different model or awaiting a mapping.
    packed = conn.execute(text(f"""
        SELECT COMPRESS((
            SELECT b.[Timestamp] AS event, b.DATA AS data
            FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
            WHERE b.StationOP = :op AND b.StationID = CONVERT(varchar(100), :station)
              AND ISNULL(b.DataFunction, '') = :data_function
              AND b.[Timestamp] BETWEEN :start AND :end
              AND CHARINDEX(CONVERT(varchar(max), :reading), b.DATA) > 0
            FOR JSON PATH
        )) OPTION (MAXDOP 2, RECOMPILE)
    """), {**history, 'reading': damaged.value.strip()[:4000]}).scalar()
    rows = json.loads(gzip.decompress(packed).decode('utf-16-le')) if packed else []
    events = ((datetime.fromisoformat(row['event']), row['data']) for row in rows)
    return len(rows), _named_header_matches(events, damaged, 'TA_BUFFER_TABLE')


def _buffer_error_rows(conn: Connection, database: str, station_op: int, station_id: str, scope: dict | None = None):
    station_scope = "b.StationOP = :op AND b.StationID = CONVERT(varchar(100), :station) AND b.PROCESSING_ERROR = 12"
    params = {'op': station_op, 'station': station_id}
    if scope is not None:
        station_scope += " AND ISNULL(b.Model, '') = :model AND ISNULL(b.DataFunction, '') = :data_function"
        params.update(model=scope['model'], data_function=scope['data_function'])
    first, last = conn.execute(text(f"""
        SELECT MIN(b.ID), MAX(b.ID)
        FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
        WHERE {station_scope}
        OPTION (MAXDOP 2, RECOMPILE)
    """), params).one()
    if first is None:
        return

    query = text(f"""
        SELECT COMPRESS(CONVERT(nvarchar(max), (
            SELECT TOP ({_BUFFER_BATCH}) b.ID, b.[Timestamp], b.StationID, b.Model,
                   b.DataFunction, b.DATA, b.ERROR_MESSAGE
            FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
            WHERE {station_scope} AND b.ID > :after AND b.ID <= :last
            ORDER BY b.ID FOR JSON PATH, INCLUDE_NULL_VALUES
        ))) OPTION (MAXDOP 2, RECOMPILE)
    """)
    after = first - 1
    while after < last:
        packed = conn.execute(query, {**params, 'after': after, 'last': last}).scalar()
        batch = json.loads(gzip.decompress(packed).decode('utf-16-le')) if packed else []
        yield from batch
        if len(batch) < _BUFFER_BATCH:
            return
        after = batch[-1]['ID']


def _affected_records(conn: Connection, database: str, scope: dict, damaged: MissingPlcHeader):
    groups: dict[str, list[tuple[int, datetime]]] = {}
    for row in _buffer_error_rows(conn, database, scope['op'], scope['station'], scope):
        if (
            row['StationID'] == scope['station'] and _value(row['Model']) == scope['model']
            and _value(row['DataFunction']) == scope['data_function'] and row['ERROR_MESSAGE'] == scope['message']
            and row['DATA'] and row['Timestamp']
        ):
            tokens = row['DATA'].split(',')
            if len(tokens) == 2 * len(damaged.headers) and tuple(tokens[::2]) == damaged.headers:
                value = tokens[2 * damaged.index + 1]
                groups.setdefault(value, []).append((row['ID'], datetime.fromisoformat(row['Timestamp'])))
    affected = groups.pop(damaged.value, [])
    others = [PlcValueGroup(rows[0][0], value, len(rows)) for value, rows in groups.items()]
    return affected, sorted(others, key=lambda group: -group.records)


def _clear_zero_data_sql(database: str, station_op: int, station_id: str, records: dict[int, str]) -> str:
    ids_by_data: dict[str, list[int]] = {}
    for record_id, data in records.items():
        ids_by_data.setdefault(data, []).append(record_id)
    verified = _literal(json.dumps(
        [{'data': data, 'ids': ids} for data, ids in ids_by_data.items()],
        separators=(',', ':'),
    ))
    return f"""UPDATE b WITH (ROWLOCK)
SET DATA = '', PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL
FROM OPENJSON({verified}) WITH ([data] nvarchar(max), [ids] nvarchar(max) AS JSON) payload
CROSS APPLY OPENJSON(payload.[ids]) WITH (ID bigint '$') verified
JOIN {database}.[dbo].[TA_BUFFER_TABLE] b ON b.ID = verified.ID
WHERE b.StationOP = {station_op} AND b.StationID = {_literal(station_id)}
  AND b.PROCESSING_ERROR = 12
  AND DATALENGTH(CONVERT(nvarchar(max), b.DATA)) = DATALENGTH(payload.[data])
  AND CONVERT(nvarchar(max), b.DATA) COLLATE Latin1_General_100_BIN2 = payload.[data];"""


def _preview_zero_data_cleanup(conn: Connection, database: str, station_op: int, station_id: str):
    records = {
        row['ID']: row['DATA']
        for row in _buffer_error_rows(conn, database, station_op, station_id)
        if row['StationID'] == station_id and is_two_unnamed_zeros(row['DATA'] or '')
    }
    sql = _clear_zero_data_sql(database, station_op, station_id, records) if records else None
    return ZeroDataCleanupPreview(station_id, len(records), sql)


def _station_counts(conn: Connection, database: str, station: str) -> dict[int, int]:
    # The covering (StationOP, StationID) index lets us count *all* station
    # rows cheaply, then seek each operation instead of scanning every DATA LOB.
    return dict(conn.execute(text(f"""
        SELECT b.StationOP, COUNT_BIG(*)
        FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
        WHERE b.StationID = CONVERT(varchar(100), :station)
        GROUP BY b.StationOP OPTION (MAXDOP 2, RECOMPILE)
    """), {'station': station}).all())


def _station_rows(conn: Connection, database: str, station: str, op: int, value: str | None = None):
    # This predicate only discards impossible candidates. Token parity, position,
    # exact value and a genuinely blank name are checked after splitting DATA.
    if value is None:
        predicate = """(CHARINDEX(',,', b.DATA) > 0 OR CHARINDEX(', ', b.DATA) > 0
                         OR CHARINDEX(',' + CHAR(9), b.DATA) > 0 OR LEFT(LTRIM(b.DATA), 1) = ','
                         OR CHARINDEX('Blank NAME found in PLC', b.DATA) > 0)"""
        fields = 'b.ID, b.DATA'
    else:
        predicate = 'CHARINDEX(CONVERT(varchar(max), :needle), b.DATA) > 0'
        fields = 'b.ID, b.Model, b.PROCESSING_ERROR, b.ERROR_MESSAGE, b.DATA'
    packed = conn.execute(text(f"""
        SELECT COMPRESS((
            SELECT {fields}
            FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
            WHERE b.StationOP = :op AND b.StationID = CONVERT(varchar(100), :station)
              AND {predicate}
            FOR JSON PATH
        )) OPTION (MAXDOP 2, RECOMPILE)
    """), {'op': op, 'station': station, 'needle': (',' + (value or ''))[:4000]}).scalar()
    return json.loads(gzip.decompress(packed).decode('utf-16-le')) if packed else []


def station_header_samples(conn: Connection, db_name: str, station_op: int, station_id: str) -> list[StationHeaderSample]:
    groups = {}
    for row in _station_rows(conn, _identifier(db_name), station_id, station_op):
        try:
            field = find_missing_plc_header(row['DATA'])
        except ValueError:
            continue
        if not field or not field.value.strip():
            continue
        key = (field.index, field.headers[:field.index], field.value, field.element)
        groups.setdefault(key, []).append(row['ID'])
    return sorted((StationHeaderSample(min(ids), value, index + 1, len(ids))
                   for (index, _, value, _), ids in groups.items()), key=lambda item: -item.records)


def _confirmed_hint(conn: Connection, database: str, scope: dict, damaged: MissingPlcHeader, hints: list[str]):
    # A PLC name without a reading is only a hint. Require an intact pair
    # in a successful parse. DONE IDs follow drain order, not PLC time.
    table = f'{database}.[dbo].[TA_BUFFER_TABLE_DONE]'
    rows = conn.execute(text(f"""
        SELECT TOP (200) b.[Timestamp], b.DATA
        FROM {table} b WITH (NOLOCK)
        WHERE b.ID > (SELECT MAX(ID) FROM {table} WITH (NOLOCK)) - 300000
          AND b.StationID = CONVERT(varchar(100), :station) AND b.StationOP = :op
          AND b.PROCESSING_ERROR = 0 AND ISNULL(b.DataFunction, '') = :data_function
          AND CHARINDEX(CONVERT(varchar(max), :needle), b.DATA) > 0
        ORDER BY b.ID DESC OPTION (MAXDOP 2, RECOMPILE)
    """), {**scope, 'needle': (',' + damaged.value)[:4000]}).all()
    evidence = []
    for event, data in rows:
        parts = data.split(',')
        headers = tuple(parts[::2])
        pos = damaged.station_pair(headers, tuple(parts[1::2]))
        if pos is None or damaged.is_missing(headers[pos]) or not event:
            continue
        name = headers[pos].strip().upper()
        if name not in hints:
            return []
        evidence.append((name, event, 'TA_BUFFER_TABLE_DONE + PLC'))
    return evidence


def _verify_buffer(conn: Connection, database: str, scope: dict, damaged: MissingPlcHeader, name: str):
    totals = _station_counts(conn, database, scope['station'])
    groups = {}
    seen, models, conflicts, positions = set(), set(), set(), set()
    pending = requeue = named = skipped = 0
    for op in totals:
        if op is None:
            continue
        rows = _station_rows(conn, database, scope['station'], op, damaged.value)
        for row in rows:
            if row['ID'] in seen:
                continue
            seen.add(row['ID'])
            tokens = row['DATA'].split(',')
            headers, values = tuple(tokens[::2]), tuple(tokens[1::2])
            if damaged.value not in values:
                continue
            pos = damaged.station_pair(headers, values)
            if pos is None:
                skipped += 1
                continue
            if not damaged.is_missing(headers[pos]):
                existing = headers[pos].strip().upper()
                if existing != name.strip().upper():
                    conflicts.add(existing)
                else:
                    named += 1
                continue
            if name.strip().upper() in {h.strip().upper() for h in headers}:
                skipped += 1
                continue
            groups.setdefault((op, pos, headers), []).append(row['ID'])
            positions.add(pos + 1)
            models.add(_value(row.get('Model')))
            if row.get('PROCESSING_ERROR') == 0:
                pending += 1
            elif row.get('PROCESSING_ERROR') == 12 and row.get('ERROR_MESSAGE') == scope['message']:
                requeue += 1
    count = sum(len(ids) for ids in groups.values())
    check = BufferHeaderCheck(count, len(models), pending, requeue, count - pending - requeue,
                              sorted(conflicts), sum(totals.values()), len(groups), sorted(positions), named, skipped)
    return check, groups


def _update_sql(database: str, scope: dict, ids: list[int], damaged: MissingPlcHeader, name: str,
                *, groups: dict | None = None) -> str:
    old_headers = _literal(','.join(damaged.headers))
    reading = _literal(damaged.value)
    id_json = _literal(json.dumps(ids, separators=(',', ':')))
    message_guard = (
        'b.ERROR_MESSAGE IS NULL' if scope['message'] is None
        else f"CONVERT(nvarchar(max), b.ERROR_MESSAGE) COLLATE Latin1_General_100_BIN2 = {_literal(scope['message'])}"
    )
    status_update = 'PROCESSING_ERROR = 0, ERROR_MESSAGE = NULL'
    scope_guard = f"AND b.PROCESSING_ERROR = 12 AND ISNULL(b.Model, '') = {_literal(scope['model'])} AND {message_guard}"
    source = f"""FROM {database}.[dbo].[TA_BUFFER_TABLE] b
JOIN OPENJSON({id_json}) WITH (ID bigint '$') verified ON verified.ID = b.ID"""
    idx, value_idx, tokens = str(damaged.index * 2), str(damaged.index * 2 + 1), str(len(damaged.headers) * 2)
    function_guard = f"AND ISNULL(b.DataFunction, '') = {_literal(scope['data_function'])} "
    operation = str(scope['op'])
    if groups:
        payload = _literal(json.dumps([
            dict(op=op, idx=2 * pos, tokens=2 * len(headers), headers=','.join(headers), ids=sorted(row_ids))
            for (op, pos, headers), row_ids in groups.items()
        ], separators=(',', ':'), ensure_ascii=False))
        source = f"""FROM OPENJSON({payload}) WITH (
    op int, idx int, tokens int, headers nvarchar(max), ids nvarchar(max) AS JSON
) layout
CROSS APPLY OPENJSON(layout.ids) WITH (ID bigint '$') verified
JOIN {database}.[dbo].[TA_BUFFER_TABLE] b ON b.ID = verified.ID"""
        idx, value_idx, tokens = 'layout.idx', 'layout.idx + 1', 'layout.tokens'
        old_headers = 'layout.headers'
        operation = 'layout.op'
        function_guard = ''
        reset = f"b.PROCESSING_ERROR = 12 AND {message_guard}"
        status_update = (f"PROCESSING_ERROR = CASE WHEN {reset} THEN 0 ELSE b.PROCESSING_ERROR END,\n"
                         f"    ERROR_MESSAGE = CASE WHEN {reset} THEN NULL ELSE b.ERROR_MESSAGE END")
        scope_guard = ''
    return f"""UPDATE b WITH (ROWLOCK)
SET DATA = payload.FixedData, {status_update}
{source}
CROSS APPLY (
    SELECT COUNT(*) AS Tokens,
           MAX(pair.Reading) AS Reading,
           STRING_AGG(CASE WHEN CONVERT(int, token.[key]) % 2 = 0 THEN token.[value] END, N',')
               WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) AS OldHeaders
    FROM OPENJSON({_PAIRS}) AS token
    CROSS APPLY (VALUES (CASE WHEN CONVERT(int, token.[key]) = {value_idx} THEN token.[value] END)) pair(Reading)
) original
CROSS APPLY (
    SELECT STRING_AGG(fixed.part, N',')
               WITHIN GROUP (ORDER BY CONVERT(int, token.[key])) AS FixedData
    FROM OPENJSON({_PAIRS}) AS token
    CROSS APPLY (VALUES (CASE WHEN CONVERT(int, token.[key]) = {idx}
                      THEN {_literal(name)} ELSE token.[value] END)) fixed(part)
) payload
WHERE b.ID BETWEEN {min(ids)} AND {max(ids)}
  AND b.StationOP = {operation} AND b.StationID = {_literal(scope['station'])}
  {function_guard}{scope_guard}
  AND original.Tokens = {tokens}
  AND DATALENGTH(original.Reading) = DATALENGTH({reading})
  AND original.Reading COLLATE Latin1_General_100_BIN2 = {reading}
  AND DATALENGTH(original.OldHeaders) = DATALENGTH({old_headers})
  AND original.OldHeaders COLLATE Latin1_General_100_BIN2 = {old_headers}
  AND EXISTS (
      SELECT 1
      FROM {database}.[dbo].[TA_LINE_OPERATION] o WITH (NOLOCK)
      JOIN {database}.[dbo].[TA_LINE_OPERATION_MAP] m WITH (NOLOCK) ON m.id_GROUP = o.id_GROUP
      WHERE o.StationOP = b.StationOP AND o.StationID = b.StationID
        AND m.NAME_IN_HEADER = {_literal(name)}
  );"""


def preview_plc_header_repair(conn: Connection, db_name: str, station_op: int, sample_id: int,
                              verify_buffer: bool = False) -> PlcHeaderPreview:
    database = _identifier(db_name)
    sample = conn.execute(text(f"""
        SELECT b.[Timestamp], b.StationID, b.Serial, b.Model, b.DataFunction, b.DATA, b.ERROR_MESSAGE,
               b.PROCESSING_ERROR, o.id_GROUP
        FROM {database}.[dbo].[TA_BUFFER_TABLE] b WITH (NOLOCK)
        JOIN {database}.[dbo].[TA_LINE_OPERATION] o WITH (NOLOCK)
          ON o.StationOP = b.StationOP AND o.StationID = b.StationID
        WHERE b.ID = :id AND b.StationOP = :op
    """), {'id': sample_id, 'op': station_op}).one_or_none()
    if sample and sample.PROCESSING_ERROR == 12 and is_two_unnamed_zeros(sample.DATA or ''):
        return _preview_zero_data_cleanup(conn, database, station_op, sample.StationID)

    damaged = find_missing_plc_header(sample.DATA or '') if sample else None
    if not damaged or sample.Timestamp is None:
        raise ValueError('The sample has no unnamed header to analyze. Refresh the variants.')

    scope = {
        'op': station_op, 'station': sample.StationID, 'model': _value(sample.Model),
        'data_function': _value(sample.DataFunction), 'message': sample.ERROR_MESSAGE,
    }
    if sample.PROCESSING_ERROR == 12:
        affected, others = _affected_records(conn, database, scope, damaged)
    else:
        affected, others = [(sample_id, sample.Timestamp)], []
    if not any(record_id == sample_id for record_id, _ in affected):
        raise ValueError('No active records match the sample. Refresh the variants.')

    first_affected = min(event for _, event in affected)
    last_affected = max(event for _, event in affected)
    mapping = conn.execute(text(f"""
        SELECT NAME_IN_HEADER FROM {database}.[dbo].[TA_LINE_OPERATION_MAP] WITH (NOLOCK)
        WHERE id_GROUP = :group_id AND NAME_IN_HEADER IS NOT NULL
    """), {'group_id': sample.id_GROUP}).scalars().all()
    history = {
        **scope, 'start': first_affected - timedelta(days=_HISTORY_DAYS),
        'end': last_affected + timedelta(days=1),
    }
    checked, matches, hints = _source_evidence(conn, sample, damaged, scope, history)
    if not matches:
        processed_count, matches = _processed_evidence(conn, database, damaged, scope, history)
        checked += processed_count
    if not matches and hints:
        matches = _confirmed_hint(conn, database, scope, damaged, hints)
        checked += len(matches)
        for _, event, _ in matches:
            history['start'] = min(history['start'], event)
            history['end'] = max(history['end'], event)

    layout_match = False
    layouts = []
    if not matches and not verify_buffer and damaged.element is not None:
        layouts = _recent_processed_layouts(conn, database, scope)
        checked += len(layouts)
        matches = _named_header_matches(layouts, damaged, 'TA_BUFFER_TABLE_DONE (same DATA layout)', match_reading=False)
        layout_match = bool(matches)
        if layouts:
            layout_start = min(event for event, _ in layouts)
            layout_end = max(event for event, _ in layouts)

    buffer_match = False
    if not matches and not verify_buffer:
        history['end'] = last_affected + timedelta(days=_HISTORY_DAYS)
        buffer_count, matches = _buffer_evidence(conn, database, damaged, history)
        checked += buffer_count
        buffer_match = bool(matches)

    if layouts:
        history['start'] = min(history['start'], min(event for event, _ in layouts))
        history['end'] = max(history['end'], max(event for event, _ in layouts))

    candidates, recommendation = assess_plc_header(damaged, mapping, matches, first_affected)
    if buffer_match and recommendation == 'repair':
        recommendation = 'buffer_match'
    if layout_match and len(candidates) == 1:
        recommendation = 'layout_match'

    sql = None
    check = None
    if recommendation == 'repair' and verify_buffer:
        check, groups = _verify_buffer(conn, database, scope, damaged, candidates[0].name)
        ids = [record_id for records in groups.values() for record_id in records]
        if sample_id not in ids:
            raise ValueError('The sample changed during verification. Refresh the variants.')
        if not check.conflicts:
            sql = _update_sql(database, scope, ids, damaged, candidates[0].name, groups=groups)
    elif recommendation == 'repair' and sample.PROCESSING_ERROR == 12:
        sql = _update_sql(database, scope, [record_id for record_id, _ in affected], damaged, candidates[0].name)
    sample_scope = None
    if damaged.element is not None:
        sample_scope = PlcHeaderSampleScope(
            ','.join(damaged.headers), str(min(record_id for record_id, _ in affected)),
            str(max(record_id for record_id, _ in affected)), sample.PROCESSING_ERROR, sample.ERROR_MESSAGE,
        )
    return PlcHeaderRepairPreview(
        sample.StationID, damaged.element, damaged.index + 1, len(affected),
        first_affected, last_affected, history['start'], history['end'], checked,
        candidates, recommendation, sql, scope['model'], scope['data_function'], damaged.value, others,
        hints if not matches else [], check, sample_scope,
    )

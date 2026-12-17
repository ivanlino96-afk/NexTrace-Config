STATION_ID = 'SD802594X01'
LABELS = frozenset({'CD6 TELE2', 'CD6 RAKE', 'P702 TELE', 'P702 RAKE'})


def allows_empty_measurement_repair(database: str | None, station_op: int, error_code: int) -> bool:
    return (database or '').casefold() == 'nextrace_cd6' and station_op == 1920 and error_code == 12


def is_empty_measurement_record(station_id: str | None, raw: str, message: str) -> bool:
    header, comma, value = raw.partition(',')
    label = header.strip(' ')
    return bool(
        comma and (station_id or '').rstrip(' ') == STATION_ID and label in LABELS
        and not value.strip(' ') and message.rstrip(' ') == f'UNKNOWN COLUMN(s) {label}.'
    )


def build_empty_measurement_filter(label: str, first_id: int, last_id: int) -> str:
    if label not in LABELS:
        raise ValueError('Unsupported empty measurement label')
    data = 'CONVERT(nvarchar(max), DATA)'
    comma = f"CHARINDEX(N',', {data})"
    header = f'LTRIM(RTRIM(LEFT({data}, CASE WHEN {comma} > 0 THEN {comma} - 1 ELSE 0 END)))'
    value = f'LTRIM(RTRIM(SUBSTRING({data}, {comma} + 1, 2147483647)))'
    return (
        f"StationID COLLATE Latin1_General_100_BIN2 = N'{STATION_ID}' "
        f'AND ID BETWEEN {int(first_id)} AND {int(last_id)} '
        f"AND CONVERT(nvarchar(max), ERROR_MESSAGE) COLLATE Latin1_General_100_BIN2 = N'UNKNOWN COLUMN(s) {label}.' "
        f"AND {header} COLLATE Latin1_General_100_BIN2 = N'{label}' AND DATALENGTH({value}) = 0"
    )

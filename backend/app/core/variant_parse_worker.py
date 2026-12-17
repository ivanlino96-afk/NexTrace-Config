"""
Worker liviano para ProcessPoolExecutor (clasificación de variantes de error, casos >50k registros).
NO importar FastAPI/SQLAlchemy aquí: en Windows cada proceso hijo se crea via spawn y reimporta
este módulo — mantenerlo sin dependencias pesadas evita re-disparar el arranque de la app.
"""
import re as _re
from collections import Counter

from .empty_measurement_repair import is_empty_measurement_record

# El header nunca termina en un espacio justo antes de los dígitos finales: un
# header real de varias palabras que legítimamente termina en número
# (p. ej. "SPARE 1", "HEAT SP 2") siempre tiene ese espacio, mientras que un
# token realmente pegado (sin coma, sin ningún separador) nunca lo tiene.
# Misma regex que trace_audit_router.py — debe clasificar igual en ambos paths.
_GLUED_TOKEN_RE = _re.compile(r'^([A-Za-z_](?:[A-Za-z0-9_\- ]*[A-Za-z0-9_\-])?)(-?\d+(?:\.\d+)?)$')


def _repair_glued_tokens(raw: str) -> tuple[list[str], set[int]]:
    original = raw.split(',')
    # A missing comma always drops the total token count from even (well-formed
    # header,value pairs) to odd — if it's already even there's no comma to
    # repair, and testing would false-positive on a legitimate header ending in
    # a letter+digit with no space (e.g. "Pos_Robot_X P1", OP 1810), desyncing
    # every pair after it. Same guard as trace_audit_router.py.
    if len(original) % 2 == 0:
        return [t.strip() for t in original], set()
    parts: list[str] = []
    repaired_idx: set[int] = set()
    for raw_token in original:
        token = raw_token.strip()
        # Solo un header puede venir pegado a su valor (coma faltante) — un VALOR
        # que termina en "-digitos" (p.ej. "ESTACION DE HMP 30A-08") nunca debe
        # probarse, o se lee como si el mismo fuera header+valor pegado y se
        # parte en dos, corriendo el pareo de todo lo que sigue.
        is_header_pos = len(parts) % 2 == 0
        m = _GLUED_TOKEN_RE.match(token) if is_header_pos else None
        if m:
            repaired_idx.add(len(parts))
            parts.append(m.group(1).strip())
            parts.append(m.group(2))
        else:
            parts.append(token)
    return parts, repaired_idx


def _parse_data_string(raw: str) -> list[tuple]:
    parts, repaired_idx = _repair_glued_tokens(raw)
    rows: list[tuple] = []
    seen_headers: dict[str, int] = {}
    i = 0
    pos = 1
    while i < len(parts) - 1:
        header = parts[i]
        value = parts[i + 1] if i + 1 < len(parts) else ''
        if not header:
            issue = 'Empty header'
        elif header.isdigit():
            issue = 'Numeric header'
        elif header in seen_headers:
            issue = 'Duplicate'
        elif i in repaired_idx:
            issue = 'Coma faltante (auto-reparado)'
        else:
            issue = None
        seen_headers[header] = seen_headers.get(header, 0) + 1
        rows.append((pos, header, value, issue))
        i += 2
        pos += 1
    if len(parts) % 2 == 1 and rows:
        header = parts[-1]
        issue = ('Duplicate' if header in seen_headers else 'Missing value') if header else 'Empty header'
        rows.append((pos, header, '', issue))
    return rows


def _detect_variant_from_rows(data_rows: list[tuple]) -> str:
    real_indices = [i for i, r in enumerate(data_rows) if r[1].strip()]
    last_real = real_indices[-1] if real_indices else -1

    has_empty_with_value = any(r[3] == 'Empty header' and r[2].strip() for r in data_rows)
    has_embedded_empty = any(r[3] == 'Empty header' and i <= last_real for i, r in enumerate(data_rows))
    if has_empty_with_value or has_embedded_empty:
        return 'empty_headers'

    if last_real >= 0:
        trailing = data_rows[last_real + 1:]
        if trailing and all(not r[1].strip() and not r[2].strip() for r in trailing):
            return 'trailing_empty_tokens'

    if all(r[3] in ('Empty header', 'Numeric header') for r in data_rows):
        return 'no_headers'

    if any(r[3] == 'Duplicate' for r in data_rows):
        return 'duplicate_columns'

    return 'no_mapping'


def _accumulate_row(row, groups: dict, split_empty_measurements: bool = False) -> None:
    record_id, raw_data, message, timestamp, *station = row
    station_id = station[0] if station else None
    data_rows = _parse_data_string(raw_data or '')
    variant = (
        'empty_measurement' if split_empty_measurements and is_empty_measurement_record(station_id, raw_data or '', message or '')
        else _detect_variant_from_rows(data_rows)
    )
    empty_pairs = tuple(r[0] for r in data_rows if r[3] == 'Empty header')
    duplicate_headers = tuple(dict.fromkeys(r[1] for r in data_rows if r[3] == 'Duplicate'))
    signature = tuple(r[1] for r in data_rows)
    key = (variant, (station_id, *signature))
    group = groups.setdefault(key, {
        'variant': variant,
        'ids': [],
        'timestamps': [],
        'message_counts': Counter(),
        'dup_headers': list(duplicate_headers),
        'headers': list(signature),
        'empty_pairs': empty_pairs,
        'station_id': station_id,
    })
    group['ids'].append(record_id)
    group['timestamps'].append(timestamp)
    group['message_counts'][message] += 1


def fetch_and_group_range(conn_str: str, station_op: int, error_code: int,
                           id_lo: int, id_hi: int, chunk_size: int,
                           progress_queue, split_empty_measurements: bool = False, worker_gate=None) -> dict:
    """
    Corre en un proceso separado. Pagina solo dentro de [id_lo, id_hi] (partición asignada
    por el proceso padre) y reporta avance via progress_queue (multiprocessing Manager Queue).
    """
    import pyodbc
    conn = pyodbc.connect(conn_str, autocommit=True, timeout=30)
    try:
        conn.timeout = 120
        cur = conn.cursor()
        groups: dict = {}
        last_id = id_lo - 1
        while True:
            if worker_gate is not None:
                worker_gate.wait()
            cur.execute(f"""
                SELECT TOP {chunk_size} b.ID,
                       ISNULL(CAST(b.DATA AS NVARCHAR(MAX)), '') AS DATA,
                       ISNULL(b.ERROR_MESSAGE, '')               AS ERROR_MESSAGE,
                       CAST(b.Timestamp AS varchar(23))           AS Timestamp,
                       b.StationID
                FROM dbo.TA_BUFFER_TABLE b WITH (NOLOCK)
                WHERE b.StationOP = ? AND b.PROCESSING_ERROR = ?
                  AND b.ID > ? AND b.ID <= ?
                ORDER BY b.ID ASC
                OPTION (MAXDOP 2)
            """, station_op, error_code, last_id, id_hi)
            batch = cur.fetchall()
            if not batch:
                break
            for row in batch:
                _accumulate_row(row, groups, split_empty_measurements)
            last_id = batch[-1][0]
            if progress_queue is not None:
                progress_queue.put(len(batch))
            if len(batch) < chunk_size or last_id >= id_hi:
                break
        return groups
    finally:
        conn.close()

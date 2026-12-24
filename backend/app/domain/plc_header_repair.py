from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import datetime
import re
from typing import Literal


_PLC_MARKER = re.compile(r'Blank\s+NAME\s+found\s+in\s+PLC\s+element\s*\(\s*(\d{1,3})\s*\)', re.IGNORECASE)
_EXACT_ZERO = re.compile(r'[+-]?(?:0+(?:\.0*)?|\.0+)(?:[eE][+-]?[0-9]+)?')
PlcHeaderRecommendation = Literal['repair', 'no_match', 'ambiguous', 'mapping_review', 'buffer_match', 'layout_match']


@dataclass(frozen=True)
class MissingPlcHeader:
    headers: tuple[str, ...]
    index: int
    element: int | None
    value: str

    def matches_value(self, value: str) -> bool:
        return bool(self.value.strip()) and self.value.strip() == value.strip()

    def from_source(self, source_headers: tuple[str | None, ...], target: int, source_value: str) -> 'MissingPlcHeader | None':
        source_header = source_headers[target]
        if source_header is None or not self.matches_value(source_value):
            return None

        # The buffer may already have had unrelated pairs removed.
        source_index = sum(header is not None for header in source_headers[:target])
        headers = tuple(header for header in source_headers if header is not None)
        if self.element is not None:
            marker = _PLC_MARKER.fullmatch(source_header.strip())
            if not marker or int(marker[1]) != self.element:
                return None
            if sum(bool(_PLC_MARKER.fullmatch(header.strip())) for header in headers) != 1:
                return None
        elif source_header.strip():
            if source_index != self.index or self.reference_name(headers) is None:
                return None
            # A name present in the original row can be lost while building DATA.
            headers = (*headers[:source_index], '', *headers[source_index + 1:])
        return replace(self, headers=headers, index=source_index)

    def reference_name(self, headers: tuple[str, ...]) -> str | None:
        if len(headers) != len(self.headers):
            return None

        reference = tuple(header.strip().upper() for header in headers)
        damaged = tuple(header.strip().upper() for header in self.headers)
        candidate = reference[self.index]
        if (
            not candidate
            or ',' in candidate
            or _PLC_MARKER.fullmatch(candidate)
            or reference.count(candidate) != 1
            or reference[:self.index] != damaged[:self.index]
            or reference[self.index + 1:] != damaged[self.index + 1:]
        ):
            return None
        return candidate

    def historical_name(self, headers: tuple[str, ...], value: str) -> str | None:
        return self.reference_name(headers) if self.matches_value(value) else None

    def station_pair(self, headers: tuple[str, ...], values: tuple[str, ...]) -> int | None:
        """Locate the field without assuming the rest of the record has a fixed width."""
        if len(headers) != len(values) or not self.value.strip():
            return None
        expected = tuple(h.strip().upper() for h in self.headers)
        actual = tuple(h.strip().upper() for h in headers)
        left, right = expected[:self.index], expected[self.index + 1:]
        hits = []
        for pos, value in enumerate(values):
            if value != self.value:
                continue
            marker = _PLC_MARKER.fullmatch(actual[pos])
            if marker:
                if int(marker[1]) == self.element:
                    hits.append(pos)
                continue
            # Later PLC revisions can append or remove pairs. When the index
            # shifts, require both unique adjacent names to identify the field.
            prefix = bool(left) and actual[:pos] == left
            suffix = bool(right) and actual[pos + 1:] == right
            adjacent = (left and right and left[-1] and right[0] and 0 < pos < len(actual) - 1
                        and actual[pos - 1] == left[-1] and actual[pos + 1] == right[0]
                        and all(actual.count(h) == expected.count(h) == 1 for h in (left[-1], right[0])))
            if prefix or (pos == self.index and (suffix or len(expected) == len(actual) == 1)) or adjacent:
                hits.append(pos)
        return hits[0] if len(hits) == 1 else None

    def is_missing(self, header: str) -> bool:
        marker = _PLC_MARKER.fullmatch(header.strip())
        return not header.strip() or bool(marker and int(marker[1]) == self.element)


@dataclass(frozen=True)
class PlcHeaderEvidence:
    name: str
    records: int
    last_seen: datetime
    last_before_failure: datetime | None
    source: str
    mapped: bool


@dataclass(frozen=True)
class PlcValueGroup:
    sample_id: int
    value: str
    records: int


@dataclass(frozen=True)
class StationHeaderSample:
    sample_id: int
    value: str
    pair_position: int
    records: int


@dataclass(frozen=True)
class BufferHeaderCheck:
    records: int
    models: int
    pending: int
    requeue: int
    other: int
    conflicts: list[str]
    scanned: int
    structures: int
    positions: list[int]
    already_named: int
    skipped: int


@dataclass(frozen=True)
class PlcBufferLayout:
    headers: str
    model: str
    data_function: str
    records: int
    pending: int
    requeue: int
    latest_id: str


@dataclass(frozen=True)
class PlcBufferLayouts:
    layouts: list[PlcBufferLayout]
    mapped_headers: list[str]


@dataclass(frozen=True)
class PlcHeaderSampleScope:
    headers: str
    oldest_id: str
    latest_id: str
    processing_error: int | None
    error_message: str | None


@dataclass(frozen=True)
class PlcHeaderRepairPreview:
    station_id: str
    plc_element: int | None
    pair_position: int
    records: int
    first_affected: datetime
    last_affected: datetime
    history_from: datetime
    history_to: datetime
    history_records: int
    candidates: list[PlcHeaderEvidence]
    recommendation: PlcHeaderRecommendation
    sql: str | None
    model: str
    data_function: str
    value: str
    other_values: list[PlcValueGroup]
    names_without_reading: list[str]
    buffer_check: BufferHeaderCheck | None = None
    sample_scope: PlcHeaderSampleScope | None = None


@dataclass(frozen=True)
class ZeroDataCleanupSelection:
    station_id: str
    oldest_id: int
    latest_id: int


@dataclass(frozen=True)
class ZeroDataCleanupPreview:
    station_id: str | None
    records: int
    sql: str | None
    recommendation: Literal['clear_zero_data'] = 'clear_zero_data'


PlcHeaderPreview = PlcHeaderRepairPreview | ZeroDataCleanupPreview


def two_unnamed_values(data: str) -> tuple[str, str] | None:
    tokens = data.split(',')
    if len(tokens) != 4:
        return None
    first_header, first_value, second_header, second_value = (token.strip() for token in tokens)
    if first_header or second_header:
        return None
    return first_value, second_value


def is_two_unnamed_zeros(data: str) -> bool:
    values = two_unnamed_values(data)
    return values is not None and all(not value or _EXACT_ZERO.fullmatch(value) for value in values)


def find_missing_plc_header(data: str) -> MissingPlcHeader | None:
    tokens = data.split(',')
    if len(tokens) % 2:
        return None

    headers = tuple(tokens[::2])
    unnamed_values = two_unnamed_values(data)
    last_named = max((index for index, header in enumerate(headers) if header.strip()), default=-1)
    missing = []
    for index, header in enumerate(headers):
        value = tokens[index * 2 + 1]
        if unnamed_values is not None and (not unnamed_values[index] or _EXACT_ZERO.fullmatch(unnamed_values[index])):
            continue
        marker = _PLC_MARKER.fullmatch(header.strip())
        if marker or (not header.strip() and (value.strip() or index < last_named)):
            missing.append(MissingPlcHeader(headers, index, int(marker[1]) if marker else None, value))

    if len(missing) > 1:
        raise ValueError('This sample has multiple unnamed headers. Verify each field before applying a repair.')
    return missing[0] if missing else None


def assess_plc_header(
    damaged: MissingPlcHeader,
    mapping: list[str],
    matches: list[tuple[str, datetime, str]],
    first_affected: datetime,
) -> tuple[list[PlcHeaderEvidence], PlcHeaderRecommendation]:
    mapped_names = {name.strip().upper(): name for name in mapping}
    by_name = defaultdict(set)
    for name, event, source in matches:
        by_name[name].add((event, source))
    candidates = [
        PlcHeaderEvidence(
            mapped_names.get(name, name), len(events), max(event for event, _ in events),
            max((event for event, _ in events if event < first_affected), default=None),
            ', '.join(sorted({source for _, source in events})), name in mapped_names,
        )
        for name, events in sorted(by_name.items(), key=lambda item: (-len(item[1]), item[0]))
    ]
    if not candidates:
        return candidates, 'no_match'
    if len(candidates) > 1:
        return candidates, 'ambiguous'

    other_headers = [header.strip().upper() for i, header in enumerate(damaged.headers) if i != damaged.index]
    candidate = candidates[0]
    if not candidate.mapped or candidate.name.strip().upper() in other_headers or not set(other_headers) <= mapped_names.keys():
        return candidates, 'mapping_review'
    return candidates, 'repair'

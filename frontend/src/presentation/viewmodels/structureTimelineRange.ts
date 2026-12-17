import type { DrainDateRange, StructureTimelineSegment } from '../../domain/entities';

function parseTimestamp(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/.test(value)) return null;
  const fraction = value.split('.')[1] ?? '';
  if (fraction.length > 3 && /[^0]/.test(fraction.slice(3))) return null;
  const timestamp = Date.parse(`${value}Z`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function applyMappedHeaders(segments: StructureTimelineSegment[], mappedHeaders: string[]): StructureTimelineSegment[] {
  const mapped = new Set(mappedHeaders);
  return segments.map(segment => ({
    ...segment,
    unmapped_headers: [...new Set(segment.headers)].filter(header => header !== '' && !mapped.has(header)).sort(),
  }));
}

export interface StructureSegmentOption {
  segment: StructureTimelineSegment;
  range: DrainDateRange | null;
}

export function buildSegmentOptions(segments: StructureTimelineSegment[]): StructureSegmentOption[] {
  return segments.map((segment, index) => ({
    segment,
    range: getStructureSegmentRange(segment, segments[index - 1], segments[index + 1]),
  }));
}

export function getStructureSegmentRange(
  segment: StructureTimelineSegment,
  previous?: StructureTimelineSegment,
  next?: StructureTimelineSegment,
): DrainDateRange | null {
  const first = parseTimestamp(segment.first_timestamp);
  const last = parseTimestamp(segment.last_timestamp);
  const previousLast = parseTimestamp(previous?.last_timestamp ?? null);
  const nextFirst = parseTimestamp(next?.first_timestamp ?? null);
  if (first === null || last === null || first > last) return null;
  if (last >= Date.parse('9999-12-31T23:59:59.999Z')) return null;
  if (previous?.last_timestamp && (previousLast === null || previousLast >= first)) return null;
  if (next?.first_timestamp && (nextFirst === null || nextFirst <= last)) return null;

  const from = new Date(first).toISOString();
  const to = new Date(last + 1).toISOString();
  if (from.length !== 24 || to.length !== 24) return null;
  return { from: from.slice(0, -1), to: to.slice(0, -1) };
}

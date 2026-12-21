import { buildPlcHeaderEditSql, findPlcHeaderMarker, type PlcBufferLayout, type PlcBufferLayouts, type PlcHeaderMarker } from './plcHeaderEdit';

interface ReferenceLayout {
  headers: string[];
  model: string;
  records: number;
}

interface CandidateEvidence {
  references: Set<ReferenceLayout>;
  samePosition: Set<ReferenceLayout>;
  layouts: PlcBufferLayout[];
  possible: number;
}

export interface PlcHeaderMatch {
  name: string;
  mapped: boolean;
  references: number;
  samePosition: number;
  records: number;
  pending: number;
  requeue: number;
  possible: number;
  sql: string | null;
}

const normalize = (text: string) => text.trim().toUpperCase();
const referenceKey = (dataFunction: string, count: number) => JSON.stringify([normalize(dataFunction), count]);

function namesAtField(headers: string[], position: number, reference: string[], exact: boolean): string[] {
  const width = exact ? 1 : 2;
  if (!headers.slice(0, position).every((name, index) => name === reference[index])
    || !headers.slice(position + 1).every((name, index) => name === reference[position + width + index])) return [];
  return reference.slice(position, position + width).filter(name =>
    !!name && !headers.includes(name) && reference.indexOf(name) === reference.lastIndexOf(name));
}

export function matchPlcHeaderLayouts(dbName: string, stationOp: number, marker: PlcHeaderMarker, data: PlcBufferLayouts) {
  const mapped = new Map(data.mapped_headers.map(name => [normalize(name), name.trim()]));
  const references = new Map<string, ReferenceLayout[]>();
  const affected: Array<{ layout: PlcBufferLayout; names: string[]; position: number }> = [];
  let scanned = 0;
  for (const layout of data.layouts) {
    scanned += layout.records;
    const headers = layout.headers.split(',');
    const names = headers.map(normalize);
    const position = headers.indexOf(marker.token);
    if (position >= 0) {
      if (position === headers.lastIndexOf(marker.token)) affected.push({ layout, names, position });
    } else if (names.every(name => name && !findPlcHeaderMarker(name))) {
      const key = referenceKey(layout.data_function, headers.length);
      const reference = { headers: names, model: normalize(layout.model), records: layout.records };
      const entries = references.get(key);
      if (entries) entries.push(reference);
      else references.set(key, [reference]);
    }
  }

  const evidence = new Map<string, CandidateEvidence>();
  let unresolved = 0;
  for (const { layout, names, position } of affected) {
    if (names.length < 2) {
      unresolved += layout.records;
      continue;
    }
    const match = (exact: boolean) => (references.get(referenceKey(layout.data_function, names.length + Number(!exact))) ?? [])
      .flatMap(reference => namesAtField(names, position, reference.headers, exact).map(name => ({ name, reference })));
    const exactMatches = match(true);
    const matches = exactMatches.length ? exactMatches : match(false);
    const sameModel = matches.filter(({ reference }) => reference.model === normalize(layout.model));
    const relevant = sameModel.length ? sameModel : matches;
    const possibleNames = new Set(relevant.map(({ name }) => name));
    const exact = exactMatches.length > 0;
    // A wider reference can put a second candidate next to the marker. Only
    // the name at the reviewed pair position can be applied from this result.
    const repairableNames = new Set(relevant.filter(({ name, reference }) =>
      mapped.has(name) && reference.headers[position] === name && (!exact || possibleNames.size === 1)
    ).map(({ name }) => name));
    if (!repairableNames.size) unresolved += layout.records;

    for (const name of possibleNames) {
      let info = evidence.get(name);
      if (!info) {
        info = { references: new Set(), samePosition: new Set(), layouts: [], possible: 0 };
        evidence.set(name, info);
      }
      for (const match of relevant) {
        if (match.name !== name) continue;
        info.references.add(match.reference);
        if (match.reference.headers[position] === name) info.samePosition.add(match.reference);
      }
      if (repairableNames.has(name)) {
        info.layouts.push(layout);
        if (!exact) info.possible += layout.records;
      }
    }
  }

  const candidates: PlcHeaderMatch[] = [];
  for (const [name, info] of evidence) {
    const mappedName = mapped.get(name);
    candidates.push({
      name: mappedName ?? name,
      mapped: !!mappedName,
      references: [...info.references].reduce((total, reference) => total + reference.records, 0),
      samePosition: [...info.samePosition].reduce((total, reference) => total + reference.records, 0),
      records: info.layouts.reduce((total, layout) => total + layout.records, 0),
      pending: info.layouts.reduce((total, layout) => total + layout.pending, 0),
      requeue: info.layouts.reduce((total, layout) => total + layout.requeue, 0),
      possible: info.possible,
      sql: mappedName ? buildPlcHeaderEditSql(dbName, stationOp, marker, 'header', mappedName, info.layouts) : null,
    });
  }
  return {
    scanned,
    marked: affected.reduce((total, { layout }) => total + layout.records, 0),
    unresolved,
    candidates: candidates.sort((a, b) => (b.records - b.possible) - (a.records - a.possible)
      || b.samePosition - a.samePosition || b.references - a.references),
  };
}

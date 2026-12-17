import type { TraceDataRow, TraceMappingRow } from '../../domain/entities';
import { type EmptyHeaderRepairAction } from './emptyHeaderRepair';

type Mapping = Pick<TraceMappingRow, 'NAME_IN_HEADER' | 'Numeric'>;
type HeaderRow = Pick<TraceDataRow, 'pos' | 'header'>;
interface HeaderEdit { pos: number; delete: boolean; newHeader: string }

const key = (header: string) => header.trim().toUpperCase();

export function suggestDuplicateEdits(rows: HeaderRow[], mapping: Mapping[]): HeaderEdit[] {
  const mapped = new Map(mapping.map(m => [key(m.NAME_IN_HEADER), m]));
  const reserved = new Set(rows.map(row => key(row.header)));
  const seen = new Set<string>();
  return rows.map(({ pos, header }) => {
    const name = key(header);
    let newHeader = header;
    if (seen.has(name)) {
      let suffix = 2;
      do {
        newHeader = `${header} ${suffix++}`;
        // A number-looking sample such as "00" can be an alphanumeric part number on other rows.
        if (!mapped.get(name)?.Numeric && mapped.get(key(newHeader))?.Numeric) newHeader += ' TEXT';
      } while (reserved.has(key(newHeader)));
      reserved.add(key(newHeader));
    }
    seen.add(name);
    return { pos, newHeader, delete: false };
  });
}

export function planDuplicateRepair(rows: HeaderRow[], edits: HeaderEdit[], mapping: Mapping[]) {
  const mapped = new Map(mapping.map(m => [key(m.NAME_IN_HEADER), m]));
  const seen = new Set<string>();
  const actions: EmptyHeaderRepairAction[] = [];
  const missing: string[] = [];
  const textAlternatives: string[] = [];
  let error = '';
  for (const { pos, header } of rows) {
    const edit = edits[pos];
    if (edit?.delete) {
      actions.push({ pairIndex: pos, action: 'delete', newName: '' });
      continue;
    }
    const name = edit?.newHeader.trim() ?? '';
    const normalized = key(name);
    if (!name || name.length > 100 || /[,\r\n]/.test(name) || normalized === 'NONE') {
      error = 'Use a header of 1–100 characters without commas or line breaks.';
    } else if (seen.has(normalized)) {
      error = `Header "${name}" is still duplicated. Choose a unique name or delete the repeated pair.`;
    }
    seen.add(normalized);
    if (name !== header) {
      actions.push({ pairIndex: pos, action: 'rename', newName: name });
      if (!mapped.get(key(header))?.Numeric && mapped.get(normalized)?.Numeric) {
        error = `"${name}" is numeric. Choose a text header to preserve alphanumeric values.`;
      }
      if (normalized.endsWith(' TEXT') && mapped.get(normalized.slice(0, -5))?.Numeric) {
        textAlternatives.push(name.slice(0, -5));
      }
    }
    if (!mapped.has(normalized)) missing.push(name);
  }
  if (!seen.size) error = 'Keep at least one header/value pair.';
  return { actions, missing, textAlternatives, error };
}

export function simulateHeaderRepair(raw: string, actions: EmptyHeaderRepairAction[]): string {
  const parts = raw.split(',');
  const result: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const action = actions.find(item => item.pairIndex === i / 2);
    if (action?.action === 'delete') continue;
    result.push(action?.action === 'rename' && action.newName.trim() ? action.newName.trim() : parts[i]);
    if (i + 1 < parts.length) result.push(parts[i + 1]);
  }
  return result.join(',');
}

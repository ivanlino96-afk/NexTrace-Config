import type { TraceBufferDataScope, TraceDataRow, TraceMappingRow } from '../../domain/entities';
import { getOtherBufferHeaderScope, type EmptyHeaderRepairAction } from './emptyHeaderRepair';

type Mapping = Pick<TraceMappingRow, 'NAME_IN_HEADER' | 'Numeric'>;
type HeaderRow = Pick<TraceDataRow, 'pos' | 'header'>;
interface HeaderEdit { pos: number; delete: boolean; newHeader: string }

const key = (header: string) => header.trim().toUpperCase();
const numericReading = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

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

export function planDuplicateRepair(rows: HeaderRow[], edits: HeaderEdit[], mapping: Mapping[], samples: string[] = []) {
  const mapped = new Map(mapping.map(m => [key(m.NAME_IN_HEADER), m]));
  const seen = new Set<string>();
  const actions: EmptyHeaderRepairAction[] = [];
  const missing: string[] = [];
  const textAlternatives: string[] = [];
  const numericPositions: number[] = [];
  let nameError = '';
  let numericError = '';
  const sampleTokens = samples.map(sample => sample.split(','));
  for (const { pos, header } of rows) {
    const edit = edits[pos];
    if (edit?.delete) {
      actions.push({ pairIndex: pos, action: 'delete', newName: '' });
      continue;
    }
    const name = edit?.newHeader.trim() ?? '';
    const normalized = key(name);
    if (!name || name.length > 100 || /[,\r\n\0]/.test(name) || normalized === 'NONE') {
      nameError = 'Use a header of 1–100 characters without commas or line breaks.';
    } else if (seen.has(normalized)) {
      nameError = `Header "${name}" is still duplicated. Choose a unique name or delete the repeated pair.`;
    }
    seen.add(normalized);
    if (name !== header) {
      actions.push({ pairIndex: pos, action: 'rename', newName: name });
      if (mapped.get(normalized)?.Numeric) {
        numericPositions.push(pos);
        const compatible = sampleTokens.length > 0 && sampleTokens.every(tokens => {
          const value = tokens[pos * 2 + 1]?.trim() ?? '';
          return tokens.length === rows.length * 2 && key(tokens[pos * 2]) === key(header)
            && numericReading.test(value) && Number.isFinite(Number(value));
        });
        if (!compatible) numericError = `"${name}" requires numeric values at position ${pos + 1}. Use the buffer scan to find compatible records.`;
      }
      if (normalized.endsWith(' TEXT') && mapped.get(normalized.slice(0, -5))?.Numeric) {
        textAlternatives.push(name.slice(0, -5));
      }
    }
    if (!mapped.has(normalized)) missing.push(name);
  }
  if (!seen.size) nameError = 'Keep at least one header/value pair.';
  return { actions, missing, textAlternatives, numericPositions, nameError, error: nameError || numericError };
}

export function getDuplicateBufferScope(
  stationOp: number, sample: Partial<TraceBufferDataScope> | undefined, raw: string,
  rows: HeaderRow[], plan: ReturnType<typeof planDuplicateRepair>,
) {
  if (plan.nameError || plan.actions.some(action => action.action === 'delete')) return null;
  const tokens = raw.split(',');
  if (tokens.length !== rows.length * 2 || rows.some(({ pos, header }, index) =>
    pos !== index || header !== tokens[index * 2].trim(),
  )) return null;
  const headers = rows.map(({ pos }) => tokens[pos * 2]);
  const names = headers.map(key).filter(Boolean);
  if (new Set(names).size === names.length) return null;
  const scope = getOtherBufferHeaderScope(stationOp, sample, headers, plan.actions.map(action => ({
    ...action, numeric: plan.numericPositions.includes(action.pairIndex),
  })));
  return scope && { ...scope, mode: 'duplicate' as const };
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

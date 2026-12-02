// Shared DATA-string token repair, used by both String Read (manual paste) and the
// Fix Error Wizard (real buffer records) so a record classifies the same way everywhere.
// Mirrors the backend Python port in trace_audit_router.py (_repair_glued_tokens).

// Un token puede venir sin la coma que separa header de valor (dato de origen mal formado).
// Se detecta y se parte antes del pareo posicional normal.
// The header part may never end in a space right before the trailing digits: a
// REAL multi-word header that legitimately ends in a number (e.g. "SPARE 1",
// "HEAT SP 2" — both genuine TA_LINE_OPERATION_MAP columns) always has that
// space, while an actually-glued header+value token never does (no comma means
// no separator was written at all, space included). Without this guard every
// such header gets misread as "glued" and wrongly split on every repeat view,
// even after the real defect is fixed in the database.
export const GLUED_TOKEN_RE = /^([A-Za-z_](?:[A-Za-z0-9_\- ]*[A-Za-z0-9_\-])?)(-?\d+(?:\.\d+)?)$/;

// knownHeaders (the station's real TA_LINE_OPERATION_MAP header names, when available)
// lets this skip a token that is already a legitimate header ending in a digit
// (e.g. "SPARE 2"), instead of mis-splitting it into "SPARE"+"2".
export function repairGluedTokensInParts(
  parts: string[],
  knownHeaders?: Set<string>
): { parts: string[]; repairedIdx: Set<number> } {
  // A missing comma always drops the total token count from even (well-formed
  // header,value pairs) to odd — if it's already even there's no comma to
  // repair, and testing would false-positive on a legitimate header ending in
  // a letter+digit with no space (e.g. "Pos_Robot_X P1", OP 1810), desyncing
  // every pair after it. Mirrors the backend guard in trace_audit_router.py.
  if (parts.length % 2 === 0) {
    return { parts: [...parts], repairedIdx: new Set() };
  }
  const result: string[] = [];
  const repairedIdx = new Set<number>();
  for (const token of parts) {
    if (knownHeaders?.has(token)) {
      result.push(token);
      continue;
    }
    // Only a header can be glued to its value (missing comma after the header
    // name) — a VALUE that legitimately ends in "-digits" (e.g. a station code
    // like "ESTACION DE HMP 30A-08") must never be tested, or it gets misread
    // as itself being a glued header+value and splits in two, shifting every
    // pair after it.
    const isHeaderPos = result.length % 2 === 0;
    const m = isHeaderPos ? token.match(GLUED_TOKEN_RE) : null;
    if (m) {
      repairedIdx.add(result.length);
      result.push(m[1].trim(), m[2]);
    } else {
      result.push(token);
    }
  }
  return { parts: result, repairedIdx };
}

export function repairGluedTokens(raw: string): { parts: string[]; repairedIdx: Set<number> } {
  return repairGluedTokensInParts(raw.split(',').map(t => t.trim()));
}

// Opposite defect from a glued token: the station's export inserted an EXTRA
// comma inside a multi-word mapped header name (e.g. "SPARE 1" sent as
// "SPARE,1"), splitting one header into two tokens and shifting everything
// after it. Only merges adjacent tokens when the joined form exactly matches a
// real header from TA_LINE_OPERATION_MAP — authoritative, so this never
// mis-merges two otherwise-unrelated tokens.
export function mergeKnownSplitHeaders(
  parts: string[],
  knownHeaders: Set<string>
): { parts: string[]; mergedIdx: Set<number> } {
  if (knownHeaders.size === 0) return { parts, mergedIdx: new Set() };
  const merged: string[] = [];
  const mergedIdx = new Set<number>();
  let i = 0;
  while (i < parts.length) {
    const candidate = i + 1 < parts.length ? `${parts[i]} ${parts[i + 1]}` : null;
    if (candidate && !knownHeaders.has(parts[i]) && knownHeaders.has(candidate)) {
      mergedIdx.add(merged.length);
      merged.push(candidate);
      i += 2;
    } else {
      merged.push(parts[i]);
      i += 1;
    }
  }
  return { parts: merged, mergedIdx };
}

export interface SplitHeaderPair {
  first: string;
  second: string;
  merged: string;
}

// Scans the raw DATA string (independent of repairGluedTokens) for header names
// the station split with an extra comma, returning each (first, second, merged)
// triple so the caller can build a structural, CHARINDEX-guarded fix — no ID list
// needed since the pattern is a fixed, known header name, not per-record data.
export function findKnownSplitHeaderPairs(raw: string, knownHeaders: Set<string>): SplitHeaderPair[] {
  if (knownHeaders.size === 0) return [];
  const parts = raw.split(',').map(t => t.trim());
  const found: SplitHeaderPair[] = [];
  let i = 0;
  while (i < parts.length) {
    if (i + 1 < parts.length && !knownHeaders.has(parts[i])) {
      const merged = `${parts[i]} ${parts[i + 1]}`;
      if (knownHeaders.has(merged)) {
        found.push({ first: parts[i], second: parts[i + 1], merged });
        i += 2;
        continue;
      }
    }
    i += 1;
  }
  return found;
}

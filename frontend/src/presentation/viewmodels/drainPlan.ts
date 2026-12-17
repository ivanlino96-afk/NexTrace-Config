import type { DrainDateRange } from '../../domain/entities';

export const MAX_PARALLEL_DRAINS = 4;

export type DrainMode = 'sequential' | 'parallel';

export interface PlannedRun {
  range?: DrainDateRange;
  queue: boolean;
}

export interface DrainChoice {
  ranges: Array<DrainDateRange | undefined>;
  mode: DrainMode;
  queue: boolean;
}

export function planDrainRuns(choice: DrainChoice): PlannedRun[] {
  const startNow = choice.queue ? 0 : choice.mode === 'parallel' ? MAX_PARALLEL_DRAINS : 1;
  return choice.ranges.map((range, index) => ({ range, queue: index >= startNow }));
}

export function toggleSelection(current: number[], index: number): number[] {
  if (current.includes(index)) return current.filter(item => item !== index);
  return current.length >= MAX_PARALLEL_DRAINS ? current : [...current, index];
}

export function selectFirst(indices: number[]): number[] {
  return indices.slice(0, MAX_PARALLEL_DRAINS);
}

const LOCAL_DATETIME = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2}(?:\.\d{1,3})?)?$/;

function normalizeLocalDatetime(value: string): string | null {
  const match = LOCAL_DATETIME.exec(value);
  if (!match) return null;
  const normalized = `${match[1]}${match[2] ?? ':00'}`;
  return Number.isNaN(Date.parse(`${normalized}Z`)) ? null : normalized;
}

export function toDrainRange(from: string, to: string): DrainDateRange | null {
  const start = normalizeLocalDatetime(from);
  const end = normalizeLocalDatetime(to);
  if (!start || !end || Date.parse(`${start}Z`) >= Date.parse(`${end}Z`)) return null;
  return { from: start, to: end };
}

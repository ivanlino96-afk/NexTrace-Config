import type { ProcessRateSample, ProcessRateSeries } from './useProcessMonitor';

export interface ThroughputPoint {
  sample: ProcessRateSample & { rate: number };
  x: number;
  y: number;
  connected: boolean;
}

export interface ThroughputLine {
  series: ProcessRateSeries;
  points: ThroughputPoint[];
  colorIndex: number;
}

export interface ThroughputHit {
  id: string;
  at: number;
}

export const CHART_WIDTH = 800;
export const CHART_HEIGHT = 280;
const HOVER_RADIUS_PX = 14;

export function buildThroughputLine(series: ProcessRateSeries, start: number, end: number, top: number, colorIndex: number): ThroughputLine {
  const points: ThroughputPoint[] = [];
  let previousAt: number | null = null;
  const maxGap = series.source === 'Record Pull' ? 60_000 : 20_000;
  for (const sample of series.samples) {
    const { at, rate } = sample;
    if (at < start || at > end || rate === null) {
      previousAt = null;
      continue;
    }
    points.push({
      sample: { ...sample, rate },
      x: (at - start) * CHART_WIDTH / (end - start),
      y: CHART_HEIGHT * (1 - rate / top),
      connected: previousAt !== null && at - previousAt <= maxGap,
    });
    previousAt = at;
  }
  return { series, points, colorIndex };
}

export function findThroughputHit(
  lines: ThroughputLine[],
  pointer: { x: number; y: number },
  size: { width: number; height: number },
): ThroughputHit | null {
  let nearest: ThroughputHit | null = null;
  let bestDistance = HOVER_RADIUS_PX ** 2;
  const scaleX = size.width / CHART_WIDTH;
  const scaleY = size.height / CHART_HEIGHT;
  for (const { series, points } of lines) {
    for (const [index, point] of points.entries()) {
      const previous = point.connected ? points[index - 1] : point;
      const fromX = previous.x * scaleX;
      const fromY = previous.y * scaleY;
      const dx = point.x * scaleX - fromX;
      const dy = point.y * scaleY - fromY;
      const lengthSquared = dx ** 2 + dy ** 2;
      const fraction = lengthSquared > 0
        ? Math.max(0, Math.min(1, ((pointer.x - fromX) * dx + (pointer.y - fromY) * dy) / lengthSquared))
        : 0;
      const distance = (pointer.x - (fromX + fraction * dx)) ** 2 + (pointer.y - (fromY + fraction * dy)) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = { id: series.id, at: (fraction < 0.5 ? previous : point).sample.at };
      }
    }
  }
  return nearest;
}

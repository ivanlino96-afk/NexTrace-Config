import { useEffect, useRef, useState } from 'react';
import { submitDashboardKpiSnapshotUseCase } from '../../di';
import { DashboardKpiMetrics, KpiTrend } from '../../domain/entities';

export interface DashboardKpiTrends {
  cells: KpiTrend | null;
  groups: KpiTrend | null;
  active: KpiTrend | null;
  mapped: KpiTrend | null;
}

const EMPTY_TRENDS: DashboardKpiTrends = { cells: null, groups: null, active: null, mapped: null };

export function useDashboardKpiViewModel(
  dbName: string,
  metrics: DashboardKpiMetrics,
  ready: boolean,
): { trends: DashboardKpiTrends; loading: boolean } {
  const [trends, setTrends] = useState<DashboardKpiTrends>(EMPTY_TRENDS);
  const [loading, setLoading] = useState(false);
  const submittedForDb = useRef<string | null>(null);
  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;

  useEffect(() => {
    if (!ready || !dbName) return;
    if (submittedForDb.current === dbName) return;
    submittedForDb.current = dbName;

    const m = metricsRef.current;
    setLoading(true);
    submitDashboardKpiSnapshotUseCase.execute(dbName, m)
      .then(({ previous }) => {
        setTrends({
          cells: buildCountTrend(m.cellsCount, previous?.cellsCount),
          groups: buildCountTrend(m.groupsCount, previous?.groupsCount),
          active: buildPointTrend(m.activePct, previous?.activePct),
          mapped: buildPointTrend(m.mappedPct, previous?.mappedPct),
        });
      })
      .catch(() => {
        submittedForDb.current = null;
      })
      .finally(() => setLoading(false));
  }, [dbName, ready]);

  return { trends, loading };
}

function buildCountTrend(current: number, previous: number | undefined | null): KpiTrend | null {
  if (previous === undefined || previous === null) return null;
  const deltaAbs = current - previous;
  if (deltaAbs === 0) return { direction: 'flat', pctLabel: '0%', caption: 'No change vs prev session' };
  const direction: KpiTrend['direction'] = deltaAbs > 0 ? 'up' : 'down';
  const deltaPct = previous !== 0 ? (deltaAbs / previous) * 100 : 100;
  return {
    direction,
    pctLabel: `${deltaAbs > 0 ? '+' : ''}${deltaPct.toFixed(1)}%`,
    caption: `${deltaAbs > 0 ? '+' : ''}${deltaAbs} vs prev session`,
  };
}

function buildPointTrend(current: number, previous: number | undefined | null): KpiTrend | null {
  if (previous === undefined || previous === null) return null;
  const deltaPts = current - previous;
  if (Math.round(deltaPts * 10) === 0) return { direction: 'flat', pctLabel: '0pp', caption: 'No change vs prev session' };
  const direction: KpiTrend['direction'] = deltaPts > 0 ? 'up' : 'down';
  return {
    direction,
    pctLabel: `${deltaPts > 0 ? '+' : ''}${deltaPts.toFixed(1)}pp`,
    caption: `${deltaPts > 0 ? '+' : ''}${deltaPts.toFixed(1)} pts vs prev session`,
  };
}

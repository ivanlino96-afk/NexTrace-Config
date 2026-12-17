import { useCallback, useSyncExternalStore } from 'react';
import { getRecordPullPendingByStationUseCase } from '../../di';
import type { RecordPullPendingByGroup } from '../../domain/recordPull';

type CountsByStation = ReadonlyMap<string, readonly RecordPullPendingByGroup[]>;

interface PendingReading {
  byStation?: CountsByStation;
  complete?: boolean;
  loading?: boolean;
  unavailable?: boolean;
}

interface StoredCounts {
  entries: [string, readonly RecordPullPendingByGroup[]][];
  complete: boolean;
}

const readings = new Map<string, PendingReading>();
const listeners = new Set<() => void>();
const initializing = new Set<number>();
const storagePrefix = 'nextrace.recordPullSourceCounts.v1:';

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setReading(key: string, reading: PendingReading) {
  readings.set(key, reading);
  listeners.forEach(listener => listener());
}

function readSavedCounts(key: string): PendingReading {
  const reading = readings.get(key);
  if (reading) return reading;

  let restored: PendingReading = {};
  try {
    const stored = localStorage.getItem(storagePrefix + key);
    if (stored) {
      const snapshot: StoredCounts = JSON.parse(stored);
      restored = { byStation: new Map(snapshot.entries), complete: snapshot.complete };
    }
  } catch {
    // Storage can be unavailable in a restricted browser session.
  }
  readings.set(key, restored);
  return restored;
}

function saveCounts(key: string, reading: PendingReading & { byStation: CountsByStation }) {
  try {
    const stored: StoredCounts = { entries: Array.from(reading.byStation), complete: reading.complete ?? false };
    localStorage.setItem(storagePrefix + key, JSON.stringify(stored));
  } catch {
    // Keep the in-memory reading if the browser cannot persist it.
  }
  setReading(key, reading);
}

async function loadReading(dbName: string, key: string) {
  setReading(key, { ...readSavedCounts(key), loading: true, unavailable: false });
  try {
    const byStation = await getRecordPullPendingByStationUseCase.execute(dbName);
    saveCounts(key, { byStation, complete: true });
  } catch {
    setReading(key, { ...readSavedCounts(key), loading: false, unavailable: true });
  }
}

export async function captureInitialRecordPullCounts(groupId: number) {
  if (initializing.has(groupId)) return;
  initializing.add(groupId);
  try {
    const result = await getRecordPullPendingByStationUseCase.executeForGroup(groupId);
    if (!result) return;
    const key = result.dbName.trim().toLowerCase();
    const previous = readSavedCounts(key);
    const byStation = new Map<string, readonly RecordPullPendingByGroup[]>();
    for (const [station, groups] of previous.byStation ?? []) {
      const otherGroups = groups.filter(group => group.groupId !== groupId);
      if (otherGroups.length) byStation.set(station, otherGroups);
    }
    for (const [station, groups] of result.byStation) {
      byStation.set(station, [...(byStation.get(station) ?? []), ...groups].sort((a, b) => a.groupId - b.groupId));
    }
    saveCounts(key, { ...previous, byStation });
  } catch {
    // A count failure must not change a successful job creation into a failure.
  } finally {
    initializing.delete(groupId);
  }
}

export function useRecordPullPendingByStation(dbName: string, enabled: boolean) {
  const key = dbName.trim().toLowerCase();
  const getReading = useCallback(() => readSavedCounts(key), [key]);
  const reading = useSyncExternalStore(subscribe, getReading);

  const refresh = useCallback(() => {
    if (enabled && key && !readSavedCounts(key).loading) void loadReading(dbName, key);
  }, [dbName, enabled, key]);

  return { ...reading, refresh };
}

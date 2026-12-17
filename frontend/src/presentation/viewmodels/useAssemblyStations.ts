import { useMemo } from 'react';

import type { LineGroup, LineOperation, TraceStationInfo } from '../../domain/entities';
import { useDatabase } from '../context/DatabaseContext';

export function selectAssemblyStations(
  dbName: string,
  targetDb: string,
  stationOp: number | null,
  groupId: number | null,
  stationInfo: TraceStationInfo[],
  groups: LineGroup[],
  operations: LineOperation[],
): string[] {
  if (stationOp === null || targetDb.toLowerCase() !== dbName.toLowerCase()) return [];

  const assemblyGroupIds = new Set(
    groups.filter(group => group.isAsmOP_or_FTC === 1).map(group => group.id),
  );
  const stations = stationInfo.length > 0
    ? stationInfo.map(station => ({ stationId: station.station_id, groupId: station.id_group }))
    : operations
      .filter(operation => operation.StationOP === stationOp)
      .map(operation => ({ stationId: operation.StationID, groupId: operation.id_GROUP }));

  return [...new Set(
    stations
      .filter(station => assemblyGroupIds.has(station.groupId) && (groupId === null || station.groupId === groupId))
      .map(station => station.stationId),
  )];
}

export function useAssemblyStations(
  dbName: string,
  stationOp: number | null,
  groupId: number | null,
  stationInfo: TraceStationInfo[],
): string[] {
  const { targetDb, groups, operations } = useDatabase();

  return useMemo(
    () => selectAssemblyStations(dbName, targetDb, stationOp, groupId, stationInfo, groups, operations),
    [dbName, targetDb, stationOp, groupId, stationInfo, groups, operations],
  );
}

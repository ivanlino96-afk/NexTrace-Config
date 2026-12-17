import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { getMappingAuditStateUseCase, getStationsByErrorForDbUseCase } from '../../di';
import type { NHCProject } from '../components/CreateProjectModal';

interface MappingCounts {
  mapped: number;
  total: number;
  withError: number;
}

type MappingResult = { counts: MappingCounts } | { error: string };

const EMPTY_RESULTS = new Map<string, MappingResult>();

function getProjectResult(project: NHCProject, results: ReadonlyMap<string, MappingResult>): MappingResult | undefined {
  if (project.manualMachines?.enabled) {
    const { mapped, total } = project.manualMachines;
    return { counts: { mapped, total, withError: 0 } };
  }
  return results.get(project.targetDb);
}

async function loadMappingResult(database: string): Promise<MappingResult> {
  try {
    const [state, stations] = await Promise.all([
      getMappingAuditStateUseCase.execute(database),
      getStationsByErrorForDbUseCase.execute(database),
    ]);
    const mappedKeys = new Set(state.mappedStationKeys);
    let mapped = 0;
    let withError = 0;
    for (const station of stations) {
      if (mappedKeys.has(`${station.StationOP}_${station.StationID}`)) mapped++;
      if (station.With_Error > 0) withError++;
    }
    return { counts: { mapped, total: stations.length, withError } };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Mapping Audit fetch failed' };
  }
}

export function useReportMapping(
  projects: NHCProject[],
  projectsKey: string,
  setProjects: Dispatch<SetStateAction<NHCProject[]>>,
) {
  const databases = [...new Set(projects.filter(project => !project.manualMachines?.enabled).map(project => project.targetDb))].sort();
  const requestKey = JSON.stringify([projectsKey, databases]);
  const projectSources = JSON.stringify(projects.map(project => [project.id, project.targetDb, project.manualMachines]));
  const [snapshot, setSnapshot] = useState({ key: '', results: EMPTY_RESULTS });
  const pendingByDatabase = useRef(new Map<string, Promise<MappingResult>>());
  const results = snapshot.key === requestKey ? snapshot.results : EMPTY_RESULTS;

  useEffect(() => {
    let cancelled = false;
    setSnapshot({ key: requestKey, results: EMPTY_RESULTS });
    const [, requestedDatabases] = JSON.parse(requestKey) as [string, string[]];
    const pending = pendingByDatabase.current;
    for (const database of requestedDatabases) {
      let request = pending.get(database);
      if (!request) {
        request = loadMappingResult(database).then(result => {
          pending.delete(database);
          return result;
        });
        pending.set(database, request);
      }
      void request.then(result => {
        if (cancelled) return;
        setSnapshot(previous => {
          const current = previous.key === requestKey ? previous.results : EMPTY_RESULTS;
          if (current.has(database)) return previous;
          return { key: requestKey, results: new Map(current).set(database, result) };
        });
      });
    }
    return () => { cancelled = true; };
  }, [requestKey]);

  useEffect(() => {
    setProjects(previous => {
      let changed = false;
      const next = previous.map(project => {
        const result = getProjectResult(project, results);
        if (!result || !('counts' in result)) return project;
        const { mapped, total } = result.counts;
        const phase4 = total > 0 ? Math.round((mapped / total) * 100) : 0;
        if (project.phases.phase4 === phase4) return project;
        changed = true;
        const phases = { ...project.phases, phase0: project.phases.phase0 ?? 100, phase4 };
        if (phases.phase3 >= 10) { phases.phase1 = 100; phases.phase2 = 100; }
        const implementationPercent = Math.round(
          (phases.phase0 + phases.phase1 + phases.phase2 + phases.phase3 + phases.phase4 + phases.phase5) / 6,
        );
        return { ...project, phases, implementationPercent };
      });
      if (changed) localStorage.setItem(projectsKey, JSON.stringify(next));
      return changed ? next : previous;
    });
  }, [projectSources, projectsKey, results, setProjects]);

  const { mappingCounts, mappingErrors } = useMemo(() => {
    const mappingCounts: Partial<Record<string, MappingCounts>> = {};
    const mappingErrors: Partial<Record<string, string>> = {};
    for (const project of projects) {
      const result = getProjectResult(project, results);
      if (!result) continue;
      if ('counts' in result) mappingCounts[project.id] = result.counts;
      else mappingErrors[project.id] = result.error;
    }
    return { mappingCounts, mappingErrors };
  }, [projects, results]);

  const updateMappingCounts = (database: string, counts: MappingCounts) => {
    setSnapshot(previous => {
      if (previous.key !== requestKey) return previous;
      return { key: requestKey, results: new Map(previous.results).set(database, { counts }) };
    });
  };

  return { mappingCounts, mappingErrors, updateMappingCounts };
}

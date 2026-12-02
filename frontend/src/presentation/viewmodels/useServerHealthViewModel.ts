import { useCallback, useEffect, useRef, useState } from 'react';
import { getServerHealthUseCase } from '../../di';
import type { DatabaseIoFile, ServerHealthSnapshot } from '../../domain/entities';

interface FileLatency {
  readMs: number | null;
  writeMs: number | null;
}

interface IoLatency {
  intervalSeconds: number;
  data: FileLatency | null;
  log: FileLatency | null;
}

interface ServerHealthState {
  snapshot: ServerHealthSnapshot | null;
  latency: IoLatency | null;
  error: string | null;
  loading: boolean;
}

export const SERVER_HEALTH_REFRESH_SECONDS = 30;
const INITIAL_STATE: ServerHealthState = {
  snapshot: null,
  latency: null,
  error: null,
  loading: true,
};

function fileLatency(
  before: DatabaseIoFile[],
  after: DatabaseIoFile[],
  kind: DatabaseIoFile['kind'],
): FileLatency | null {
  const previous = new Map(before.filter(file => file.kind === kind).map(file => [file.file_id, file]));
  const current = after.filter(file => file.kind === kind);
  if (current.length === 0 || current.length !== previous.size) return null;

  let reads = 0;
  let writes = 0;
  let readStall = 0;
  let writeStall = 0;
  for (const file of current) {
    const old = previous.get(file.file_id);
    if (!old || file.reads < old.reads || file.writes < old.writes ||
        file.read_stall_ms < old.read_stall_ms || file.write_stall_ms < old.write_stall_ms) return null;

    reads += file.reads - old.reads;
    writes += file.writes - old.writes;
    readStall += file.read_stall_ms - old.read_stall_ms;
    writeStall += file.write_stall_ms - old.write_stall_ms;
  }
  return {
    readMs: reads ? readStall / reads : null,
    writeMs: writes ? writeStall / writes : null,
  };
}

export function getIoLatency(
  previous: ServerHealthSnapshot | null,
  current: ServerHealthSnapshot,
): IoLatency | null {
  const before = previous?.io;
  const after = current.io;
  if (!previous || !before || !after || previous.server !== current.server ||
      previous.database !== current.database || before.started_ticks !== after.started_ticks ||
      before.sampled_ticks >= after.sampled_ticks) return null;

  return {
    intervalSeconds: (after.sampled_ticks - before.sampled_ticks) / 1000,
    data: fileLatency(before.files, after.files, 'data'),
    log: fileLatency(before.files, after.files, 'log'),
  };
}

export function useServerHealthViewModel() {
  const [state, setState] = useState(INITIAL_STATE);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);

  useEffect(() => {
    let request: AbortController | null = null;
    let timer: number | undefined;
    let previous: ServerHealthSnapshot | null = null;

    const read = async () => {
      window.clearTimeout(timer);
      if (request || document.hidden) return;

      const controller = new AbortController();
      request = controller;
      setState(current => ({ ...current, loading: true }));
      try {
        const snapshot = await getServerHealthUseCase.execute(controller.signal);
        if (controller.signal.aborted) return;

        setState({ snapshot, latency: getIoLatency(previous, snapshot), error: null, loading: false });
        previous = snapshot;
      } catch (error) {
        if (controller.signal.aborted) return;

        setState(current => ({
          ...current,
          error: error instanceof Error ? error.message : 'La lectura falló.',
          loading: false,
        }));
      } finally {
        if (!controller.signal.aborted) {
          request = null;
          if (!document.hidden) timer = window.setTimeout(read, SERVER_HEALTH_REFRESH_SECONDS * 1000);
        }
      }
    };

    refreshRef.current = read;
    document.addEventListener('visibilitychange', read);
    void read();

    return () => {
      document.removeEventListener('visibilitychange', read);
      window.clearTimeout(timer);
      request?.abort();
    };
  }, []);

  const cpu = state.snapshot?.cpu;
  const latestCpu = cpu?.at(-1);
  const lastThree = cpu?.slice(-3) ?? [];
  const cpuAgeSeconds = latestCpu && state.snapshot
    ? Math.max(0, (Date.parse(state.snapshot.sampled_at) - Date.parse(latestCpu.sampled_at)) / 1000)
    : null;
  const cpuSustained = cpuAgeSeconds !== null && cpuAgeSeconds <= 180 && lastThree.length === 3 &&
    Date.parse(lastThree[2].sampled_at) - Date.parse(lastThree[0].sampled_at) <= 240_000 &&
    lastThree.every(sample => sample.host_percent >= 85);

  return { ...state, refresh, latestCpu, cpuSustained };
}

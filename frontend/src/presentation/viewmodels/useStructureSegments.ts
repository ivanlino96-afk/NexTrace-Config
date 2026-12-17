import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiService } from '../../data/datasources/api';
import { getMappedHeadersUseCase } from '../../di';
import type { StructureTimelineSegment } from '../../domain/entities';
import { applyMappedHeaders, buildSegmentOptions, type StructureSegmentOption } from './structureTimelineRange';

interface SegmentsState {
  loading: boolean;
  error: string | null;
  segments: StructureTimelineSegment[];
}

interface StructureTarget {
  op: number;
  dbName: string;
}

interface MappedHeadersState {
  key: string;
  headers: string[] | null;
  error: string | null;
}

export function useStructureMappedHeaders(target: StructureTarget | null, revision = 0) {
  const [snapshot, setSnapshot] = useState<MappedHeadersState | null>(null);
  const request = useRef<AbortController | null>(null);
  const op = target?.op ?? null;
  const dbName = target?.dbName ?? null;
  const key = op === null || dbName === null ? null : `${op}|${dbName}|${revision}`;
  const current = snapshot?.key === key ? snapshot : null;

  useEffect(() => () => request.current?.abort(), [key]);

  const refreshMapped = useCallback(async () => {
    if (op === null || dbName === null || key === null) return;

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const res = await getMappedHeadersUseCase.execute(op, dbName, controller.signal);
      if (!controller.signal.aborted) setSnapshot({ key, headers: res.mapped_headers, error: null });
    } catch (error) {
      if (controller.signal.aborted) return;
      setSnapshot(previous => ({
        key,
        headers: previous?.key === key ? previous.headers : null,
        error: error instanceof Error ? error.message : 'Could not refresh mapped columns',
      }));
    }
  }, [op, dbName, key]);

  return { mappedHeaders: current?.headers ?? null, refreshError: current?.error ?? null, refreshMapped };
}

export function useStructureSegments(target: StructureTarget | null, enabled: boolean) {
  const [state, setState] = useState<SegmentsState>({ loading: false, error: null, segments: [] });
  const [reloadToken, setReloadToken] = useState(0);
  const loadedKey = useRef<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const op = target?.op ?? null;
  const dbName = target?.dbName ?? null;
  const key = op === null || dbName === null ? null : `${op}|${dbName}|${reloadToken}`;
  const { mappedHeaders, refreshError, refreshMapped } = useStructureMappedHeaders(
    enabled && state.segments.length > 0 ? target : null,
    reloadToken,
  );

  useEffect(() => () => controllerRef.current?.abort(), []);

  useEffect(() => {
    if (!enabled || key === null || op === null || dbName === null || loadedKey.current === key) return;
    controllerRef.current?.abort();
    loadedKey.current = key;
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ loading: true, error: null, segments: [] });
    ApiService.getStructureTimeline(op, dbName, controller.signal)
      .then(res => {
        if (!controller.signal.aborted) setState({ loading: false, error: null, segments: res.segments });
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setState({ loading: false, error: e instanceof Error ? e.message : 'Error analyzing structure', segments: [] });
      });
  }, [enabled, key, op, dbName]);

  const options: StructureSegmentOption[] = useMemo(
    () => buildSegmentOptions(mappedHeaders ? applyMappedHeaders(state.segments, mappedHeaders) : state.segments),
    [state.segments, mappedHeaders],
  );

  return {
    loading: state.loading,
    error: state.error,
    options,
    refreshError,
    reload: () => setReloadToken(token => token + 1),
    refreshMapped,
  };
}

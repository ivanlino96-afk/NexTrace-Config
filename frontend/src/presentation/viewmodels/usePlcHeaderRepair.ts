import { useEffect, useRef, useState } from 'react';
import { wizardErrorAnalysisUseCase } from '../../di';
import type { PlcHeaderPreview, StationHeaderSample, ZeroDataCleanupScope } from '../../domain/entities';

export type PlcHeaderRepairTarget = ZeroDataCleanupScope | { stationOp: number; sampleId: number; dbName: string };

export function useStationHeaderSamples(stationOp: number, stationId: string, dbName: string) {
  const request = useRef<AbortController | null>(null);
  const [samples, setSamples] = useState<StationHeaderSample[] | null>(null);
  const [sampleId, select] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function scan() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setSamples(null);
    select(null);
    setError(null);
    try {
      const rows = await wizardErrorAnalysisUseCase.stationHeaderSamples(stationOp, stationId, dbName, controller.signal);
      if (!controller.signal.aborted) setSamples(rows);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Station scan failed.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return { samples, sampleId, select, loading, error, scan };
}

export function usePlcHeaderRepair(target: PlcHeaderRepairTarget, allowErrorRepair = false) {
  const request = useRef<AbortController | null>(null);
  const selectedSample = useRef('sampleId' in target ? target.sampleId : undefined);
  const [preview, setPreview] = useState<PlcHeaderPreview | null>(null);
  const [phase, setPhase] = useState<'history' | 'buffer' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function analyze(sampleId = selectedSample.current, verifyBuffer = false) {
    request.current?.abort();
    selectedSample.current = sampleId;
    const controller = new AbortController();
    request.current = controller;
    if (!verifyBuffer) setPreview(null);
    setError(null);
    setPhase(verifyBuffer ? 'buffer' : 'history');
    try {
      const result = 'sampleId' in target
        ? await wizardErrorAnalysisUseCase.previewPlcHeaderRepair(target.stationOp, sampleId ?? target.sampleId, target.dbName, controller.signal, verifyBuffer)
        : await wizardErrorAnalysisUseCase.previewZeroDataCleanup(target, controller.signal);
      if (controller.signal.aborted) return;
      if (result.recommendation !== 'clear_zero_data' && !('buffer_check' in result)) {
        throw new Error('Restart the backend to enable verification across all buffer records.');
      }
      if (verifyBuffer && (!preview || preview.recommendation !== 'repair' || result.recommendation !== 'repair'
        || result.value !== preview.value || result.station_id !== preview.station_id || result.model !== preview.model
        || result.data_function !== preview.data_function || result.pair_position !== preview.pair_position
        || result.candidates[0]?.name !== preview.candidates[0]?.name || !result.buffer_check
        || !Array.isArray(result.buffer_check.positions))) {
        setPreview(null);
        throw new Error('The PLC evidence changed. Find the original header again before verifying the buffer.');
      }
      setPreview(result);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : ('sampleId' in target ? 'PLC history could not be read.' : 'Buffer DATA could not be analyzed.'));
      }
    } finally {
      if (!controller.signal.aborted) setPhase(null);
    }
  }

  const header = preview?.recommendation === 'repair' ? preview : null;
  const check = header?.buffer_check;
  const reviewSql = preview?.recommendation === 'clear_zero_data'
    || (check ? !check.conflicts.length : allowErrorRepair && header)
    ? preview?.sql : null;
  return {
    preview, loading: phase !== null, verifying: phase === 'buffer', error, analyze, check, reviewSql,
    canVerify: !!header && !check, verify: () => analyze(selectedSample.current, true),
  };
}

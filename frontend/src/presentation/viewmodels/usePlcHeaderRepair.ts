import { useEffect, useRef, useState } from 'react';
import { wizardErrorAnalysisUseCase } from '../../di';
import type { PlcHeaderPreview, StationHeaderSample, ZeroDataCleanupScope } from '../../domain/entities';
import { buildPlcHeaderEditSql, findPlcHeaderMarker } from '../../domain/plcHeaderEdit';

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

export function usePlcHeaderRepair(target: PlcHeaderRepairTarget, allowErrorRepair = false, detectedMarker?: string) {
  const request = useRef<AbortController | null>(null);
  const selectedSample = useRef('sampleId' in target ? target.sampleId : undefined);
  const [preview, setPreview] = useState<PlcHeaderPreview | null>(null);
  const [phase, setPhase] = useState<'history' | 'buffer' | 'rename' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renameMode, setRenameMode] = useState<'suggested' | 'custom' | null>(null);
  const [customName, setCustomName] = useState('');
  const headerPreview = preview?.recommendation === 'clear_zero_data' ? null : preview;
  const sampleScope = headerPreview?.sample_scope;
  const marker = headerPreview && headerPreview.plc_element !== null
    ? sampleScope?.headers.split(',')[headerPreview.pair_position - 1] ?? detectedMarker
    : undefined;
  const canRename = allowErrorRepair && Boolean(marker && findPlcHeaderMarker(marker.trim()) === marker.trim());
  const suggestion = headerPreview?.candidates.length === 1 ? headerPreview.candidates[0] : undefined;
  const layoutSuggestion = renameMode === 'suggested' && headerPreview?.recommendation === 'layout_match';
  const canRenameBuffer = !layoutSuggestion || Boolean(sampleScope && suggestion?.mapped);
  const renameName = renameMode === 'suggested' ? suggestion?.name ?? '' : customName;

  useEffect(() => () => request.current?.abort(), []);

  async function analyze(sampleId = selectedSample.current, verifyBuffer = false) {
    request.current?.abort();
    selectedSample.current = sampleId;
    const controller = new AbortController();
    request.current = controller;
    if (!verifyBuffer) setPreview(null);
    setRenameMode(null);
    setCustomName('');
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

  async function prepareRename(scope: 'sample' | 'buffer'): Promise<string | null> {
    const sampleId = selectedSample.current;
    if (phase || !canRename || !marker || !headerPreview || !sampleId || !('sampleId' in target)) return null;
    if (scope === 'buffer' && !canRenameBuffer) return null;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setError(null);
    setPhase('rename');
    try {
      const resolvedScope = scope === 'sample' && !sampleScope
        ? await wizardErrorAnalysisUseCase.getPlcHeaderSampleScope({
          dbName: target.dbName, stationOp: target.stationOp, stationId: headerPreview.station_id, sampleId,
          pairPosition: headerPreview.pair_position, model: headerPreview.model,
          dataFunction: headerPreview.data_function, reading: headerPreview.value,
        }, controller.signal)
        : sampleScope;
      if (controller.signal.aborted) return null;
      const selected = {
        token: resolvedScope?.headers.split(',')[headerPreview.pair_position - 1] ?? marker,
        stationId: headerPreview.station_id, latestId: BigInt(resolvedScope?.latest_id ?? sampleId), records: headerPreview.records,
      };
      const sample = resolvedScope ? {
        headers: resolvedScope.headers, model: headerPreview.model, dataFunction: headerPreview.data_function,
        reading: headerPreview.value, processingError: resolvedScope.processing_error, errorMessage: resolvedScope.error_message,
      } : undefined;
      const sampleSql = buildPlcHeaderEditSql(target.dbName, target.stationOp, selected, 'header', renameName, undefined,
        { oldestId: BigInt(resolvedScope?.oldest_id ?? sampleId), sample, requireMappedNameToRequeue: true });
      if (!sampleSql) throw new Error('Enter a valid header name without commas or line breaks.');
      if (scope === 'sample') return sampleSql;

      const markers = await wizardErrorAnalysisUseCase.scanPlcHeaderMarkers(
        target.stationOp, target.dbName, controller.signal, selected.stationId,
      );
      if (controller.signal.aborted) return null;
      const match = markers.find(item => item.stationId === selected.stationId && item.token === marker.trim());
      if (!match) throw new Error('This PLC marker is no longer in the station buffer.');
      const layouts = layoutSuggestion && sampleScope ? [{
        headers: sampleScope.headers, model: headerPreview.model, data_function: headerPreview.data_function,
        latest_id: match.latestId.toString(),
      }] : undefined;
      return buildPlcHeaderEditSql(target.dbName, target.stationOp, { ...match, token: selected.token }, 'header', renameName, layouts,
        { requireMappedNameToRequeue: true });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The header repair could not be prepared.');
      return null;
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
    prepareRename, canRename, canRenameBuffer, layoutSuggestion, renameMode, setRenameMode, customName, setCustomName, renameName,
    preparingRename: phase === 'rename', sampleCount: headerPreview?.records ?? 1,
  };
}

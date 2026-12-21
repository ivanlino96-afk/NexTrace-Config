import { useEffect, useRef, useState } from 'react';
import { wizardErrorAnalysisUseCase } from '../../di';
import { buildPlcHeaderEditSql, type PlcHeaderMarker } from '../../domain/plcHeaderEdit';

export function usePlcHeaderEdit(dbName: string, stationOp: number, detectedMarker?: string) {
  const request = useRef<AbortController | null>(null);
  const [markers, setMarkers] = useState<PlcHeaderMarker[] | null>(null);
  const [selectedIndex, select] = useState(0);
  const [edit, setEdit] = useState<'header' | 'value'>('header');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [matching, setMatching] = useState(false);
  const [match, setMatch] = useState<Awaited<ReturnType<typeof wizardErrorAnalysisUseCase.findPlcHeaderMatches>> | null>(null);
  const [error, setError] = useState('');
  const selected = markers?.[selectedIndex];
  const sql = selected && input.length > 0 ? buildPlcHeaderEditSql(dbName, stationOp, selected, edit, input) : null;

  async function scan() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    setMatch(null);
    setMatching(false);
    setMarkers(null);
    setInput('');
    try {
      const matches = await wizardErrorAnalysisUseCase.scanPlcHeaderMarkers(stationOp, dbName, controller.signal);
      if (controller.signal.aborted) return;
      const preferred = matches.findIndex(match => match.token.trim().toUpperCase() === detectedMarker?.trim().toUpperCase());
      select(Math.max(0, preferred));
      setMarkers(matches);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The buffer could not be scanned.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function findMatches() {
    if (!selected) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setMatching(true);
    setMatch(null);
    setError('');
    try {
      const result = await wizardErrorAnalysisUseCase.findPlcHeaderMatches(stationOp, dbName, selected, controller.signal);
      if (!controller.signal.aborted) setMatch(result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'The header search failed.');
    } finally {
      if (!controller.signal.aborted) setMatching(false);
    }
  }

  useEffect(() => () => request.current?.abort(), []);

  return {
    markers, selectedIndex, select: (index: number) => { select(index); setInput(''); setMatch(null); setError(''); },
    edit, setEdit: (mode: 'header' | 'value') => { setEdit(mode); setInput(''); },
    input, setInput, selected, sql, loading, error, scan, matching, match, findMatches,
  };
}

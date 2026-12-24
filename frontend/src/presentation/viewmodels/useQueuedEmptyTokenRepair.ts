import { useEffect, useRef, useState } from 'react';
import { wizardErrorAnalysisUseCase } from '../../di';
import type { QueuedEmptyTokenRepairPreview } from '../../domain/entities';

type RepairState =
  | { status: 'idle' | 'applying' }
  | { status: 'scanning'; scanned: number }
  | { status: 'ready'; preview: QueuedEmptyTokenRepairPreview }
  | { status: 'applied'; records: number }
  | { status: 'error'; message: string };

export function useQueuedEmptyTokenRepair(stationOp: number, dbName: string) {
  const [state, setState] = useState<RepairState>({ status: 'idle' });
  const scan = useRef<AbortController | null>(null);

  useEffect(() => () => scan.current?.abort(), []);

  const analyze = async () => {
    if (scan.current || state.status === 'applying') return;
    const request = new AbortController();
    scan.current = request;
    setState({ status: 'scanning', scanned: 0 });
    try {
      const preview = await wizardErrorAnalysisUseCase.previewQueuedEmptyTokenRepair(
        stationOp, dbName, request.signal, scanned => setState({ status: 'scanning', scanned }),
      );
      if (!request.signal.aborted) setState({ status: 'ready', preview });
    } catch (error: unknown) {
      if (!request.signal.aborted) {
        setState({ status: 'error', message: error instanceof Error ? error.message : 'Analysis failed.' });
      }
    } finally {
      scan.current = null;
    }
  };

  const apply = async (sql: string) => {
    setState({ status: 'applying' });
    try {
      const records = await wizardErrorAnalysisUseCase.runQueuedEmptyTokenRepair(sql);
      setState({ status: 'applied', records });
    } catch (error: unknown) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Cleanup failed.' });
    }
  };

  return { state, analyze, apply };
}

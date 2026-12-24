import { useEffect, useRef, useState } from 'react';
import { wizardErrorAnalysisUseCase } from '../../di';
import type { EmptyHeaderBufferPreview, EmptyHeaderBufferScope } from '../../domain/entities';

type Result =
  | { status: 'idle' }
  | { status: 'scanning'; scanned: number }
  | { status: 'ready'; preview: EmptyHeaderBufferPreview }
  | { status: 'applied' }
  | { status: 'error'; message: string };

export function useOtherBufferHeaderRepair(stationOp: number, dbName: string, scope: EmptyHeaderBufferScope) {
  const [result, setResult] = useState<Result>({ status: 'idle' });
  const scan = useRef<AbortController | null>(null);

  useEffect(() => () => scan.current?.abort(), []);

  const analyze = async () => {
    if (scan.current) return;
    const request = new AbortController();
    scan.current = request;
    setResult({ status: 'scanning', scanned: 0 });
    try {
      const preview = await wizardErrorAnalysisUseCase.scanEmptyHeaderBuffer(
        stationOp, dbName, scope, request.signal, scanned => setResult({ status: 'scanning', scanned }),
      );
      if (!request.signal.aborted) setResult({ status: 'ready', preview });
    } catch (error: unknown) {
      if (!request.signal.aborted) {
        setResult({ status: 'error', message: error instanceof Error ? error.message : 'Buffer analysis failed.' });
      }
    } finally {
      scan.current = null;
    }
  };

  return { result, analyze, applied: () => setResult({ status: 'applied' }) };
}

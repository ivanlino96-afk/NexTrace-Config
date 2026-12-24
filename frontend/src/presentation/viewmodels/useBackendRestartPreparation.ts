import { useEffect, useRef, useState } from 'react';
import { prepareBackendRestartUseCase } from '../../di';
import type { ActiveDrain } from '../../domain/entities';

export function useBackendRestartPreparation() {
  const request = useRef<AbortController | null>(null);
  const [review, setReview] = useState<ActiveDrain[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => request.current?.abort(), []);

  async function check(confirmed?: ActiveDrain[]) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setPrepared(false);
    setError('');
    try {
      const active = await prepareBackendRestartUseCase.execute(controller.signal);
      if (controller.signal.aborted) return;
      const reviewed = new Set(confirmed?.map(drain => drain.run_id));
      if (confirmed && active.every(drain => reviewed.has(drain.run_id))) {
        setReview(null);
        setPrepared(true);
      } else {
        setReview(active);
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : 'No se pudieron verificar los drenados activos.');
      }
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  return { review, checking, prepared, error, check, close: () => { setReview(null); setError(''); } };
}

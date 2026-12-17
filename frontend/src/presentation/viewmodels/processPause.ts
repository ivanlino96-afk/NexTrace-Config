import { processPauseUseCase } from '../../di';

export function createAnalysisPause(signal: AbortSignal) {
  let release: (() => void) | undefined;
  let waiting: Promise<void> | undefined;
  const resume = () => {
    release?.();
    release = undefined;
    waiting = undefined;
  };
  signal.addEventListener('abort', resume, { once: true });
  return {
    setPaused: async (paused: boolean) => {
      signal.throwIfAborted();
      if (paused) waiting ??= new Promise<void>(resolve => { release = resolve; });
      else resume();
    },
    checkpoint: async () => {
      while (waiting) await waiting;
      signal.throwIfAborted();
    },
  };
}

export function bindRemotePause(signal: AbortSignal, runId: string) {
  const request = (paused: boolean) => processPauseUseCase.setAuditProcessPaused(runId, paused);
  let paused = false;
  const release = () => {
    if (!paused) return;
    paused = false;
    void request(false).catch(() => {});
  };
  signal.addEventListener('abort', release, { once: true });
  return {
    release,
    setPaused: async (next: boolean) => {
      signal.throwIfAborted();
      await request(next);
      paused = next;
      if (signal.aborted) release();
    },
  };
}


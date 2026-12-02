import { useEffect, useRef, useState } from 'react';
import { getParseJobProgressUseCase } from '../../di';
import type { ParseJobProgress } from '../../domain/entities';

interface ProgressReading {
  database: string;
  progress: ParseJobProgress | null;
  error: string | null;
}

const POLL_MS = 3_000;

export function useParseJobProgress(dbName: string, enabled: boolean, onHistoryChanged: () => Promise<boolean>) {
  const [reading, setReading] = useState<ProgressReading | null>(null);
  const onHistoryChangedRef = useRef(onHistoryChanged);

  useEffect(() => {
    onHistoryChangedRef.current = onHistoryChanged;
  }, [onHistoryChanged]);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    let latestHistoryId: number | null | undefined;
    let timer: number | undefined;
    let pending = false;

    const read = async () => {
      window.clearTimeout(timer);
      if (controller.signal.aborted || pending || document.hidden) return;

      pending = true;
      try {
        const progress = await getParseJobProgressUseCase.execute(dbName, controller.signal);
        if (controller.signal.aborted) return;

        setReading({ database: dbName, progress, error: null });
        if (latestHistoryId !== progress.latest_history_id && await onHistoryChangedRef.current()) {
          latestHistoryId = progress.latest_history_id;
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setReading({
            database: dbName,
            progress: null,
            error: error instanceof Error ? error.message : 'Lectura no disponible.',
          });
        }
      } finally {
        pending = false;
        if (!controller.signal.aborted && !document.hidden) timer = window.setTimeout(read, POLL_MS);
      }
    };

    void read();
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', read);
      setReading(null);
    };
  }, [dbName, enabled]);

  return enabled && reading?.database === dbName ? reading : null;
}

import { useEffect, useRef, useState } from 'react';
import { getFixRecommendationUseCase, getFixAdvisorStatusUseCase } from '../../di';
import { FixRecommendation } from '../../domain/entities';

interface UseFixAdvisorParams {
  open: boolean;
  fetchRecommendation: boolean;
  code: number | null;
  variant: string | null;
  stationOp: number;
  rawContext?: string;
  dbName?: string;
}

export interface ChatTurn {
  question: string;
  answer: string | null;
}

export function useFixAdvisorViewModel({ open, fetchRecommendation, code, variant, stationOp, rawContext = '', dbName }: UseFixAdvisorParams): {
  recommendation: FixRecommendation | null;
  loading: boolean;
  llmAvailable: boolean | null;
  chatTurns: ChatTurn[];
  chatLoading: boolean;
  askQuestion: (question: string) => void;
} {
  const [recommendation, setRecommendation] = useState<FixRecommendation | null>(null);
  const [loading, setLoading] = useState(false);
  const [llmAvailable, setLlmAvailable] = useState<boolean | null>(null);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const cacheRef = useRef<Map<string, FixRecommendation>>(new Map());
  const abortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const statusFetchedRef = useRef(false);

  useEffect(() => {
    if (!open || statusFetchedRef.current) return;
    statusFetchedRef.current = true;
    const ctrl = new AbortController();
    getFixAdvisorStatusUseCase
      .execute(ctrl.signal)
      .then((status) => setLlmAvailable(status.llmAvailable))
      .catch(() => { statusFetchedRef.current = false; });
    return () => ctrl.abort();
  }, [open]);

  useEffect(() => {
    abortRef.current?.abort();

    if (!fetchRecommendation || code === null) {
      setRecommendation(null);
      setLoading(false);
      return;
    }

    const key = `${code}:${variant ?? ''}`;
    const cached = cacheRef.current.get(key);
    if (cached) {
      setRecommendation(cached);
      setLoading(false);
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setRecommendation(null);

    getFixRecommendationUseCase
      .execute({ code, variant, stationOp, rawContext, dbName }, ctrl.signal)
      .then((rec) => {
        cacheRef.current.set(key, rec);
        setRecommendation(rec);
      })
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
      })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [code, variant, stationOp, rawContext, dbName, fetchRecommendation]);

  const askQuestion = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;
    chatAbortRef.current?.abort();
    const ctrl = new AbortController();
    chatAbortRef.current = ctrl;
    setChatTurns((prev) => [...prev, { question: trimmed, answer: null }]);
    setChatLoading(true);
    getFixRecommendationUseCase
      .execute({ code: code ?? 0, variant, stationOp, rawContext: trimmed, dbName }, ctrl.signal)
      .then((rec) => {
        setChatTurns((prev) => {
          const next = [...prev];
          next[next.length - 1] = { question: trimmed, answer: rec.summary };
          return next;
        });
      })
      .catch((err: unknown) => {
        if ((err as Error).name === 'AbortError') return;
        setChatTurns((prev) => {
          const next = [...prev];
          next[next.length - 1] = { question: trimmed, answer: null };
          return next;
        });
      })
      .finally(() => setChatLoading(false));
  };

  return { recommendation, loading, llmAvailable, chatTurns, chatLoading, askQuestion };
}

import { type RefObject, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Send, AlertTriangle, X } from 'lucide-react';
import { useFixAdvisorViewModel } from '../viewmodels/useFixAdvisorViewModel';
import { SqlBox } from '../views/TraceAuditView';

interface FixAdvisorAgentProps {
  open: boolean;
  showRecommendation: boolean;
  code: number | null;
  variant: string | null;
  stationOp: number;
  onExecSuggestedSql: (key: string, sql: string, onDone: () => void) => void;
  execLoading: Record<string, boolean>;
  abortMapRef: RefObject<Map<string, AbortController>>;
}

export default function FixAdvisorAgent({
  open,
  showRecommendation,
  code,
  variant,
  stationOp,
  onExecSuggestedSql,
  execLoading,
  abortMapRef,
}: FixAdvisorAgentProps) {
  const [question, setQuestion] = useState('');
  const [bubbleOpen, setBubbleOpen] = useState(true);
  const { recommendation, loading, llmAvailable, chatTurns, chatLoading, askQuestion } = useFixAdvisorViewModel({
    open,
    fetchRecommendation: showRecommendation,
    code,
    variant,
    stationOp,
  });

  useEffect(() => {
    if (open) setBubbleOpen(true);
  }, [open]);

  const handleSend = () => {
    if (!question.trim() || chatLoading) return;
    askQuestion(question);
    setQuestion('');
  };

  return (
    <div className="fixed bottom-6 right-24 z-60 flex flex-col items-end pointer-events-none">
      <AnimatePresence>
        {open && (
          <motion.div
            key="fix-advisor-mascot"
            initial={{ y: 180, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 180, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 24 }}
            className="flex flex-col items-end pointer-events-auto"
          >
            <AnimatePresence>
            {bubbleOpen && (
            <motion.div
              key="fix-advisor-bubble"
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              className="relative mb-2 w-75 max-w-[80vw] rounded-2xl rounded-br-sm border border-amber-200 dark:border-amber-900/40 bg-amber-50/95 dark:bg-amber-950/90 p-3.5 shadow-xl backdrop-blur-sm"
            >
              <div className="flex items-center justify-between gap-1.5 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <p className="text-[11px] font-black uppercase tracking-wide text-amber-700 dark:text-amber-400">Fix Advisor</p>
                </div>
                <button
                  type="button"
                  onClick={() => setBubbleOpen(false)}
                  className="shrink-0 rounded-full p-0.5 text-amber-500 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 transition-colors"
                  title="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="max-h-[40vh] overflow-y-auto space-y-2.5 pr-0.5">
                <p className="text-[12px] text-neutral-700 dark:text-neutral-200 leading-relaxed">
                  Hola, Soy tu agente experto en NexTrace y te ayudaré en cualquier duda relacionado a NexTrace.
                </p>

                {llmAvailable === false && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 font-semibold flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Falta configurar la API para habilitar respuestas con IA.</span>
                  </p>
                )}

                {showRecommendation && (
                  <>
                    {loading && (
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400 italic">Thinking about this one…</p>
                    )}

                    {!loading && recommendation && (
                      <div className="space-y-2.5 border-t border-amber-200/60 dark:border-amber-900/30 pt-2.5">
                        <p className="text-[12px] text-neutral-700 dark:text-neutral-200 leading-relaxed">{recommendation.summary}</p>

                        {recommendation.steps.length > 0 && (
                          <ol className="space-y-1">
                            {recommendation.steps.map((s, i) => (
                              <li key={i} className="text-[11px] text-neutral-600 dark:text-neutral-300 flex gap-1.5">
                                <span className="font-bold text-amber-600 dark:text-amber-500 shrink-0">{i + 1}.</span>
                                <span>{s}</span>
                              </li>
                            ))}
                          </ol>
                        )}

                        {recommendation.suggestedSql && (
                          <SqlBox
                            sql={recommendation.suggestedSql}
                            label="Suggested fix (reset)"
                            loading={!!execLoading['fix_advisor_reset']}
                            done={false}
                            onExec={() => onExecSuggestedSql('fix_advisor_reset', recommendation.suggestedSql as string, () => {})}
                            onStop={() => abortMapRef.current?.get('fix_advisor_reset')?.abort()}
                          />
                        )}

                        <p className="text-[10px] text-neutral-400 dark:text-neutral-500">
                          {recommendation.confidenceSource === 'catalog' && 'Based on the fix catalog.'}
                          {recommendation.confidenceSource === 'llm' && 'AI-assisted suggestion — review before applying.'}
                          {recommendation.confidenceSource === 'unavailable' && 'Catalog unavailable — showing fallback guidance only.'}
                        </p>
                      </div>
                    )}
                  </>
                )}

                {chatTurns.length > 0 && (
                  <div className="space-y-2 border-t border-amber-200/60 dark:border-amber-900/30 pt-2.5">
                    {chatTurns.map((turn, i) => (
                      <div key={i} className="space-y-1">
                        <p className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">{turn.question}</p>
                        {turn.answer === null ? (
                          <p className="text-[11px] text-neutral-400 italic">Pensando…</p>
                        ) : (
                          <p className="text-[12px] text-neutral-700 dark:text-neutral-200 leading-relaxed">{turn.answer}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex items-center gap-1.5 border-t border-amber-200/60 dark:border-amber-900/30 pt-2.5">
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSend();
                  }}
                  placeholder="Escribe tu pregunta…"
                  className="flex-1 min-w-0 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-white/70 dark:bg-neutral-900/60 px-2.5 py-1.5 text-[12px] text-neutral-700 dark:text-neutral-200 placeholder:text-neutral-400 outline-none focus:ring-1 focus:ring-amber-400"
                />
                <button
                  onClick={handleSend}
                  disabled={!question.trim() || chatLoading}
                  className="shrink-0 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed text-white p-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="absolute -bottom-2 right-6 w-4 h-4 bg-amber-50/95 dark:bg-amber-950/90 border-r border-b border-amber-200 dark:border-amber-900/40 rotate-45" />
            </motion.div>
            )}
            </AnimatePresence>

            <button
              type="button"
              onClick={() => setBubbleOpen((o) => !o)}
              className="pointer-events-auto"
              title={bubbleOpen ? 'Hide Fix Advisor' : 'Show Fix Advisor'}
            >
              <MascotSvg thinking={loading || chatLoading} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MascotSvg({ thinking }: { thinking: boolean }) {
  return (
    <motion.svg
      width="56"
      height="56"
      viewBox="0 0 64 64"
      className="shrink-0 drop-shadow-lg"
      animate={{ y: [0, -4, 0] }}
      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
    >
      <path
        d="M32 6 C46 6 54 16 54 30 C54 42 54 48 50 50 C47 52 45 47 42 50 C39 53 36 48 32 51 C28 48 25 53 22 50 C19 47 17 52 14 50 C10 48 10 42 10 30 C10 16 18 6 32 6 Z"
        fill="#DC0202"
      />
      <circle cx="24" cy="29" r="2.1" fill="#FFFFFF" />
      <circle cx="40" cy="29" r="2.1" fill="#FFFFFF" />
      {!thinking && (
        <path d="M27 37 Q32 41 37 37" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      )}
      {thinking && (
        <circle cx="32" cy="38" r="2" fill="#FFFFFF" />
      )}
    </motion.svg>
  );
}

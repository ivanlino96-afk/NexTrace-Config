import { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { useBackendRestartPreparation } from '../viewmodels/useBackendRestartPreparation';

const buttonClass = 'inline-flex items-center gap-2 rounded-xl bg-[#0B192C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#15253F] disabled:opacity-50';

export default function BackendRestartPreparation() {
  const { review, checking, prepared, error, check, close } = useBackendRestartPreparation();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  useEffect(() => {
    if (review && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [review]);

  return (
    <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">Reiniciar backend</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">Verifica los drenados antes de un reinicio manual.</p>
        </div>
        <button type="button" className={buttonClass} disabled={checking} onClick={() => void check()}>
          <RotateCw className={`h-4 w-4 ${checking && !review ? 'animate-spin' : ''}`} />
          {checking && !review ? 'Verificando…' : 'Preparar reinicio'}
        </button>
      </div>
      {prepared && <p role="status" className="text-xs text-slate-700 dark:text-slate-300">Preparación confirmada. El backend sigue en ejecución.</p>}
      {error && !review && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      <AnimatePresence>
        {review && (
          <motion.dialog ref={dialog} aria-labelledby={title} initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
            onCancel={event => { event.preventDefault(); if (!checking) close(); }}
            className="m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 text-slate-800 shadow-2xl backdrop:bg-slate-950/60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
            <h3 id={title} className="text-sm font-bold">Preparar reinicio del backend</h3>
            {review.length > 0 ? (
              <>
                <p className="flex items-start gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Un reinicio interrumpiría {review.length === 1 ? 'este drenado' : 'estos drenados'}.
                </p>
                <ul className="max-h-36 list-disc space-y-1 overflow-auto pl-5 text-xs">
                  {review.map(drain => <li key={drain.run_id}>{drain.db_name} · OP {drain.station_op}{drain.queued ? ' · En cola' : ' · Activo'}</li>)}
                </ul>
              </>
            ) : <p className="text-xs">No hay drenados activos.</p>}
            <p className="text-xs text-slate-600 dark:text-slate-400">La confirmación solo prepara el reinicio manual.</p>
            {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" autoFocus disabled={checking} onClick={close}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold dark:border-slate-700">
                Cancelar
              </button>
              <button type="button" className={buttonClass} disabled={checking} onClick={() => void check(review)}>
                {checking ? 'Verificando…' : 'Confirmar preparación'}
              </button>
            </div>
          </motion.dialog>
        )}
      </AnimatePresence>
    </section>
  );
}

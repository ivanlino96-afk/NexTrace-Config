import { Activity } from 'lucide-react';
import type { ParseJobProgress } from '../../domain/entities';

interface Props {
  progress: ParseJobProgress | null;
  error: string | null;
}

const NUMBER = new Intl.NumberFormat('es-MX');

export default function ParseJobProgressPanel({ progress, error }: Props) {
  const counts = progress?.counts;
  const status = progress ? progress.running ? 'En ejecución' : progress.job_enabled ? 'En espera' : 'Deshabilitado' : null;
  const message = error ?? (!progress ? 'Consultando SQL Server Agent…'
    : !progress.tracking_enabled ? 'Activa la captura de avance en esta base para ver los conteos.'
    : !progress.running && !progress.job_enabled ? 'Los conteos se guardarán cuando el job vuelva a ejecutarse.'
    : !progress.running ? 'Los totales del último lote están en el historial.'
    : !counts ? 'Esperando que el paso Parse seleccione su lote.' : null);

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900" aria-label="Avance de Parse Results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-neutral-100">
          <Activity className="h-4 w-4 text-sky-600" aria-hidden="true" />
          Avance del paso Parse
        </h3>
        {status && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${progress?.running ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>{status}</span>}
      </div>
      {counts && (
        <div className="mt-3">
          <dl className="grid grid-cols-3 gap-3">
            <div><dt className="text-xs text-neutral-600 dark:text-neutral-400">Procesados</dt><dd className="text-xl font-bold tabular-nums">{NUMBER.format(counts.processed_count)}</dd></div>
            <div><dt className="text-xs text-neutral-600 dark:text-neutral-400">Con error</dt><dd className={`text-xl font-bold tabular-nums ${counts.error_count > 0 ? 'text-rose-700 dark:text-rose-300' : ''}`}>{NUMBER.format(counts.error_count)}</dd></div>
            <div><dt className="text-xs text-neutral-600 dark:text-neutral-400">Pendientes del lote</dt><dd className="text-xl font-bold tabular-nums">{NUMBER.format(counts.pending_count)}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-neutral-600 dark:text-neutral-400">Los procesados incluyen los registros con error.</p>
        </div>
      )}
      {message && <p className="mt-2 text-xs text-neutral-600 dark:text-neutral-400" role="status">{message}</p>}
    </section>
  );
}

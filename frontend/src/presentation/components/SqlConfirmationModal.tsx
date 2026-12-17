import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Database, Loader2, Sparkles } from 'lucide-react';

interface Props {
  preview: ReactNode;
  elevated?: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export default function SqlConfirmationModal({ preview, elevated, onCancel, onConfirm }: Props) {
  const [committing, setCommitting] = useState(false);
  const committingRef = useRef(false);

  async function commit() {
    if (committingRef.current) return;
    committingRef.current = true;
    setCommitting(true);
    try {
      await onConfirm();
    } finally {
      committingRef.current = false;
      setCommitting(false);
    }
  }

  return (
    <div className={`fixed inset-0 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-fade-in ${elevated ? 'z-[9200]' : 'z-50'}`}>
      <section role="dialog" aria-modal="true" aria-labelledby="sql-confirmation-title"
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl animate-scale-in">
        <header className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/50 p-6">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-50">
            <Database className="h-5 w-5 text-sky-600" aria-hidden="true" />
          </div>
          <div>
            <h3 id="sql-confirmation-title" className="text-sm font-black uppercase tracking-wide text-slate-800">
              Confirm Database Transaction
            </h3>
            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Target Server: NexTrace CD6 SQL Engine
            </p>
          </div>
        </header>

        <div className="space-y-4 p-6">
          <p className="text-xs leading-relaxed text-slate-500">
            The configurator is about to execute the following transaction query on the database catalog. Please review the SQL structure before committing:
          </p>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              </div>
              <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">SQL · Preview</span>
            </div>
            <div className="custom-scrollbar max-h-60 select-text overflow-x-auto p-4 font-mono text-[11px] leading-relaxed">
              {preview}
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <p role="status" className="sr-only">{committing ? 'Waiting for SQL Server to finish the transaction.' : ''}</p>
          <button type="button" disabled={committing}
            onClick={() => { if (!committingRef.current) onCancel(); }}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-xs transition-all enabled:hover:border-slate-800 enabled:hover:text-slate-900 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-50">
            Abort Transaction
          </button>
          <button type="button" disabled={committing} aria-busy={committing} onClick={commit}
            className="flex min-w-36 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-bold text-white shadow-md transition-all enabled:hover:bg-sky-700 enabled:active:scale-95 disabled:cursor-wait">
            {committing ? (
              <>Committing… <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /></>
            ) : (
              <>Confirm &amp; Commit <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /></>
            )}
          </button>
        </footer>
      </section>
    </div>
  );
}

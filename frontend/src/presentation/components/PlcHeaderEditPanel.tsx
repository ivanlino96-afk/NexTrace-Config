import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Pencil, Search } from 'lucide-react';
import { usePlcHeaderEdit } from '../viewmodels/usePlcHeaderEdit';

interface PlcHeaderEditPanelProps {
  stationOp: number;
  dbName: string;
  detectedMarker?: string;
  applying: boolean;
  onReview: (sql: string) => void;
}

const fieldClass = 'min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-neutral-700 dark:bg-neutral-900';
const buttonClass = 'inline-flex items-center gap-2 rounded-xl bg-[#0B192C] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#15253F] disabled:opacity-50';

export default function PlcHeaderEditPanel({ stationOp, dbName, detectedMarker, applying, onReview }: PlcHeaderEditPanelProps) {
  const { markers, selectedIndex, select, edit, setEdit, input, setInput, selected, sql, loading, error, scan, matching, match, findMatches } =
    usePlcHeaderEdit(dbName, stationOp, detectedMarker);
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-slate-300">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-bold text-slate-800 dark:text-neutral-100">Edit PLC header or value</h3>
        <button type="button" className={buttonClass} disabled={loading || matching || applying} onClick={() => void scan()}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {loading ? 'Scanning buffer…' : 'Find PLC header markers'}
        </button>
      </div>
      {error && <p role="alert" className="text-rose-600 dark:text-rose-400">{error}</p>}
      {markers?.length === 0 && <p role="status">No matching PLC header markers in the buffer.</p>}
      <AnimatePresence>
        {selected && (
          <motion.form
            key="edit-plc-marker" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
            className="space-y-2"
            onSubmit={event => { event.preventDefault(); if (sql && !matching && !applying) onReview(sql); }}
          >
            <fieldset disabled={matching || applying} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <label className="flex min-w-0 flex-col gap-1">
                PLC marker
                <select className={fieldClass} value={selectedIndex} onChange={event => select(Number(event.target.value))}>
                  {markers?.map((marker, index) => (
                    <option key={JSON.stringify([marker.stationId, marker.token])} value={index}>
                      {marker.token.trim()} · {marker.stationId} · {marker.records.toLocaleString()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                Edit
                <select className={fieldClass} value={edit} onChange={event => setEdit(event.target.value === 'header' ? 'header' : 'value')}>
                  <option value="header">Header name</option>
                  <option value="value">DATA value</option>
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                {edit === 'header' ? 'New header name' : 'New value for all matching records'}
                <input className={fieldClass} value={input} maxLength={edit === 'header' ? 128 : undefined}
                  onChange={event => setInput(event.target.value)} required />
              </label>
            </fieldset>
            <p>
              {selected.records.toLocaleString()} records with this marker in OP {stationOp}, including pending records.
              {edit === 'header' && ' Rows already containing the new header are skipped.'}
            </p>
            {input && !sql && <p role="alert" className="text-rose-600 dark:text-rose-400">Enter a valid DATA token without commas or line breaks.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonClass} disabled={matching || applying} onClick={() => void findMatches()}>
                {matching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {matching ? 'Comparing headers across the buffer…' : 'Find header in all buffer DATA'}
              </button>
              <button type="submit" className={buttonClass} disabled={!sql || matching || applying}>
                <Pencil className="h-4 w-4" /> Review PLC edit
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {match && (
          <motion.div key="buffer-header-matches" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
            className="space-y-2 border-t border-slate-200 pt-3 dark:border-neutral-700">
            <p role="status">
              {match.scanned.toLocaleString()} buffer records compared · {match.marked.toLocaleString()} with the selected marker.
              {match.unresolved > 0 && ` ${match.unresolved.toLocaleString()} have no repair available from this scan.`}
            </p>
            {match.candidates.length === 0 && <p>No named fields matched this structure in the buffer.</p>}
            {match.candidates.map(candidate => (
              <div key={candidate.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-neutral-800">
                <div className="space-y-1">
                  <p className="font-bold text-slate-900 dark:text-neutral-100">{candidate.name}</p>
                  <p>{candidate.references.toLocaleString()} reference records · {candidate.samePosition.toLocaleString()} at the same pair position.</p>
                  {!candidate.mapped && <p>Header missing from the station mapping.</p>}
                  {candidate.mapped && candidate.records === 0 && (
                    <p>{candidate.samePosition === 0 ? 'Reference name appears at a different pair position.' : 'Conflicting names in matching layouts.'}</p>
                  )}
                  {candidate.records > 0 && (
                    <p>
                      {candidate.records.toLocaleString()} eligible · {candidate.pending.toLocaleString()} pending · {candidate.requeue.toLocaleString()} to requeue
                      {' · '}{(candidate.records - candidate.pending - candidate.requeue).toLocaleString()} retain their processing state
                    </p>
                  )}
                  {candidate.possible > 0 && (
                    <p className="text-amber-700 dark:text-amber-300">
                      Possible match for {candidate.possible.toLocaleString()} records. The reference has an extra field. Verify this name before applying.
                    </p>
                  )}
                </div>
                {candidate.sql && (
                  <button type="button" className={buttonClass} disabled={applying} onClick={() => { if (candidate.sql) onReview(candidate.sql); }}>
                    {candidate.possible > 0 ? 'Review chosen header' : 'Review bulk repair'}
                  </button>
                )}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

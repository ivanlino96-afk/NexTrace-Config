import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Search } from 'lucide-react';
import { useStationHeaderSamples } from '../viewmodels/usePlcHeaderRepair';
import PlcHeaderRepair from './PlcHeaderRepair';

interface StationHeaderSearchProps {
  stationOp: number;
  stationId: string;
  dbName: string;
  applying: boolean;
  onReview: (sql: string) => void;
}

export default function StationHeaderSearch({ stationOp, stationId, dbName, applying, onReview }: StationHeaderSearchProps) {
  const { samples, sampleId, select, loading, error, scan } = useStationHeaderSamples(stationOp, stationId, dbName);
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 py-3 text-xs dark:border-neutral-700">
      <div className="flex flex-wrap items-center gap-3 px-4">
        <button type="button" disabled={loading || applying} onClick={() => void scan()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0B192C] px-3 py-2 font-bold text-white disabled:opacity-50">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {loading ? 'Scanning buffer…' : 'Find unnamed headers'}
        </button>
        <span>{stationId} · All processing states, including 0</span>
        {error && <span role="alert" className="text-rose-600">{error}</span>}
        {samples?.length === 0 && <span role="status">No single unnamed header with a reading found.</span>}
        {samples && samples.length > 0 && (
          <select aria-label="Choose a buffer sample" value={sampleId ?? ''} disabled={applying}
            className="max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:bg-neutral-900"
            onChange={event => select(Number(event.target.value))}>
            <option value="" disabled>Choose a buffer sample</option>
            {samples.map(group => (
              <option key={group.sample_id} value={group.sample_id}>
                Pair {group.pair_position} · {JSON.stringify(group.value)} · {group.records.toLocaleString()} · ID {group.sample_id}
              </option>
            ))}
          </select>
        )}
      </div>
      <AnimatePresence mode="wait">
        {sampleId !== null && (
          <motion.div key={sampleId} initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}>
            <PlcHeaderRepair target={{ stationOp, sampleId, dbName }} applying={applying} onReview={onReview} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

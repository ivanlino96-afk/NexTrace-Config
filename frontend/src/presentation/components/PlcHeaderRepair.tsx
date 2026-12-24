import { AnimatePresence, motion } from 'motion/react';
import { Database, Eraser, History, Loader2, Pencil, Search } from 'lucide-react';
import { usePlcHeaderRepair, type PlcHeaderRepairTarget } from '../viewmodels/usePlcHeaderRepair';

interface PlcHeaderRepairProps {
  target: PlcHeaderRepairTarget;
  applying: boolean;
  onReview: (sql: string) => void;
  guided?: boolean;
  detectedMarker?: string;
}

const buttonClass = 'inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-white transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50';

function recordedTime(value: string) {
  return value.replace('T', ' ').slice(0, 19);
}

export default function PlcHeaderRepair({ target, applying, onReview, guided = false, detectedMarker }: PlcHeaderRepairProps) {
  const {
    preview, loading, verifying, error, analyze, check, canVerify, verify, reviewSql: sql,
    prepareRename, canRename, canRenameBuffer, layoutSuggestion, renameMode, setRenameMode, customName, setCustomName, renameName, preparingRename, sampleCount,
  } = usePlcHeaderRepair(target, guided, detectedMarker);
  const confirmedHeader = preview?.recommendation === 'repair' ? preview.candidates[0]?.name : undefined;
  const suggestedHeader = preview && preview.recommendation !== 'clear_zero_data' && preview.candidates.length === 1
    ? preview.candidates[0] : undefined;
  const zeroDataCleanup = preview?.recommendation === 'clear_zero_data' ? preview : null;
  const zeroDataCandidate = !('sampleId' in target);
  const bulkCleanup = zeroDataCandidate && !target.selection;
  const analysisLabel = 'sampleId' in target
    ? 'Find PLC header'
    : target.selection ? `Check zero-only DATA · ${target.selection.stationId}` : 'Check buffer for zero-only DATA';
  const AnalysisIcon = bulkCleanup ? Search : zeroDataCandidate ? Eraser : History;
  const Evidence = guided ? 'details' : 'div';
  const evidenceMessage = preview?.recommendation === 'no_match'
    ? 'No matching header found in PLC history, processed records or the station buffer.'
    : preview?.recommendation === 'ambiguous'
      ? 'Multiple names match the evidence. Verify the header in the PLC configuration before repairing.'
      : preview?.recommendation === 'mapping_review'
        ? suggestedHeader?.mapped === false ? 'This header is missing from the station mapping. Renaming will keep the current error status.'
          : 'Review the mapping before applying the suggested name.'
        : preview?.recommendation === 'buffer_match' ? 'Match found in the station buffer. Verify the name in the PLC configuration.'
          : preview?.recommendation === 'layout_match'
            ? 'Processed records from this station, model and function have this header in the same DATA layout.'
            : null;
  const searchingHistory = loading && !verifying && !preparingRename;

  async function reviewRename(scope: 'sample' | 'buffer') {
    const repairSql = await prepareRename(scope);
    if (repairSql) onReview(repairSql);
  }

  return (
    <div className="space-y-2 px-4 pb-3">
      {(!guided || !confirmedHeader) && (
        <button
          type="button" onClick={() => void analyze()} disabled={loading || applying}
          className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F]`}
        >
          {searchingHistory ? <Loader2 className="h-4 w-4 animate-spin" /> : <AnalysisIcon className="h-4 w-4" />}
          {searchingHistory ? (zeroDataCandidate ? 'Checking DATA…' : 'Checking PLC history…') : analysisLabel}
        </button>
      )}
      <AnimatePresence mode="wait">
        {(preview || error) && (
          <motion.div
            key={error ? 'error' : 'preview'} role="status"
            initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}
            className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300"
          >
            {error && <p className="text-rose-600 dark:text-rose-400">{error}</p>}
            {zeroDataCleanup && (
              <p>
                {zeroDataCleanup.records > 0
                  ? `${zeroDataCleanup.records.toLocaleString()} records with two unnamed fields and no readings beyond zeros.`
                  : 'No matching DATA found.'}
                {zeroDataCleanup.records > 0 && (bulkCleanup
                  ? ' Clear DATA and requeue error 12. Other processing states are preserved.'
                  : ' Clear DATA and queue these records for parsing.')}
              </p>
            )}
            {preview && preview.recommendation !== 'clear_zero_data' && (
              <>
                {guided && suggestedHeader && (
                  <p className="break-words text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {confirmedHeader ? 'Original header' : 'Suggested header'} · {suggestedHeader.name}
                  </p>
                )}
                {evidenceMessage && <p className="font-semibold">{evidenceMessage}</p>}
                {canRename && (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-neutral-800">
                    <div className="flex flex-wrap gap-2">
                      {suggestedHeader && (
                        <button type="button" aria-pressed={renameMode === 'suggested'} disabled={loading || applying}
                          className={`${buttonClass} bg-sky-600 hover:bg-sky-700 aria-pressed:ring-2 aria-pressed:ring-sky-300`} onClick={() => setRenameMode('suggested')}>
                          Repair with suggestion
                        </button>
                      )}
                      <button type="button" aria-pressed={renameMode === 'custom'} disabled={loading || applying}
                        className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F] aria-pressed:ring-2 aria-pressed:ring-sky-300`} onClick={() => setRenameMode('custom')}>
                        <Pencil className="h-4 w-4" /> Enter a new name
                      </button>
                    </div>
                    <AnimatePresence>
                      {renameMode && (
                        <motion.div key="header-rename-scope" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -15 }} className="space-y-2">
                          {renameMode === 'custom' && (
                            <label className="flex max-w-sm flex-col gap-1 font-semibold">
                              New header name
                              <input value={customName} onChange={event => setCustomName(event.target.value)} maxLength={128}
                                disabled={loading || applying}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-neutral-700 dark:bg-neutral-900" />
                            </label>
                          )}
                          <p className="font-semibold">Where should {renameName.trim() || 'the new name'} be applied?</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F]`}
                              disabled={!renameName.trim() || loading || applying} onClick={() => void reviewRename('sample')}>
                              Sample records · {sampleCount.toLocaleString()}
                            </button>
                            {canRenameBuffer && (
                              <button type="button" className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F]`}
                                disabled={!renameName.trim() || loading || applying} onClick={() => void reviewRename('buffer')}>
                                {layoutSuggestion ? 'Matching DATA layout in buffer' : 'Entire station buffer'}
                              </button>
                            )}
                          </div>
                          <p>{preparingRename ? 'Preparing SQL review…' : `${preview.station_id} · Only the selected PLC marker is renamed. Readings are kept.`}</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
                <Evidence className="space-y-1.5">
                  {guided && <summary className="cursor-pointer font-semibold">PLC evidence and sample values</summary>}
                  <p>
                    {preview.plc_element !== null && `PLC element ${preview.plc_element} · `}
                    DATA pair {preview.pair_position} · Model {preview.model || '—'} · Data function {preview.data_function || '—'}
                  </p>
                  <p className="break-words font-semibold">
                    Value <code className="whitespace-pre-wrap">{JSON.stringify(preview.value)}</code> · Sample scope · {preview.records.toLocaleString()}
                  </p>
                  {preview.other_values.length > 0 && (
                    <label className="flex flex-wrap items-center gap-2 py-1">
                      Check another value
                      <select
                        className="max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-900"
                        value="" disabled={loading || applying}
                        onChange={event => void analyze(Number(event.target.value))}
                      >
                        <option value="" disabled>Other values excluded from this repair</option>
                        {preview.other_values.map(group => (
                          <option key={group.sample_id} value={group.sample_id}>
                            {JSON.stringify(group.value)} · {group.records.toLocaleString()} records
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <p>First affected {recordedTime(preview.first_affected)} · Last affected {recordedTime(preview.last_affected)}</p>
                  <p>{preview.history_records.toLocaleString()} records checked from {recordedTime(preview.history_from)} to {recordedTime(preview.history_to)}</p>
                  {preview.names_without_reading.length > 0 && (
                    <p>Same structure with an empty PLC value · {preview.names_without_reading.join(', ')}. These names are unverified.</p>
                  )}
                  {preview.candidates.map(candidate => (
                    <div key={candidate.name}>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{candidate.name}</span>
                      {' · '}{candidate.records.toLocaleString()} matching records · {candidate.source}
                      <p>
                        {candidate.last_before_failure
                          ? `Last valid before failure ${recordedTime(candidate.last_before_failure)} · `
                          : ''}
                        Last valid match found {recordedTime(candidate.last_seen)}
                      </p>
                    </div>
                  ))}
                  {!guided && canVerify && (
                    <p className="font-semibold">
                      Scan all DATA for {preview.station_id} across structures, models, functions and processing states. Only blank names matching this field and PLC value qualify.
                    </p>
                  )}
                </Evidence>
                {check && (
                  <div className="space-y-1 rounded-xl bg-slate-50 p-3 dark:bg-neutral-800">
                    <p className="font-bold">{preview.station_id} · {check.scanned.toLocaleString()} station records checked · {check.records.toLocaleString()} to repair</p>
                    <p>{check.structures.toLocaleString()} DATA layouts · {check.models.toLocaleString()} models · {check.already_named.toLocaleString()} already named · {check.skipped.toLocaleString()} unverified matches excluded</p>
                    <p>{check.pending.toLocaleString()} already pending (PROCESSING_ERROR = 0) · {check.requeue.toLocaleString()} to requeue · {check.other.toLocaleString()} keep their other errors</p>
                    {check.conflicts.length > 0
                      ? <p className="font-semibold text-amber-700 dark:text-amber-300">Repair blocked. Conflicting names for this field and value · {check.conflicts.join(', ')}.</p>
                      : <p>Fill blank headers at pair {check.positions.join(', ')} with <strong>{preview.candidates[0]?.name}</strong> and preserve every measurement. Review SQL before applying.</p>}
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {!canRename && (canVerify || sql) && (
          <motion.div key="repair-actions" className="space-y-2" aria-busy={verifying}
            initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}>
            {guided && canVerify && (
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold">Also check the entire station buffer?</p>
                <p>Includes pending records (PROCESSING_ERROR = 0) and other errors. The check looks for this missing header and PLC value.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {sql && (
                <button type="button" disabled={loading || applying} onClick={() => onReview(sql)}
                  className={`${buttonClass} bg-sky-600 hover:bg-sky-700`}>
                  {applying ? 'Applying…' : zeroDataCleanup ? 'Review DATA cleanup' : check
                    ? `Review buffer repair · ${check.records.toLocaleString()}`
                    : `Review selected error repair · ${preview?.records.toLocaleString()}`}
                </button>
              )}
              {canVerify && (
                <button type="button" disabled={loading || applying} onClick={() => void verify()}
                  className={`${buttonClass} bg-[#0B192C] hover:bg-[#15253F]`}>
                  {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
                  {verifying ? 'Checking buffer…' : 'Check entire buffer'}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

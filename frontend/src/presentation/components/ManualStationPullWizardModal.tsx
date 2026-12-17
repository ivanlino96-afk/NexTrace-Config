import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, MoveRight, Loader2, CheckCircle2, XCircle, AlertTriangle,
  RotateCcw, Save, ChevronDown, Layers,
} from 'lucide-react';
import { RecordPullGroup, PendingCountByStation } from '../../domain/entities';
import { ApiService } from '../../data/datasources/api';

interface Props {
  onClose: () => void;
}

interface StationSessionState {
  floor: number | null;
  maxId: number | null;
  moved: number;
}

export default function ManualStationPullWizardModal({ onClose }: Props) {
  const [groups, setGroups]           = React.useState<RecordPullGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = React.useState(true);
  const [selectedGroupId, setSelectedGroupId] = React.useState<number | ''>('');

  const [pending, setPending]         = React.useState<PendingCountByStation[]>([]);
  const [pendingLoading, setPendingLoading] = React.useState(false);
  const [pendingError, setPendingError] = React.useState<string | null>(null);

  const [session, setSession] = React.useState<Record<string, StationSessionState>>({});
  const [movingStationId, setMovingStationId] = React.useState<string | null>(null);
  const [rowError, setRowError] = React.useState<Record<string, string>>({});

  const [committing, setCommitting] = React.useState(false);
  const [confirmCommit, setConfirmCommit] = React.useState(false);
  const [commitError, setCommitError] = React.useState<string | null>(null);
  const [committedLastRecId, setCommittedLastRecId] = React.useState<number | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    ApiService.getRecordPullGroups()
      .then(setGroups)
      .finally(() => setGroupsLoading(false));
    return () => abortRef.current?.abort('unmount');
  }, []);

  const selectedGroup = groups.find(g => g.ID === selectedGroupId) ?? null;

  const loadPending = React.useCallback((groupId: number) => {
    setPendingLoading(true);
    setPendingError(null);
    ApiService.getRecordPullPendingCounts(groupId)
      .then(setPending)
      .catch((err: Error) => setPendingError(err.message))
      .finally(() => setPendingLoading(false));
  }, []);

  const handleSelectGroup = (id: number) => {
    setSelectedGroupId(id);
    setSession({});
    setRowError({});
    setCommittedLastRecId(null);
    setCommitError(null);
    setConfirmCommit(false);
    loadPending(id);
  };

  const sessionMaxId = React.useMemo(() => {
    const states: StationSessionState[] = Object.values(session);
    const ids = states.map(s => s.maxId).filter((v): v is number => v !== null);
    return ids.length > 0 ? Math.max(...ids) : null;
  }, [session]);

  const totalMoved = React.useMemo(() => {
    const states: StationSessionState[] = Object.values(session);
    return states.reduce((acc, s) => acc + s.moved, 0);
  }, [session]);

  const handleMove = async (stationId: string) => {
    if (!selectedGroupId || movingStationId) return;
    setMovingStationId(stationId);
    setRowError(prev => { const { [stationId]: _drop, ...rest } = prev; return rest; });

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const floor = session[stationId]?.floor ?? null;

    try {
      const result = await ApiService.runManualStationPull(selectedGroupId, stationId, floor, ctrl.signal);
      if (result.error) {
        setRowError(prev => ({ ...prev, [stationId]: result.message || 'The SP reported an error.' }));
      } else {
        setSession(prev => {
          const prevState = prev[stationId] ?? { floor: null, maxId: null, moved: 0 };
          const newMaxId = result.lastRecId ?? prevState.maxId;
          return {
            ...prev,
            [stationId]: {
              floor: newMaxId ?? prevState.floor,
              maxId: newMaxId,
              moved: prevState.moved + result.moved,
            },
          };
        });
        setPending(prev => prev.map(p => p.StationID === stationId
          ? { ...p, Pending: Math.max(0, p.Pending - result.moved) }
          : p));
      }
    } catch (err: unknown) {
      setRowError(prev => ({ ...prev, [stationId]: (err as Error).message ?? 'Network error while running the SP.' }));
    } finally {
      setMovingStationId(null);
    }
  };

  const handleCommit = async () => {
    if (!selectedGroupId || sessionMaxId === null) return;
    setCommitting(true);
    setCommitError(null);
    try {
      await ApiService.commitRecordPullGroupCursor(selectedGroupId, sessionMaxId);
      setCommittedLastRecId(sessionMaxId);
      setConfirmCommit(false);
      setGroups(prev => prev.map(g => g.ID === selectedGroupId ? { ...g, LastRecID: sessionMaxId } : g));
    } catch (err: unknown) {
      setCommitError((err as Error).message ?? 'Error updating the cursor.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={e => e.target === e.currentTarget && !committing && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-2xl overflow-hidden flex flex-col"
        style={{ maxHeight: '90vh' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-black flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Manual Pull · By Station</p>
              <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">
                sp_Pre_Proc_Pull_Recs_By_Station_Manual
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={committing}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">

          {/* Group selector */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Cell (RecordPullGroups)</label>
            <div className="relative">
              <select
                value={selectedGroupId}
                disabled={groupsLoading}
                onChange={e => handleSelectGroup(Number(e.target.value))}
                className="w-full appearance-none rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all cursor-pointer disabled:opacity-50"
              >
                <option value="" disabled>{groupsLoading ? 'Loading cells…' : 'Select a cell…'}</option>
                {groups.map(g => (
                  <option key={g.ID} value={g.ID}>#{g.ID} — {g.Description}</option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            {selectedGroup && (
              <p className="text-[10px] text-slate-400 font-semibold">
                Current LastRecID: <span className="font-mono text-slate-600 dark:text-slate-300">{selectedGroup.LastRecID ?? 0}</span>
                {committedLastRecId !== null && (
                  <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">→ confirmed at {committedLastRecId}</span>
                )}
              </p>
            )}
          </div>

          {/* Pending loading / error */}
          {selectedGroupId !== '' && pendingLoading && (
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 py-6 justify-center">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading pending items by station…
            </div>
          )}
          {pendingError && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40">
              <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
              <p className="text-[10px] font-semibold text-rose-700 dark:text-rose-400 leading-relaxed">{pendingError}</p>
            </div>
          )}

          {/* Stations table */}
          {selectedGroupId !== '' && !pendingLoading && !pendingError && (
            pending.length === 0 ? (
              <p className="text-xs font-semibold text-slate-400 text-center py-6">
                No stations configured in <span className="font-mono">RecordPullStations</span> for this cell.
              </p>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      <th className="text-left px-3.5 py-2">StationID</th>
                      <th className="text-right px-3.5 py-2">Pending</th>
                      <th className="text-right px-3.5 py-2">Moved (session)</th>
                      <th className="px-3.5 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pending.map(row => {
                      const s = session[row.StationID];
                      const isMoving = movingStationId === row.StationID;
                      const err = rowError[row.StationID];
                      return (
                        <tr key={row.StationID}>
                          <td className="px-3.5 py-2.5 font-mono font-bold text-slate-900 dark:text-slate-100 align-top">
                            {row.StationID}
                            <AnimatePresence>
                              {err && (
                                <motion.p
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  className="text-[9px] font-sans font-semibold text-rose-500 mt-1 overflow-hidden"
                                >
                                  {err}
                                </motion.p>
                              )}
                            </AnimatePresence>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-600 dark:text-slate-300 align-top">
                            {row.Pending}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400 align-top">
                            {s?.moved ?? 0}
                          </td>
                          <td className="px-3.5 py-2.5 text-right align-top">
                            <button
                              type="button"
                              onClick={() => handleMove(row.StationID)}
                              disabled={movingStationId !== null || row.Pending === 0}
                              className="inline-flex items-center gap-1.5 bg-black hover:bg-neutral-900 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-lg px-3 py-1.5 text-[10px] font-bold transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed"
                            >
                              {isMoving ? <Loader2 className="w-3 h-3 animate-spin" /> : <MoveRight className="w-3 h-3" />}
                              Move
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* Commit section */}
          {sessionMaxId !== null && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-800/40 bg-sky-50 dark:bg-sky-950/20 p-4 space-y-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                <p className="text-[10px] font-semibold text-sky-700 dark:text-sky-400 leading-relaxed">
                  {totalMoved} record(s) moved in this session. The cell's cursor (<span className="font-mono">LastRecID</span>) has not been updated yet — the automatic job won't see these changes until confirmed.
                </p>
              </div>
              {commitError && (
                <p className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">{commitError}</p>
              )}
              {!confirmCommit ? (
                <button
                  type="button"
                  onClick={() => setConfirmCommit(true)}
                  className="w-full flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Update cell cursor to {sessionMaxId}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCommit(false)}
                    disabled={committing}
                    className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleCommit}
                    disabled={committing}
                    className="flex-1 flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white rounded-xl px-4 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
                  >
                    {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Confirm LastRecID = {sessionMaxId}
                  </button>
                </div>
              )}
            </div>
          )}

          {committedLastRecId !== null && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                Cursor updated. The automatic job will continue from ID {committedLastRecId}.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          {selectedGroupId !== '' && (
            <button
              type="button"
              onClick={() => loadPending(selectedGroupId)}
              disabled={pendingLoading}
              className="flex items-center gap-1.5 bg-[#0B192C] hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Refresh pending
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={committing}
            className="ml-auto bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

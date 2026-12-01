import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { X, LayoutGrid } from 'lucide-react';
import { TraceBufferByStation } from '../../domain/entities';
import { getStationsByErrorForDbUseCase, getMappingAuditStateUseCase, setMappingAuditReadyUseCase } from '../../di';

interface Props {
  targetDb: string;
  lineLabel: string;
  onClose: () => void;
  onCountsChange?: (counts: { mapped: number; total: number; withError: number }) => void;
}

const UNASSIGNED_CELL = 'Unassigned';

export default function MachinesByCellModal({ targetDb, lineLabel, onClose, onCountsChange }: Props) {
  const [stations, setStations] = useState<TraceBufferByStation[] | null>(null);
  const [mappedKeys, setMappedKeys] = useState<Set<string>>(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    setError(null);
    Promise.all([
      getStationsByErrorForDbUseCase.execute(targetDb),
      getMappingAuditStateUseCase.execute(targetDb),
    ]).then(([stationsForDb, state]) => {
      if (cancelled) return;
      setStations(stationsForDb);
      setMappedKeys(new Set(state.mappedStationKeys));
    }).catch((e: unknown) => {
      if (cancelled) return;
      setError(e instanceof Error ? e.message : 'Could not load stations for this line');
    });
    return () => { cancelled = true; };
  }, [targetDb]);

  const emitCounts = (keys: Set<string>) => {
    if (!stations || !onCountsChange) return;
    const total = stations.length;
    const mapped = stations.filter(s => keys.has(`${s.StationOP}_${s.StationID}`)).length;
    const withError = stations.filter(s => s.With_Error > 0).length;
    onCountsChange({ mapped, total, withError });
  };

  const toggle = async (station: TraceBufferByStation, checked: boolean) => {
    const key = `${station.StationOP}_${station.StationID}`;
    const prevKeys = mappedKeys;
    const nextKeys = new Set<string>();
    prevKeys.forEach(k => nextKeys.add(k));
    if (checked) nextKeys.add(key); else nextKeys.delete(key);
    setMappedKeys(nextKeys);
    emitCounts(nextKeys);
    setPendingKeys(p => { const n = new Set<string>(); p.forEach(k => n.add(k)); n.add(key); return n; });
    try {
      const state = await setMappingAuditReadyUseCase.execute(targetDb, key, checked);
      const confirmed = new Set(state.mappedStationKeys);
      setMappedKeys(confirmed);
      emitCounts(confirmed);
    } catch (e) {
      // Revert on failure — don't leave the UI claiming a save that didn't happen.
      setMappedKeys(prevKeys);
      emitCounts(prevKeys);
      setError(e instanceof Error ? e.message : 'Could not save that checkbox');
    } finally {
      setPendingKeys(p => { const n = new Set<string>(); p.forEach(k => { if (k !== key) n.add(k); }); return n; });
    }
  };

  const cellGroups = (() => {
    if (!stations) return [] as { cell: string; stations: TraceBufferByStation[] }[];
    const order: string[] = [];
    const map = new Map<string, TraceBufferByStation[]>();
    stations.forEach(s => {
      const cell = s.CellName?.trim() || UNASSIGNED_CELL;
      if (!map.has(cell)) { map.set(cell, []); order.push(cell); }
      map.get(cell)!.push(s);
    });
    return order.map(cell => ({ cell, stations: map.get(cell)! }));
  })();

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-[60] p-4"
      style={{ backgroundColor: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="bg-white rounded-2xl w-full overflow-hidden flex flex-col"
        style={{ maxWidth: 1040, maxHeight: '86vh', border: '1px solid #E2E8F0', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '18px 22px', borderBottom: '1px solid #F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <LayoutGrid style={{ width: 17, height: 17, color: '#0284C7' }} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: '#0F172A' }}>Machines by Cell — {lineLabel}</h2>
              <p style={{ margin: 0, fontSize: 10.5, color: '#94A3B8', fontFamily: 'monospace' }}>{targetDb}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', cursor: 'pointer', color: '#94A3B8' }}
          >
            <X style={{ width: 15, height: 15 }} />
          </button>
        </div>

        {error && (
          <p style={{ margin: '12px 22px 0', fontSize: 11, fontWeight: 700, color: '#DC2626', backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '8px 12px' }}>
            ⚠ {error}
          </p>
        )}

        <div style={{ padding: 20, overflow: 'auto', display: 'flex', gap: 14, flex: 1 }}>
          {stations === null && !error && (
            <p style={{ fontSize: 12, color: '#94A3B8', margin: 'auto' }}>Loading stations…</p>
          )}
          {stations !== null && cellGroups.map(group => {
            const mappedInCell = group.stations.filter(s => mappedKeys.has(`${s.StationOP}_${s.StationID}`)).length;
            return (
              <div key={group.cell} style={{ width: 240, flexShrink: 0, border: '1px solid #E2E8F0', borderRadius: 12, display: 'flex', flexDirection: 'column', maxHeight: '100%' }}>
                <div style={{ padding: '10px 12px', borderBottom: '1px solid #F1F5F9', backgroundColor: '#F8FAFC', borderRadius: '12px 12px 0 0' }}>
                  <p style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: '#0F172A' }}>{group.cell}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 10, fontWeight: 700, color: '#0284C7' }}>{mappedInCell} / {group.stations.length} mapped</p>
                </div>
                <div style={{ padding: 8, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {group.stations.map(s => {
                    const key = `${s.StationOP}_${s.StationID}`;
                    const checked = mappedKeys.has(key);
                    const pending = pendingKeys.has(key);
                    return (
                      <label
                        key={key}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 8, cursor: pending ? 'wait' : 'pointer', backgroundColor: checked ? '#ECFDF5' : 'transparent' }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={pending}
                          onChange={e => toggle(s, e.target.checked)}
                        />
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: '#0F172A', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.StationID}</p>
                          <p style={{ margin: 0, fontSize: 9.5, color: '#94A3B8' }}>
                            OP {s.StationOP}{s.With_Error > 0 ? ` · ${s.With_Error} error` : ''}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

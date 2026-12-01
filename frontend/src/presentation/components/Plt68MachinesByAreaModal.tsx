import { motion } from 'motion/react';
import { X, Database } from 'lucide-react';

interface Props {
  onClose: () => void;
}

interface Plt68Machine {
  area: string;
  op: string;
  traceInputDone: boolean;
}

// P68 has no stations mapped in any live db yet, so this is NOT a live query like
// MachinesByCellModal — it's a frozen read-only snapshot of "Trace Inputs Status.xlsx"
// (shared by the traceability engineer), one row per OP = one machine, grouped by
// client instead of by sub-area so Machines Mapped shows real visibility for P68.
const PLT68_MACHINES_BY_CLIENT: Record<string, Plt68Machine[]> = {
  GM: [
    { area: 'D2UX', op: 'OP10', traceInputDone: false }, { area: 'D2UX', op: 'OP20', traceInputDone: true }, { area: 'D2UX', op: 'OP30', traceInputDone: true }, { area: 'D2UX', op: 'OP40', traceInputDone: true }, { area: 'D2UX', op: 'OP45', traceInputDone: true }, { area: 'D2UX', op: 'OP50', traceInputDone: false }, { area: 'D2UX', op: 'OP60', traceInputDone: true }, { area: 'D2UX', op: 'OP70', traceInputDone: true }, { area: 'D2UX', op: 'OP73', traceInputDone: false }, { area: 'D2UX', op: 'OP75', traceInputDone: true }, { area: 'D2UX', op: 'OP80', traceInputDone: true }, { area: 'D2UX', op: 'OP90', traceInputDone: true }, { area: 'D2UX', op: 'OP100', traceInputDone: true }, { area: 'D2UX', op: 'OP110', traceInputDone: true },
    { area: 'BT1XX', op: 'OP30', traceInputDone: true }, { area: 'BT1XX', op: 'OP40', traceInputDone: true }, { area: 'BT1XX', op: 'OP50', traceInputDone: true }, { area: 'BT1XX', op: 'OP60', traceInputDone: true }, { area: 'BT1XX', op: 'OP70', traceInputDone: true }, { area: 'BT1XX', op: 'OP75', traceInputDone: true }, { area: 'BT1XX', op: 'OP80', traceInputDone: true }, { area: 'BT1XX', op: 'OP85', traceInputDone: true }, { area: 'BT1XX', op: 'OP90', traceInputDone: true }, { area: 'BT1XX', op: 'OP100', traceInputDone: true }, { area: 'BT1XX', op: 'OP120', traceInputDone: true }, { area: 'BT1XX', op: 'OP130', traceInputDone: true }, { area: 'BT1XX', op: 'OP140', traceInputDone: true },
    { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false }, { area: 'BT1XX - ISHAFT', op: '—', traceInputDone: false },
    { area: '31XX', op: 'OP10', traceInputDone: true }, { area: '31XX', op: 'OP20', traceInputDone: true }, { area: '31XX', op: 'OP30', traceInputDone: false }, { area: '31XX', op: 'OP40', traceInputDone: true }, { area: '31XX', op: 'OP50', traceInputDone: true }, { area: '31XX', op: 'OP80', traceInputDone: true }, { area: '31XX', op: 'OP90', traceInputDone: true },
  ],
  BMW: [
    { area: 'BMW', op: 'OP10', traceInputDone: true }, { area: 'BMW', op: 'OP30', traceInputDone: true }, { area: 'BMW', op: 'OP40', traceInputDone: true }, { area: 'BMW', op: 'OP50', traceInputDone: true }, { area: 'BMW', op: 'OP60', traceInputDone: true }, { area: 'BMW', op: 'OP70A', traceInputDone: true }, { area: 'BMW', op: 'OP80', traceInputDone: true }, { area: 'BMW', op: 'OP90', traceInputDone: true },
  ],
  FORD: [
    { area: 'Manual Shifter', op: 'OP160', traceInputDone: true }, { area: 'Manual Shifter', op: 'OP170', traceInputDone: true }, { area: 'Manual Shifter', op: 'OP180', traceInputDone: true }, { area: 'Manual Shifter', op: 'OP190', traceInputDone: true }, { area: 'Manual Shifter', op: 'OP200', traceInputDone: true },
    { area: 'Manual', op: 'OP40', traceInputDone: true }, { area: 'Manual', op: 'OP50', traceInputDone: true }, { area: 'Manual', op: 'OP71', traceInputDone: true }, { area: 'Manual', op: 'OP104', traceInputDone: true }, { area: 'Manual', op: 'OP110', traceInputDone: true }, { area: 'Manual', op: 'OP121', traceInputDone: true }, { area: 'Manual', op: 'OP156', traceInputDone: true }, { area: 'Manual', op: 'OP158', traceInputDone: true }, { area: 'Manual', op: 'OP201-202', traceInputDone: true }, { area: 'Manual', op: 'OP228', traceInputDone: true }, { area: 'Manual', op: 'OP238', traceInputDone: true },
  ],
  STELLANTIS: [
    { area: 'MCA DT', op: 'OP10', traceInputDone: true }, { area: 'MCA DT', op: 'OP20', traceInputDone: true }, { area: 'MCA DT', op: 'OP30', traceInputDone: true }, { area: 'MCA DT', op: 'OP40', traceInputDone: true }, { area: 'MCA DT', op: 'OP50', traceInputDone: true }, { area: 'MCA DT', op: 'OP60', traceInputDone: true },
    { area: 'MCA RU', op: 'OP110', traceInputDone: false }, { area: 'MCA RU', op: 'OP120', traceInputDone: false }, { area: 'MCA RU', op: 'OP130', traceInputDone: false }, { area: 'MCA RU', op: 'OP140', traceInputDone: false }, { area: 'MCA RU', op: 'OP150', traceInputDone: false }, { area: 'MCA RU', op: 'OP160', traceInputDone: false },
    { area: 'MCA JL', op: 'OP10', traceInputDone: false }, { area: 'MCA JL', op: 'OP30', traceInputDone: false }, { area: 'MCA JL', op: 'OP40', traceInputDone: false }, { area: 'MCA JL', op: 'OP50', traceInputDone: false }, { area: 'MCA JL', op: 'OP60', traceInputDone: false }, { area: 'MCA JL', op: 'OP70', traceInputDone: false }, { area: 'MCA JL', op: 'OP80', traceInputDone: false }, { area: 'MCA JL', op: 'OP90', traceInputDone: false }, { area: 'MCA JL', op: 'OP100', traceInputDone: false }, { area: 'MCA JL', op: 'OP110', traceInputDone: false }, { area: 'MCA JL', op: 'OP120', traceInputDone: false }, { area: 'MCA JL', op: 'OP130', traceInputDone: false }, { area: 'MCA JL', op: 'OP140', traceInputDone: false }, { area: 'MCA JL', op: 'OP150', traceInputDone: false },
    { area: 'MCA Legacy RU', op: 'OP10', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP70', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP20-2', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP40', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP52,55,60', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP75', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP60', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP70 ', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP80', traceInputDone: false }, { area: 'MCA Legacy RU', op: 'OP90', traceInputDone: false },
    { area: 'MCA Legacy Brick', op: 'OP10', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP20 M1 M2', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP7-1', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP7-2', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP20-2,40-2', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP10-3,20-3', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP50-1', traceInputDone: false }, { area: 'MCA Legacy Brick', op: 'OP50-2', traceInputDone: false },
    { area: 'MCA Lower Jacket', op: 'OP5-1', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'OP5-2', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C1', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C2', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C4', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C5', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C6', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C7', traceInputDone: false }, { area: 'MCA Lower Jacket', op: 'C8', traceInputDone: false },
  ],
};

const CLIENT_ORDER = ['GM', 'BMW', 'FORD', 'STELLANTIS'];

export default function Plt68MachinesByAreaModal({ onClose }: Props) {
  const totalMachines = CLIENT_ORDER.reduce((sum, c) => sum + (PLT68_MACHINES_BY_CLIENT[c]?.length ?? 0), 0);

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
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        className="bg-white rounded-2xl w-full overflow-hidden flex flex-col"
        style={{ maxWidth: 1040, maxHeight: '86vh', border: '1px solid #E2E8F0', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '18px 22px', borderBottom: '1px solid #F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Database style={{ width: 17, height: 17, color: '#0284C7' }} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: '#0F172A' }}>Machines by Client — P68</h2>
              <p style={{ margin: 0, fontSize: 10.5, color: '#94A3B8' }}>
                {totalMachines} machines across {CLIENT_ORDER.length} clients — from Trace Inputs Status.xlsx, not yet live in NexTrace
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', cursor: 'pointer', color: '#94A3B8' }}
          >
            <X style={{ width: 15, height: 15 }} />
          </button>
        </div>

        <div style={{ padding: 20, overflow: 'auto', display: 'flex', gap: 14, flex: 1 }}>
          {CLIENT_ORDER.map(client => {
            const machines = PLT68_MACHINES_BY_CLIENT[client] ?? [];
            const doneCount = machines.filter(m => m.traceInputDone).length;
            return (
              <div key={client} style={{ width: 240, flexShrink: 0, border: '1px solid #E2E8F0', borderRadius: 12, display: 'flex', flexDirection: 'column', maxHeight: '100%' }}>
                <div style={{ padding: '10px 12px', borderBottom: '1px solid #F1F5F9', backgroundColor: '#F8FAFC', borderRadius: '12px 12px 0 0' }}>
                  <p style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: '#0F172A' }}>{client}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 10, fontWeight: 700, color: '#0284C7' }}>{machines.length} machines · {doneCount} w/ TraceInput</p>
                </div>
                <div style={{ padding: 8, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {machines.map((m, i) => (
                    <div key={`${m.area}-${m.op}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 8, backgroundColor: m.traceInputDone ? '#ECFDF5' : 'transparent' }}>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: '#0F172A', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.area}</p>
                        <p style={{ margin: 0, fontSize: 9.5, color: '#94A3B8' }}>{m.op}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldAlert, X, RefreshCw, Search, Skull, AlertTriangle } from 'lucide-react';
import { ApiService } from '../../data/datasources/api';

type Tab = 'blocking' | 'session' | 'spwho2';

interface TabData {
  columns: string[];
  rows: Record<string, string>[];
}

interface SessionDetailData {
  session_info: TabData;
  locks: TabData;
}

interface Props {
  onClose: () => void;
  onKillSession: (sessionId: number, sql: string) => void;
}

function ResultTable({ data, onKill }: { data: TabData; onKill?: (sessionId: number) => void }) {
  if (!data.rows.length) {
    return (
      <div className="flex items-center gap-2 px-4 py-6 text-amber-400 text-[10px] font-mono">
        <AlertTriangle className="w-3.5 h-3.5" />
        No records found.
      </div>
    );
  }

  const allCols = onKill ? [...data.columns, '_kill'] : data.columns;

  return (
    <div className="overflow-auto max-h-56 rounded-xl border border-slate-700/60">
      <table className="w-full text-[9px] font-mono border-collapse min-w-max">
        <thead className="sticky top-0 bg-slate-900">
          <tr>
            {data.columns.map((col) => (
              <th
                key={col}
                className="px-2 py-1.5 text-left text-slate-400 font-bold uppercase tracking-widest border-b border-slate-700/60 whitespace-nowrap"
              >
                {col}
              </th>
            ))}
            {onKill && (
              <th className="px-2 py-1.5 border-b border-slate-700/60 w-8" />
            )}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            <tr key={i} className={i % 2 === 1 ? 'bg-slate-900/30' : ''}>
              {data.columns.map((col) => (
                <td key={col} className="px-2 py-1 text-slate-300 whitespace-nowrap max-w-[260px] truncate">
                  {row[col] == null || row[col] === '' ? (
                    <span className="text-slate-600">NULL</span>
                  ) : (
                    String(row[col])
                  )}
                </td>
              ))}
              {onKill && (
                <td className="px-1 py-1">
                  <button
                    type="button"
                    title={`KILL ${row['Sesion_Bloqueada']}`}
                    onClick={() => onKill(Number(row['Sesion_Bloqueada']))}
                    className="w-6 h-6 flex items-center justify-center rounded-full bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white transition-all"
                  >
                    <Skull className="w-3 h-3" />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SqlBlockingAnalyzerModal({ onClose, onKillSession }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('blocking');
  const [blockingData, setBlockingData] = useState<TabData | null>(null);
  const [spwho2Data, setSpwho2Data] = useState<TabData | null>(null);
  const [sessionDetail, setSessionDetail] = useState<SessionDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionIdInput, setSessionIdInput] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const fetchBlocking = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    setBlockingData(null);
    try {
      const data = await ApiService.getBlockingSessions(ctrl.signal);
      setBlockingData(data);
    } catch (e: unknown) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message ?? 'Error getting blocked sessions.');
    } finally {
      setLoading(false);
    }
  };

  const fetchSpWho2 = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    setSpwho2Data(null);
    try {
      const data = await ApiService.getSpWho2(ctrl.signal);
      setSpwho2Data(data);
    } catch (e: unknown) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message ?? 'Error executing sp_who2.');
    } finally {
      setLoading(false);
    }
  };

  const fetchSessionDetail = async () => {
    const id = parseInt(sessionIdInput, 10);
    if (!id) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    setSessionDetail(null);
    try {
      const data = await ApiService.getSessionDetail(id, ctrl.signal);
      setSessionDetail(data);
    } catch (e: unknown) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message ?? 'Error getting session detail.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBlocking();
    return () => abortRef.current?.abort();
  }, []);

  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    setError(null);
    if (tab === 'blocking' && !blockingData) fetchBlocking();
    if (tab === 'spwho2' && !spwho2Data) fetchSpWho2();
  };

  const handleRefresh = () => {
    if (activeTab === 'blocking') fetchBlocking();
    else if (activeTab === 'spwho2') fetchSpWho2();
    else if (activeTab === 'session') fetchSessionDetail();
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'blocking', label: 'Blocking Sessions' },
    { id: 'session', label: 'Session Detail' },
    { id: 'spwho2', label: 'sp_who2' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -15 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="relative z-10 bg-slate-950 border border-slate-700/60 rounded-3xl shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-slate-800">
          <div className="w-8 h-8 rounded-full bg-rose-600/20 flex items-center justify-center">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-black tracking-tight text-white">SQL Blocking Analyzer</h2>
            <p className="text-[10px] text-slate-500 font-mono">sys.dm_exec_requests · sys.dm_tran_locks · sp_who2</p>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="w-7 h-7 flex items-center justify-center rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-all disabled:opacity-40"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-6 pt-3 border-b border-slate-800 pb-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabChange(t.id)}
              className={`px-3 py-2 text-[10px] font-bold uppercase tracking-widest border-b-2 transition-all ${
                activeTab === t.id
                  ? 'border-rose-500 text-rose-400'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 flex flex-col gap-4 min-h-[260px]">
          {error && (
            <div className="flex items-center gap-2 text-rose-400 text-[10px] font-mono bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {error}
            </div>
          )}

          <AnimatePresence mode="wait">
            {activeTab === 'blocking' && (
              <motion.div
                key="blocking"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              >
                {loading && (
                  <p className="text-slate-500 text-[10px] font-mono">Running query...</p>
                )}
                {blockingData && (
                  <ResultTable
                    data={blockingData}
                    onKill={(sessionId) =>
                      onKillSession(sessionId, `KILL ${sessionId}`)
                    }
                  />
                )}
              </motion.div>
            )}

            {activeTab === 'session' && (
              <motion.div
                key="session"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                className="flex flex-col gap-4"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={sessionIdInput}
                    onChange={(e) => setSessionIdInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && fetchSessionDetail()}
                    placeholder="Session ID"
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-600 outline-none focus:border-slate-500 w-36"
                  />
                  <button
                    type="button"
                    onClick={fetchSessionDetail}
                    disabled={loading || !sessionIdInput}
                    className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-4 py-2 text-xs font-bold transition-all active:scale-95 shadow-md disabled:opacity-40 flex items-center gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Query
                  </button>
                </div>

                {loading && (
                  <p className="text-slate-500 text-[10px] font-mono">Running query...</p>
                )}

                {sessionDetail && (
                  <div className="flex flex-col gap-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-2">
                        Session Information
                      </p>
                      <ResultTable data={sessionDetail.session_info} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-2">
                        Active Locks
                      </p>
                      <ResultTable data={sessionDetail.locks} />
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'spwho2' && (
              <motion.div
                key="spwho2"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              >
                {!spwho2Data && !loading && (
                  <button
                    type="button"
                    onClick={fetchSpWho2}
                    className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                  >
                    Run sp_who2
                  </button>
                )}
                {loading && (
                  <p className="text-slate-500 text-[10px] font-mono">Running sp_who2...</p>
                )}
                {spwho2Data && <ResultTable data={spwho2Data} />}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

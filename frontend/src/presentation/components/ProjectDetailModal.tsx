import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X, Save, CheckCircle2, AlertTriangle, Plus, ChevronRight,
  Database, Settings, FileText, HelpCircle, Circle,
} from 'lucide-react';
import { NHCProject, PhaseProgress, Finding, FindingCategory, FindingSeverity, FindingStatus } from './CreateProjectModal';
import { NHCPlant } from '../../domain/entities';
import { getMappingAuditStateUseCase, getStationsByErrorForDbUseCase } from '../../di';
import ConfettiOverlay from './ConfettiOverlay';

interface Props {
  project: NHCProject;
  plants: NHCPlant[];
  areaLabels: string[];
  availableDatabases: string[];
  onClose: () => void;
  onUpdate: (updated: NHCProject) => void;
}

// ── Phase definitions ──────────────────────────────────────────────────────────
const PHASES: {
  key: keyof PhaseProgress;
  number: number;
  name: string;
  shortName: string;
  description: string;
  color: string;
  prefilled?: boolean;
  prefilledLabel?: string;
}[] = [
  { key: 'phase0', number: 0, name: 'Plant Preparation',         shortName: 'Plant Prep',  description: 'The plant is ready to start the configuration: stations identified and roadmap scoped.', color: '#64748B' },
  { key: 'phase1', number: 1, name: 'Trace Input',               shortName: 'Trace Input', description: 'The traceability engineer is asked for the input parameters needed to configure the system.', color: '#818CF8' },
  { key: 'phase2', number: 2, name: 'Trace Input Validation',    shortName: 'Validation',  description: 'Verification that the input data is correct and complete before continuing with the configuration.', color: '#22C55E' },
  { key: 'phase3', number: 3, name: 'Genealogy Configuration',   shortName: 'Genealogy',   description: 'The component hierarchy of the part is registered in the database according to the defined parameters. The initial value is calculated from the roadmap analysis but can be adjusted manually.', color: '#0090FF', prefilled: true, prefilledLabel: 'Pre-filled from roadmap analysis · editable' },
  { key: 'phase4', number: 4, name: 'Information Mapping',       shortName: 'Mapping',     description: 'Input data is mapped and NexTrace system transactions are validated. The value is calculated from the stations checked in Mapping Audit but can be adjusted manually.', color: '#F59E0B', prefilled: true, prefilledLabel: 'Calculated from Mapping Audit · editable' },
  { key: 'phase5', number: 5, name: 'Data Pull Completed',       shortName: 'Data Pull',   description: 'All information is pulled from the traceability database into NexTrace with all errors resolved.', color: '#10B981' },
];

// ── Finding metadata ───────────────────────────────────────────────────────────
const CATEGORY_META: Record<FindingCategory, { label: string; color: string; bg: string; Icon: React.FC<{ style?: React.CSSProperties }> }> = {
  trace_input:   { label: 'Trace Input',   color: '#818CF8', bg: '#EEF2FF', Icon: ({ style }) => <FileText   style={style} /> },
  database:      { label: 'Database',      color: '#0090FF', bg: '#EFF6FF', Icon: ({ style }) => <Database   style={style} /> },
  configuration: { label: 'Configuration', color: '#64748B', bg: '#F8FAFC', Icon: ({ style }) => <Settings   style={style} /> },
  other:         { label: 'Other',         color: '#94A3B8', bg: '#F8FAFC', Icon: ({ style }) => <HelpCircle style={style} /> },
};

const SEVERITY_META: Record<FindingSeverity, { label: string; color: string; bg: string }> = {
  low:      { label: 'Low',      color: '#10B981', bg: '#ECFDF5' },
  medium:   { label: 'Medium',   color: '#F59E0B', bg: '#FFFBEB' },
  high:     { label: 'High',     color: '#F97316', bg: '#FFF7ED' },
  critical: { label: 'Critical', color: '#F87171', bg: '#FEF2F2' },
};

const STATUS_META: Record<FindingStatus, { label: string; color: string; next: FindingStatus }> = {
  open:      { label: 'Open',      color: '#F87171', next: 'in_review' },
  in_review: { label: 'In Review', color: '#F59E0B', next: 'resolved'  },
  resolved:  { label: 'Resolved',  color: '#10B981', next: 'open'      },
};

// ── Helpers ────────────────────────────────────────────────────────────────────
function calcImpl(phases: PhaseProgress) {
  // phase0 (Plant Preparation) missing means a stale/legacy phases object that predates it —
  // treat it as already done (100), never as 0, to match "default 100 for existing lines".
  return Math.round(((phases.phase0 ?? 100) + phases.phase1 + phases.phase2 + phases.phase3 + phases.phase4 + (phases.phase5 ?? 0)) / 6);
}

function initPhases(src: PhaseProgress): PhaseProgress {
  // Plant Preparation (phase0) added later — existing projects default to already done.
  const phases = { ...src, phase0: src.phase0 ?? 100, phase5: src.phase5 ?? 0 };
  if (phases.phase3 >= 10) { phases.phase1 = 100; phases.phase2 = 100; }
  return phases;
}

// Progress bars read as one color story instead of a different hue per phase —
// cyan while in progress, green only once a phase is actually done.
function barColor(pct: number) {
  return pct === 100 ? '#10B981' : '#06B6D4';
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// ── Empty finding form state ───────────────────────────────────────────────────
const EMPTY_FORM = { title: '', description: '', category: 'trace_input' as FindingCategory, severity: 'medium' as FindingSeverity };

// ── Component ──────────────────────────────────────────────────────────────────
export default function ProjectDetailModal({ project, plants, areaLabels, availableDatabases, onClose, onUpdate }: Props) {
  const [activeTab, setActiveTab]   = useState<'impl' | 'meta' | 'findings'>('impl');
  const [tabDir, setTabDir]         = useState<1 | -1>(1);
  const TAB_ORDER = ['impl', 'meta', 'findings'] as const;
  const switchTab = (next: typeof activeTab) => {
    const from = TAB_ORDER.indexOf(activeTab);
    const to   = TAB_ORDER.indexOf(next);
    setTabDir(to > from ? 1 : -1);
    setActiveTab(next);
  };

  // ── Phases state ──────────────────────────────────────────────────────────────
  const initial = initPhases(project.phases);
  const [localPhases, setLocalPhases] = useState<PhaseProgress>(initial);
  const [inputStr, setInputStr] = useState({
    phase0: String(initial.phase0),
    phase1: String(initial.phase1),
    phase2: String(initial.phase2),
    phase3: String(initial.phase3),
    phase4: String(initial.phase4),
    phase5: String(initial.phase5),
  });
  const [saved, setSaved]           = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [localPlant, setLocalPlant] = useState(project.plant ?? '');
  const [localArea, setLocalArea]   = useState(project.area ?? '');
  // Editable independently of the project's label — a project created while a different
  // db was globally active can end up pointing at the wrong sibling db (e.g. a "Ford"
  // project whose targetDb was accidentally baked in as NexTrace_BMW at creation time).
  const [localTargetDb, setLocalTargetDb] = useState(project.targetDb);
  const [localPlanStart, setLocalPlanStart] = useState(project.planStartDate ?? project.createdAt.slice(0, 10));
  const [localPlanWeeks, setLocalPlanWeeks] = useState(project.planWeeks ?? 3);
  const celebrated = useRef(new Set(
    PHASES.filter(p => initial[p.key] === 100).map(p => p.key)
  ));

  // Information Mapping (phase4) is calculated from the "mapped" checkboxes set in
  // Mapping Audit for this project's own db — can differ from the currently active db.
  const [mappingAuditCounts, setMappingAuditCounts] = useState<{ mapped: number; total: number; withError: number } | null>(null);
  const [mappingAuditError, setMappingAuditError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setMappingAuditError(null);
    Promise.all([
      getMappingAuditStateUseCase.execute(localTargetDb),
      getStationsByErrorForDbUseCase.execute(localTargetDb),
    ]).then(([state, stationsForDb]) => {
      if (cancelled) return;
      const mappedSet = new Set(state.mappedStationKeys);
      const mapped = stationsForDb.filter(s => mappedSet.has(`${s.StationOP}_${s.StationID}`)).length;
      const total = stationsForDb.length;
      const withError = stationsForDb.filter(s => s.With_Error > 0).length;
      const pct = total > 0 ? Math.round((mapped / total) * 100) : 0;
      setMappingAuditCounts({ mapped, total, withError });
      setLocalPhases(prev => ({ ...prev, phase4: pct }));
      setInputStr(prev => ({ ...prev, phase4: String(pct) }));
    }).catch((e: unknown) => {
      if (cancelled) return;
      setMappingAuditError(e instanceof Error ? e.message : 'Mapping Audit fetch failed');
    });
    return () => { cancelled = true; };
  }, [localTargetDb]);

  const impl = calcImpl(localPhases);

  const resultColor  = impl === 100 ? '#10B981' : impl >= 80 ? '#15803D' : impl >= 25 ? '#1D4ED8' : '#DC2626';
  const resultBg     = impl === 100 ? '#ECFDF5' : impl >= 80 ? '#F0FDF4' : impl >= 25 ? '#EFF6FF' : '#FEF2F2';
  const resultBorder = impl === 100 ? '#6EE7B7' : impl >= 80 ? '#BBF7D0' : impl >= 25 ? '#BFDBFE' : '#FECACA';
  const resultTitle  = impl === 100 ? 'Completed' : impl >= 80 ? 'Advanced Implementation' : impl >= 25 ? 'In Progress' : 'Not Started / Critical';
  const resultMsg    = impl === 100
    ? 'All phases completed. Implementation finished in NexTrace.'
    : impl >= 80 ? 'Full part visualization in NexTrace coming soon.'
    : impl >= 25 ? 'Implementation is in progress. Update the progress per phase.'
    : 'Start the process by manually updating the progress of each phase.';

  const handleInputChange = (key: keyof typeof inputStr, raw: string) => {
    const digits = raw.replace(/\D/g, '');
    setInputStr(prev => ({ ...prev, [key]: digits }));
    setSaved(false);
    const num = digits === '' ? 0 : Math.min(100, parseInt(digits, 10));
    setLocalPhases(prev => ({ ...prev, [key]: num }));
  };

  const handleInputBlur = (key: keyof typeof inputStr, raw: string) => {
    const num = Math.min(100, Math.max(0, parseInt(raw, 10) || 0));
    setInputStr(prev => ({ ...prev, [key]: String(num) }));
    setLocalPhases(prev => ({ ...prev, [key]: num }));
    if (num === 100 && !celebrated.current.has(key)) {
      celebrated.current.add(key);
      const newPhases: PhaseProgress = { ...localPhases, [key]: 100 };
      onUpdate({ ...project, phases: newPhases, implementationPercent: calcImpl(newPhases), plant: localPlant, area: localArea, targetDb: localTargetDb, planStartDate: localPlanStart, planWeeks: localPlanWeeks });
      setSaved(true);
      setShowConfetti(true);
    }
  };

  const handleSave = () => {
    onUpdate({ ...project, phases: localPhases, implementationPercent: impl, plant: localPlant, area: localArea, targetDb: localTargetDb, planStartDate: localPlanStart, planWeeks: localPlanWeeks });
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  };

  // ── Findings state ────────────────────────────────────────────────────────────
  const [findings, setFindings]       = useState<Finding[]>(project.findings ?? []);
  const [showForm, setShowForm]        = useState(false);
  const [form, setForm]                = useState(EMPTY_FORM);
  const [filterStatus, setFilterStatus] = useState<FindingStatus | 'all'>('all');

  const saveFindings = (next: Finding[]) => {
    setFindings(next);
    onUpdate({ ...project, phases: localPhases, implementationPercent: impl, findings: next, plant: localPlant, area: localArea, targetDb: localTargetDb, planStartDate: localPlanStart, planWeeks: localPlanWeeks });
  };

  const handleAddFinding = () => {
    if (!form.title.trim()) return;
    const finding: Finding = {
      id: uid(),
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      severity: form.severity,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    saveFindings([finding, ...findings]);
    setForm(EMPTY_FORM);
    setShowForm(false);
  };

  const handleCycleStatus = (id: string) => {
    const next = findings.map(f =>
      f.id === id ? { ...f, status: STATUS_META[f.status].next } : f
    );
    saveFindings(next);
  };

  const handleDeleteFinding = (id: string) => {
    saveFindings(findings.filter(f => f.id !== id));
  };

  const visibleFindings = filterStatus === 'all'
    ? findings
    : findings.filter(f => f.status === filterStatus);

  const date = new Date(project.createdAt).toLocaleDateString('en-US', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  const openCount     = findings.filter(f => f.status === 'open').length;
  const criticalCount = findings.filter(f => f.severity === 'critical').length;

  const TABS = [
    { key: 'impl'     as const, label: 'Implementation' },
    { key: 'meta'     as const, label: 'Project' },
    { key: 'findings' as const, label: 'Findings Log', badge: openCount > 0 ? String(openCount) : undefined },
  ];

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-[60] p-4"
      style={{ backgroundColor: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="bg-white rounded-2xl w-full overflow-hidden flex flex-col"
        style={{ maxWidth: 860, maxHeight: '90vh', border: '1px solid #E2E8F0', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* ── Header ──────────────────────────────────────────────────────────── */}
        <div style={{ padding: '20px 24px 0', borderBottom: '1px solid #F1F5F9', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 800, color: '#0F172A', margin: 0, lineHeight: 1.2 }}>
                {project.name}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                {localPlant && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#334155', backgroundColor: '#F1F5F9', borderRadius: 20, padding: '2px 10px', letterSpacing: '0.03em' }}>
                    {localPlant}
                  </span>
                )}
                {localArea && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#0090FF', backgroundColor: '#EFF6FF', borderRadius: 20, padding: '2px 10px', letterSpacing: '0.03em' }}>
                    {localArea}
                  </span>
                )}
                <span style={{ fontSize: 10, color: '#94A3B8', fontFamily: 'monospace' }}>{localTargetDb}</span>
                <span style={{ fontSize: 10, color: '#CBD5E1' }}>·</span>
                <span style={{ fontSize: 10, color: '#94A3B8' }}>{date}</span>
              </div>
            </div>
            <button
              onClick={onClose}
              style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', cursor: 'pointer', color: '#94A3B8', transition: 'all 0.15s', flexShrink: 0 }}
              onMouseEnter={e => { const b = e.currentTarget; b.style.backgroundColor = '#F1F5F9'; b.style.color = '#0F172A'; }}
              onMouseLeave={e => { const b = e.currentTarget; b.style.backgroundColor = 'transparent'; b.style.color = '#94A3B8'; }}
            >
              <X style={{ width: 16, height: 16 }} />
            </button>
          </div>

          {/* Tab bar */}
          <div style={{ display: 'flex', gap: 2 }}>
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => switchTab(tab.key)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '8px 16px', border: 'none', cursor: 'pointer',
                  fontSize: 12, fontWeight: 700, borderRadius: '8px 8px 0 0',
                  backgroundColor: activeTab === tab.key ? 'white' : 'transparent',
                  color: activeTab === tab.key ? '#0F172A' : '#94A3B8',
                  borderBottom: activeTab === tab.key ? '2px solid #0090FF' : '2px solid transparent',
                  transition: 'all 0.15s',
                }}
              >
                {tab.label}
                {tab.badge && (
                  <span style={{ fontSize: 9, fontWeight: 800, color: 'white', backgroundColor: '#F87171', borderRadius: 9999, padding: '1px 6px', minWidth: 16, textAlign: 'center' }}>
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* ── Tab content ─────────────────────────────────────────────────────── */}
        <AnimatePresence mode="wait" custom={tabDir}>
          {activeTab === 'impl' && (
            <motion.div
              key="impl"
              custom={tabDir}
              initial={{ opacity: 0, x: -32 * tabDir }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 32 * tabDir }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 290px', overflow: 'hidden', flex: 1 }}
            >
              {/* Left — Phase list */}
              <div style={{ padding: '24px', borderRight: '1px solid #F1F5F9', overflowY: 'auto' }}>
                <p style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 20px' }}>
                  Implementation Process
                </p>

                {PHASES.map((phase, i) => {
                  const pct    = localPhases[phase.key];
                  const active = pct > 0;
                  return (
                    <div key={phase.key} style={{ display: 'flex', gap: 14 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
                        <div style={{ width: 32, height: 32, borderRadius: '50%', backgroundColor: active ? phase.color : '#F8FAFC', border: `2px solid ${active ? phase.color : '#E2E8F0'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: active ? 'white' : '#CBD5E1', transition: 'all 0.35s ease', flexShrink: 0 }}>
                          {pct === 100 ? <CheckCircle2 style={{ width: 16, height: 16 }} /> : phase.number}
                        </div>
                        {i < PHASES.length - 1 && (
                          <div style={{ width: 2, flex: 1, minHeight: 20, backgroundColor: active ? phase.color + '33' : '#F1F5F9', margin: '4px 0', borderRadius: 9999, transition: 'background-color 0.35s ease' }} />
                        )}
                      </div>
                      <div style={{ paddingBottom: i < PHASES.length - 1 ? 20 : 0, flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                          <h4 style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', margin: 0 }}>{phase.name}</h4>
                          <span style={{ fontSize: 13, fontWeight: 800, flexShrink: 0, color: active ? phase.color : '#CBD5E1', transition: 'color 0.35s ease' }}>{pct}%</span>
                        </div>
                        <p style={{ fontSize: 11, color: '#64748B', margin: '5px 0 8px', lineHeight: 1.55 }}>{phase.description}</p>
                        {phase.prefilled && (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 6, padding: '2px 8px', marginBottom: 8 }}>
                            <span style={{ fontSize: 9, fontWeight: 700, color: '#0090FF', letterSpacing: '0.04em' }}>{phase.prefilledLabel}</span>
                          </div>
                        )}
                        <div style={{ height: 4, backgroundColor: '#F1F5F9', borderRadius: 9999, overflow: 'hidden' }}>
                          <div style={{ height: '100%', borderRadius: 9999, backgroundColor: active ? barColor(pct) : '#E2E8F0', width: `${pct}%`, transition: 'width 0.5s ease-out, background-color 0.3s ease' }} />
                        </div>
                        {phase.key === 'phase4' && mappingAuditCounts && (
                          <>
                            <p style={{ fontSize: 10, color: '#334155', fontWeight: 700, margin: '6px 0 0' }}>
                              {mappingAuditCounts.total} {mappingAuditCounts.total === 1 ? 'station' : 'stations'} registered
                              {mappingAuditCounts.withError > 0 ? ` · ${mappingAuditCounts.withError} with records in error` : ' · No active errors'}
                            </p>
                            <p style={{ fontSize: 10, color: '#94A3B8', margin: '2px 0 0' }}>
                              {mappingAuditCounts.mapped} / {mappingAuditCounts.total} stations checked in Mapping Audit
                            </p>
                          </>
                        )}
                        {phase.key === 'phase4' && mappingAuditError && (
                          <p style={{ fontSize: 10, color: '#DC2626', margin: '6px 0 0', fontWeight: 700 }}>
                            ⚠ Mapping Audit unreachable for "{localTargetDb}": {mappingAuditError}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}

                <div style={{ marginTop: 20, padding: '12px 16px', borderRadius: 12, backgroundColor: resultBg, border: `1px solid ${resultBorder}` }}>
                  <p style={{ fontSize: 11, fontWeight: 700, color: resultColor, margin: 0 }}>{resultTitle}</p>
                  <p style={{ fontSize: 10, color: '#64748B', margin: '4px 0 0', lineHeight: 1.5 }}>{resultMsg}</p>
                </div>
              </div>

              {/* Right — Avance general */}
              <div style={{ backgroundColor: '#F8FAFC', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '24px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <p style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 16px' }}>
                    Overall Progress
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {PHASES.map(phase => (
                      <div key={phase.key}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                          <span style={{ fontSize: 11, color: '#64748B', fontWeight: 600 }}>Phase {phase.number}</span>
                          <span style={{ fontSize: 11, fontWeight: 800, color: localPhases[phase.key] > 0 ? '#0F172A' : '#CBD5E1' }}>{localPhases[phase.key]}%</span>
                        </div>
                        <div style={{ height: 6, backgroundColor: '#E2E8F0', borderRadius: 9999, overflow: 'hidden' }}>
                          <div style={{ height: '100%', borderRadius: 9999, backgroundColor: barColor(localPhases[phase.key]), width: `${localPhases[phase.key]}%`, transition: 'width 0.5s ease-out, background-color 0.3s ease' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid #E2E8F0', textAlign: 'center' }}>
                    <p style={{ fontSize: 10, color: '#94A3B8', margin: '0 0 6px' }}>Total Implemented</p>
                    <p style={{ fontSize: 42, fontWeight: 900, color: '#0F172A', margin: 0, lineHeight: 1 }}>{impl}%</p>
                    <p style={{ fontSize: 10, color: '#94A3B8', margin: '6px 0 0' }}>
                      {impl === 0 ? 'Not started' : impl === 100 ? 'Completed ✓' : `${impl}% completed`}
                    </p>
                  </div>
                  <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid #E2E8F0' }}>
                    <p style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 14px' }}>Adjust Progress</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {PHASES.map(phase => (
                        <div key={phase.key} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: phase.color, flexShrink: 0 }} />
                          <span style={{ fontSize: 11, color: '#64748B', fontWeight: 600, flex: 1 }}>
                            {phase.shortName}
                            {phase.prefilled && <span style={{ fontSize: 9, color: '#0090FF', fontWeight: 700, marginLeft: 5 }}>auto</span>}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input
                              type="text" inputMode="numeric" maxLength={3}
                              value={inputStr[phase.key as keyof typeof inputStr]}
                              onFocus={e => e.currentTarget.select()}
                              onChange={e => handleInputChange(phase.key as keyof typeof inputStr, e.target.value)}
                              onBlur={e => handleInputBlur(phase.key as keyof typeof inputStr, e.target.value)}
                              style={{ width: 56, textAlign: 'center', fontSize: 13, fontWeight: 700, color: '#0F172A', border: `1.5px solid ${phase.prefilled ? '#BFDBFE' : '#E2E8F0'}`, borderRadius: 8, padding: '5px 4px', background: phase.prefilled ? '#F8FBFF' : 'white', outline: 'none', transition: 'border-color 0.15s' }}
                              onMouseEnter={e => { e.currentTarget.style.borderColor = phase.color; }}
                              onMouseLeave={e => { if (document.activeElement !== e.currentTarget) e.currentTarget.style.borderColor = phase.prefilled ? '#BFDBFE' : '#E2E8F0'; }}
                            />
                            <span style={{ fontSize: 11, color: '#94A3B8', fontWeight: 600 }}>%</span>
                          </div>
                        </div>
                      ))}
                      <button
                        onClick={handleSave}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: saved ? '#16A34A' : '#0B192C', color: 'white', border: 'none', borderRadius: 12, padding: '10px 16px', cursor: 'pointer', fontSize: 12, fontWeight: 700, width: '100%', transition: 'background-color 0.3s ease', marginTop: 4 }}
                      >
                        <Save style={{ width: 12, height: 12 }} />
                        {saved ? 'Saved ✓' : 'Save changes'}
                      </button>
                    </div>
                  </div>

                </div>
              </div>
            </motion.div>
          )}

          {/* ── Meta tab ──────────────────────────────────────────────────────── */}
          {activeTab === 'meta' && (
            <motion.div
              key="meta"
              custom={tabDir}
              initial={{ opacity: 0, x: -32 * tabDir }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 32 * tabDir }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              style={{ flex: 1, overflowY: 'auto', padding: '32px 40px' }}
            >
              <p style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 28px' }}>
                Project Information
              </p>
              <div style={{ maxWidth: 480, display: 'flex', flexDirection: 'column', gap: 22 }}>
                {/* Plant */}
                <div>
                  <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                    Plant
                  </label>
                  <select
                    value={localPlant}
                    onChange={e => { setLocalPlant(e.target.value); setSaved(false); }}
                    style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 12, padding: '10px 14px', outline: 'none', cursor: 'pointer', transition: 'border-color 0.15s' }}
                    onFocus={e => { e.currentTarget.style.borderColor = '#0090FF'; }}
                    onBlur={e => { e.currentTarget.style.borderColor = '#E2E8F0'; }}
                  >
                    <option value="">No plant</option>
                    {plants.map(p => (
                      <option key={p.id} value={p.name}>
                        {p.name}{p.description ? ` — ${p.description}` : ''}
                      </option>
                    ))}
                  </select>
                  <p style={{ fontSize: 10, color: '#94A3B8', margin: '6px 0 0', lineHeight: 1.4 }}>
                    Plant this project belongs to in the hierarchy.
                  </p>
                </div>

                {/* Area */}
                <div>
                  <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                    Label / Area
                  </label>
                  <select
                    value={localArea}
                    onChange={e => { setLocalArea(e.target.value); setSaved(false); }}
                    style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 12, padding: '10px 14px', outline: 'none', cursor: 'pointer', transition: 'border-color 0.15s' }}
                    onFocus={e => { e.currentTarget.style.borderColor = '#0090FF'; }}
                    onBlur={e => { e.currentTarget.style.borderColor = '#E2E8F0'; }}
                  >
                    <option value="">No label</option>
                    {areaLabels.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                  <p style={{ fontSize: 10, color: '#94A3B8', margin: '6px 0 0', lineHeight: 1.4 }}>
                    Area category to classify the project within the plant.
                  </p>
                </div>

                {/* Target database */}
                <div>
                  <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                    Target Database
                  </label>
                  {availableDatabases.length > 0 ? (
                    <select
                      value={localTargetDb}
                      onChange={e => { setLocalTargetDb(e.target.value); setSaved(false); }}
                      style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 12, padding: '10px 14px', outline: 'none', cursor: 'pointer', transition: 'border-color 0.15s', fontFamily: 'monospace' }}
                      onFocus={e => { e.currentTarget.style.borderColor = '#0090FF'; }}
                      onBlur={e => { e.currentTarget.style.borderColor = '#E2E8F0'; }}
                    >
                      {!availableDatabases.includes(localTargetDb) && (
                        <option value={localTargetDb}>{localTargetDb}</option>
                      )}
                      {availableDatabases.map(db => <option key={db} value={db}>{db}</option>)}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={localTargetDb}
                      onChange={e => { setLocalTargetDb(e.target.value); setSaved(false); }}
                      style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 12, padding: '10px 14px', outline: 'none', fontFamily: 'monospace' }}
                    />
                  )}
                  <p style={{ fontSize: 10, color: '#94A3B8', margin: '6px 0 0', lineHeight: 1.4 }}>
                    Sibling database this project's Mapping Audit / Information Mapping is sourced from. Fix this if it doesn't match the project's real line.
                  </p>
                </div>

                {/* Plan start + duration — drives the Time Plan Gantt */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                      Plan start date
                    </label>
                    <input
                      type="date"
                      value={localPlanStart}
                      onChange={e => { setLocalPlanStart(e.target.value); setSaved(false); }}
                      style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 12, padding: '10px 14px', outline: 'none' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                      Duration (weeks)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={52}
                      value={localPlanWeeks}
                      onChange={e => { setLocalPlanWeeks(Math.min(52, Math.max(1, parseInt(e.target.value, 10) || 1))); setSaved(false); }}
                      style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 12, padding: '10px 14px', outline: 'none' }}
                    />
                  </div>
                </div>

                <button
                  onClick={handleSave}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: saved ? '#16A34A' : '#0B192C', color: 'white', border: 'none', borderRadius: 12, padding: '11px 20px', cursor: 'pointer', fontSize: 12, fontWeight: 700, transition: 'background-color 0.3s ease', width: 'fit-content' }}
                >
                  <Save style={{ width: 13, height: 13 }} />
                  {saved ? 'Saved ✓' : 'Save changes'}
                </button>
              </div>
            </motion.div>
          )}

          {/* ── Findings tab ──────────────────────────────────────────────────── */}
          {activeTab === 'findings' && (
            <motion.div
              key="findings"
              custom={tabDir}
              initial={{ opacity: 0, x: 32 * tabDir }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -32 * tabDir }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
            >
              {/* ── Findings toolbar ──────────────────────────────────────────── */}
              <div style={{ padding: '16px 24px', borderBottom: '1px solid #F1F5F9', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0, flexWrap: 'wrap' }}>
                {/* Stats chips */}
                <div style={{ display: 'flex', gap: 8, flex: 1, flexWrap: 'wrap' }}>
                  {[
                    { key: 'all'      as const, label: 'All',       count: findings.length,                                  color: '#64748B' },
                    { key: 'open'     as const, label: 'Open',      count: findings.filter(f => f.status === 'open').length,      color: '#F87171' },
                    { key: 'in_review'as const, label: 'In Review', count: findings.filter(f => f.status === 'in_review').length, color: '#F59E0B' },
                    { key: 'resolved' as const, label: 'Resolved',  count: findings.filter(f => f.status === 'resolved').length,  color: '#10B981' },
                  ].map(({ key, label, count, color }) => (
                    <button
                      key={key}
                      onClick={() => setFilterStatus(key)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 5,
                        fontSize: 11, fontWeight: 700, border: '1.5px solid',
                        borderRadius: 9999, padding: '4px 12px', cursor: 'pointer',
                        transition: 'all 0.15s',
                        backgroundColor: filterStatus === key ? color + '15' : 'transparent',
                        borderColor:     filterStatus === key ? color + '60' : '#E2E8F0',
                        color:           filterStatus === key ? color : '#94A3B8',
                      }}
                    >
                      {label}
                      <span style={{ fontSize: 10, fontWeight: 800, backgroundColor: filterStatus === key ? color : '#E2E8F0', color: filterStatus === key ? 'white' : '#94A3B8', borderRadius: 9999, padding: '0 5px', minWidth: 16, textAlign: 'center' }}>
                        {count}
                      </span>
                    </button>
                  ))}
                  {criticalCount > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, color: '#F87171', backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 9999, padding: '4px 10px' }}>
                      <AlertTriangle style={{ width: 10, height: 10 }} />
                      {criticalCount} critical
                    </div>
                  )}
                </div>
                {/* Add button */}
                <button
                  onClick={() => setShowForm(v => !v)}
                  className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                >
                  <Plus style={{ width: 13, height: 13 }} />
                  New finding
                </button>
              </div>

              {/* ── New finding form ──────────────────────────────────────────── */}
              <AnimatePresence>
                {showForm && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    style={{ overflow: 'hidden', flexShrink: 0 }}
                  >
                    <div style={{ padding: '20px 24px', backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
                      <p style={{ fontSize: 9, fontWeight: 700, color: '#94A3B8', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 0 14px' }}>
                        Log finding
                      </p>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        {/* Title */}
                        <div style={{ gridColumn: '1 / -1' }}>
                          <input
                            autoFocus
                            type="text"
                            placeholder="Finding title *"
                            value={form.title}
                            onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                            onKeyDown={e => { if (e.key === 'Enter') handleAddFinding(); if (e.key === 'Escape') setShowForm(false); }}
                            style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '9px 12px', background: 'white', outline: 'none', boxSizing: 'border-box', transition: 'border-color 0.15s' }}
                            onFocus={e => { e.currentTarget.style.borderColor = '#0090FF'; }}
                            onBlur={e => { e.currentTarget.style.borderColor = '#E2E8F0'; }}
                          />
                        </div>
                        {/* Description */}
                        <div style={{ gridColumn: '1 / -1' }}>
                          <textarea
                            placeholder="Finding description (optional)"
                            value={form.description}
                            onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                            rows={2}
                            style={{ width: '100%', fontSize: 12, color: '#64748B', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '9px 12px', background: 'white', outline: 'none', resize: 'none', boxSizing: 'border-box', fontFamily: 'inherit', transition: 'border-color 0.15s' }}
                            onFocus={e => { e.currentTarget.style.borderColor = '#0090FF'; }}
                            onBlur={e => { e.currentTarget.style.borderColor = '#E2E8F0'; }}
                          />
                        </div>
                        {/* Category */}
                        <div>
                          <label style={{ display: 'block', fontSize: 9, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Category</label>
                          <select
                            value={form.category}
                            onChange={e => setForm(p => ({ ...p, category: e.target.value as FindingCategory }))}
                            style={{ width: '100%', fontSize: 12, fontWeight: 600, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 10px', background: 'white', outline: 'none', cursor: 'pointer' }}
                          >
                            <option value="trace_input">Trace Input</option>
                            <option value="database">Database</option>
                            <option value="configuration">Configuration</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        {/* Severity */}
                        <div>
                          <label style={{ display: 'block', fontSize: 9, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Severity</label>
                          <select
                            value={form.severity}
                            onChange={e => setForm(p => ({ ...p, severity: e.target.value as FindingSeverity }))}
                            style={{ width: '100%', fontSize: 12, fontWeight: 600, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 10px', background: 'white', outline: 'none', cursor: 'pointer' }}
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                            <option value="critical">Critical</option>
                          </select>
                        </div>
                      </div>
                      {/* Form actions */}
                      <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}
                          style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', background: 'transparent', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 16px', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                        <button
                          onClick={handleAddFinding}
                          disabled={!form.title.trim()}
                          className="bg-[#0B192C] hover:bg-slate-800 text-white rounded-xl px-5 py-2.5 text-xs font-bold transition-all active:scale-95 shadow-md"
                          style={{ opacity: form.title.trim() ? 1 : 0.4, cursor: form.title.trim() ? 'pointer' : 'not-allowed' }}
                        >
                          Log finding
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ── Findings list ─────────────────────────────────────────────── */}
              <div style={{ overflowY: 'auto', flex: 1, padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <AnimatePresence mode="popLayout">
                  {visibleFindings.length === 0 ? (
                    <motion.div
                      key="empty"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      style={{ textAlign: 'center', padding: '48px 0' }}
                    >
                      <div style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
                        <FileText style={{ width: 22, height: 22, color: '#CBD5E1' }} />
                      </div>
                      <p style={{ fontSize: 13, fontWeight: 700, color: '#CBD5E1', margin: 0 }}>
                        {filterStatus === 'all' ? 'No findings logged' : `No findings "${STATUS_META[filterStatus as FindingStatus]?.label}"`}
                      </p>
                      <p style={{ fontSize: 11, color: '#E2E8F0', margin: '6px 0 0' }}>
                        {filterStatus === 'all' ? 'Add findings from the trace input or the database.' : 'Change the filter to see other statuses.'}
                      </p>
                    </motion.div>
                  ) : (
                    visibleFindings.map(finding => {
                      const cat = CATEGORY_META[finding.category];
                      const sev = SEVERITY_META[finding.severity];
                      const sts = STATUS_META[finding.status];
                      const fdate = new Date(finding.createdAt).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
                      return (
                        <motion.div
                          key={finding.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: -12 }}
                          layout
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="group/finding"
                          style={{
                            border: '1px solid #E2E8F0',
                            borderLeft: `4px solid ${sev.color}`,
                            borderRadius: 12,
                            padding: '14px 16px',
                            backgroundColor: 'white',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          {/* Finding header */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', margin: 0 }}>{finding.title}</p>
                              {finding.description && (
                                <p style={{ fontSize: 11, color: '#64748B', margin: '5px 0 0', lineHeight: 1.55 }}>{finding.description}</p>
                              )}
                            </div>
                            {/* Delete button */}
                            <button
                              onClick={() => handleDeleteFinding(finding.id)}
                              className="opacity-0 group-hover/finding:opacity-100"
                              style={{ width: 24, height: 24, borderRadius: 6, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', cursor: 'pointer', color: '#CBD5E1', transition: 'all 0.15s', flexShrink: 0 }}
                              onMouseEnter={e => { e.currentTarget.style.color = '#dc2626'; e.currentTarget.style.backgroundColor = '#fef2f2'; }}
                              onMouseLeave={e => { e.currentTarget.style.color = '#CBD5E1'; e.currentTarget.style.backgroundColor = 'transparent'; }}
                            >
                              <X style={{ width: 11, height: 11 }} />
                            </button>
                          </div>

                          {/* Finding footer */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {/* Category badge */}
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 9, fontWeight: 700, color: cat.color, backgroundColor: cat.bg, borderRadius: 9999, padding: '2px 8px', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                              <cat.Icon style={{ width: 9, height: 9 }} />
                              {cat.label}
                            </span>
                            {/* Severity badge */}
                            <span style={{ fontSize: 9, fontWeight: 800, color: sev.color, backgroundColor: sev.bg, borderRadius: 9999, padding: '2px 8px', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                              {sev.label}
                            </span>
                            {/* Status chip — clickable to cycle */}
                            <button
                              onClick={() => handleCycleStatus(finding.id)}
                              title="Click to change status"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 9, fontWeight: 700, color: sts.color, backgroundColor: sts.color + '15', border: `1px solid ${sts.color}40`, borderRadius: 9999, padding: '2px 9px', cursor: 'pointer', letterSpacing: '0.04em', textTransform: 'uppercase', transition: 'all 0.15s' }}
                            >
                              <Circle style={{ width: 5, height: 5, fill: sts.color, stroke: 'none' }} />
                              {sts.label}
                              <ChevronRight style={{ width: 8, height: 8, opacity: 0.6 }} />
                            </button>
                            {/* Date */}
                            <span style={{ fontSize: 9, color: '#CBD5E1', fontWeight: 600, marginLeft: 'auto' }}>{fdate}</span>
                          </div>
                        </motion.div>
                      );
                    })
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {showConfetti && (
        <ConfettiOverlay onComplete={() => { setShowConfetti(false); onClose(); }} />
      )}
    </div>
  );
}

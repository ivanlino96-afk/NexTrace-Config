import { motion } from 'motion/react';
import { X, Settings } from 'lucide-react';
import { NHCProject } from './CreateProjectModal';

interface Props {
  projects: NHCProject[];
  availableDatabases: string[];
  onUpdateProject: (updated: NHCProject) => void;
  onClose: () => void;
}

export default function ReportSettingsModal({ projects, availableDatabases, onUpdateProject, onClose }: Props) {
  const setTargetDb = (project: NHCProject, targetDb: string) => {
    onUpdateProject({ ...project, targetDb });
  };

  const setManualEnabled = (project: NHCProject, enabled: boolean) => {
    const current = project.manualMachines ?? { enabled: false, total: 0, mapped: 0 };
    onUpdateProject({ ...project, manualMachines: { ...current, enabled } });
  };

  const setManualValue = (project: NHCProject, field: 'total' | 'mapped', value: number) => {
    const current = project.manualMachines ?? { enabled: true, total: 0, mapped: 0 };
    onUpdateProject({ ...project, manualMachines: { ...current, enabled: true, [field]: Math.max(0, value) } });
  };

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
        style={{ maxWidth: 720, maxHeight: '85vh', border: '1px solid #E2E8F0', boxShadow: '0 24px 64px rgba(0,0,0,0.18)' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Settings style={{ width: 18, height: 18, color: '#0284C7' }} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0F172A' }}>Report Settings</h2>
              <p style={{ margin: 0, fontSize: 11, color: '#94A3B8' }}>Map each project to the database its machine counts come from</p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', cursor: 'pointer', color: '#94A3B8' }}
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        <div style={{ padding: '18px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {projects.length === 0 && (
            <p style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center', padding: '24px 0' }}>No projects yet — create one first.</p>
          )}

          {projects.map(project => {
            const manual = project.manualMachines;
            return (
              <div key={project.id} style={{ border: '1px solid #E2E8F0', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: '#0F172A' }}>{project.name}</p>
                    {project.area && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#0090FF', backgroundColor: '#EFF6FF', borderRadius: 999, padding: '2px 9px' }}>{project.area}</span>
                    )}
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: '#475569', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={manual?.enabled ?? false}
                      onChange={e => setManualEnabled(project, e.target.checked)}
                    />
                    Enter machine counts manually
                  </label>
                </div>

                {manual?.enabled ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 9.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Total machines</label>
                      <input
                        type="number"
                        min={0}
                        value={manual.total}
                        onChange={e => setManualValue(project, 'total', parseInt(e.target.value, 10) || 0)}
                        style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, fontWeight: 700, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 12px', outline: 'none' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 9.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Machines mapped</label>
                      <input
                        type="number"
                        min={0}
                        value={manual.mapped}
                        onChange={e => setManualValue(project, 'mapped', parseInt(e.target.value, 10) || 0)}
                        style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, fontWeight: 700, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 12px', outline: 'none' }}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label style={{ display: 'block', fontSize: 9.5, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>Target database (Mapping Audit source)</label>
                    {availableDatabases.length > 0 ? (
                      <select
                        value={project.targetDb}
                        onChange={e => setTargetDb(project, e.target.value)}
                        style={{ width: '100%', fontSize: 13, fontWeight: 600, color: '#0F172A', backgroundColor: 'white', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 12px', outline: 'none', cursor: 'pointer', fontFamily: 'monospace' }}
                      >
                        {!availableDatabases.includes(project.targetDb) && (
                          <option value={project.targetDb}>{project.targetDb}</option>
                        )}
                        {availableDatabases.map(db => <option key={db} value={db}>{db}</option>)}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={project.targetDb}
                        onChange={e => setTargetDb(project, e.target.value)}
                        style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, fontWeight: 600, color: '#0F172A', border: '1.5px solid #E2E8F0', borderRadius: 10, padding: '8px 12px', outline: 'none', fontFamily: 'monospace' }}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ padding: '14px 24px', borderTop: '1px solid #F1F5F9', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
          <button
            onClick={onClose}
            style={{ backgroundColor: '#0B192C', color: 'white', border: 'none', borderRadius: 12, padding: '10px 20px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}

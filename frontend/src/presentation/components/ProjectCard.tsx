import { useState } from 'react';
import { motion } from 'motion/react';
import { Trash2, FolderOpen } from 'lucide-react';
import { NHCProject } from './CreateProjectModal';

export const PROJECT_GRID_COLS = '2.5fr 1fr 1.8fr 1.4fr 1fr 44px';

interface Props {
  project: NHCProject;
  onDelete: (id: string) => void;
  onOpenDetail: () => void;
}

function coverageStatusOf(pct: number) {
  if (pct >= 80) return { statColor: '#16a34a', statBg: '#f0fdf4' };
  if (pct >= 50) return { statColor: '#0090FF', statBg: '#eff6ff' };
  return            { statColor: '#dc2626', statBg: '#fef2f2' };
}

function implStatusOf(impl: number) {
  if (impl === 100) return { label: 'Completado',  color: '#10B981', bg: '#ECFDF5' };
  if (impl >= 80)   return { label: 'Óptimo',      color: '#16a34a', bg: '#f0fdf4' };
  if (impl >= 25)   return { label: 'In Progress', color: '#0090FF', bg: '#eff6ff' };
  if (impl > 0)     return { label: 'Sin iniciar', color: '#94A3B8', bg: '#f8fafc' };
  return                   { label: 'Sin iniciar', color: '#94A3B8', bg: '#f8fafc' };
}

export default function ProjectCard({ project, onDelete, onOpenDetail }: Props) {
  const [hovered, setHovered] = useState(false);

  const impl       = project.implementationPercent ?? 0;
  const coverage   = coverageStatusOf(project.coveragePercent);
  const implStatus = implStatusOf(impl);

  const date = new Date(project.createdAt).toLocaleDateString('es-MX', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  const machines = [
    { label: 'Total',   value: project.totalMachines,      color: '#0F172A',          bg: '#F8FAFC'       },
    { label: 'Config.', value: project.registeredMachines, color: coverage.statColor, bg: coverage.statBg },
    { label: 'Pend.',   value: project.missingMachines,    color: '#94A3B8',          bg: '#F8FAFC'       },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -10 }}
      layout
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="group"
      style={{
        display: 'grid',
        gridTemplateColumns: PROJECT_GRID_COLS,
        alignItems: 'center',
        borderBottom: '1px solid #F8FAFC',
        borderLeft: `3px solid ${hovered ? implStatus.color : 'transparent'}`,
        backgroundColor: hovered ? '#F8FAFC' : 'white',
        cursor: 'pointer',
        transition: 'background-color 0.12s ease, border-left-color 0.12s ease',
      }}
      onClick={onOpenDetail}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* ── Col 1: Proyecto ────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '13px 16px' }}>
        <div style={{
          width: 34, height: 34, borderRadius: 10, flexShrink: 0,
          backgroundColor: hovered ? implStatus.bg : '#F1F5F9',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'background-color 0.12s ease',
        }}>
          <FolderOpen style={{ width: 15, height: 15, color: hovered ? implStatus.color : '#94A3B8' }} />
        </div>
        <div style={{ minWidth: 0 }}>
          <p style={{
            fontSize: 13, fontWeight: 800, color: '#0F172A', margin: 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {project.name}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
            {project.plant && (
              <span style={{
                fontSize: 9, fontWeight: 700, color: '#334155',
                backgroundColor: '#F1F5F9', borderRadius: 20, padding: '1px 8px',
                letterSpacing: '0.04em',
              }}>
                {project.plant}
              </span>
            )}
            {project.area && (
              <span style={{
                fontSize: 9, fontWeight: 700, color: '#0090FF',
                backgroundColor: '#EFF6FF', borderRadius: 20, padding: '1px 8px',
                letterSpacing: '0.04em',
              }}>
                {project.area}
              </span>
            )}
            <span style={{ fontSize: 10, color: '#94A3B8', fontFamily: 'monospace' }}>
              {project.targetDb}
            </span>
          </div>
        </div>
      </div>

      {/* ── Col 2: Implementación ──────────────────────────── */}
      <div style={{ padding: '13px 8px' }}>
        <p style={{ fontSize: 19, fontWeight: 900, color: implStatus.color, margin: 0, lineHeight: 1 }}>
          {impl}%
        </p>
        <div style={{ marginTop: 5, height: 3, backgroundColor: '#F1F5F9', borderRadius: 9999, overflow: 'hidden' }}>
          <div style={{
            height: '100%', borderRadius: 9999, backgroundColor: implStatus.color,
            width: `${impl}%`, transition: 'width 0.5s ease-out',
          }} />
        </div>
      </div>

      {/* ── Col 3: Máquinas ────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 5, padding: '13px 8px' }}>
        {machines.map(({ label, value, color, bg }) => (
          <div key={label} style={{
            flex: 1, textAlign: 'center', backgroundColor: bg, borderRadius: 8, padding: '5px 2px',
          }}>
            <p style={{ fontSize: 15, fontWeight: 800, color, margin: 0, lineHeight: 1 }}>{value}</p>
            <p style={{
              fontSize: 7, color: '#94A3B8', margin: '3px 0 0',
              fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em',
            }}>
              {label}
            </p>
          </div>
        ))}
      </div>

      {/* ── Col 4: Estado ──────────────────────────────────── */}
      <div style={{ padding: '13px 8px' }}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', gap: 5,
          fontSize: 9, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: implStatus.color, backgroundColor: implStatus.bg,
          border: `1px solid ${implStatus.color}40`,
          borderRadius: 9999, padding: '4px 10px',
        }}>
          <span style={{
            width: 5, height: 5, borderRadius: '50%',
            backgroundColor: implStatus.color, flexShrink: 0,
          }} />
          {implStatus.label}
        </span>
      </div>

      {/* ── Col 6: Fecha ───────────────────────────────────── */}
      <div style={{ padding: '13px 8px' }}>
        <span style={{ fontSize: 10, color: '#94A3B8', fontWeight: 600 }}>{date}</span>
      </div>

      {/* ── Col 7: Acciones ────────────────────────────────── */}
      <div style={{ padding: '13px 8px', display: 'flex', justifyContent: 'center' }}>
        <button
          onClick={e => { e.stopPropagation(); onDelete(project.id); }}
          className="opacity-0 group-hover:opacity-100"
          style={{
            width: 26, height: 26, borderRadius: 8, border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'transparent', cursor: 'pointer', color: '#CBD5E1',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = '#dc2626'; e.currentTarget.style.backgroundColor = '#fef2f2'; }}
          onMouseLeave={e => { e.currentTarget.style.color = '#CBD5E1'; e.currentTarget.style.backgroundColor = 'transparent'; }}
          title="Eliminar proyecto"
        >
          <Trash2 style={{ width: 12, height: 12 }} />
        </button>
      </div>
    </motion.div>
  );
}

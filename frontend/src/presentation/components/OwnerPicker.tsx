import { useState, useRef, useEffect } from 'react';

export interface TeamMember {
  name: string;
  photo?: string;
}

export const TEAM_MEMBERS: TeamMember[] = [
  { name: 'Ivan Lino', photo: '/avatars/ivan-lino.jpg' },
  { name: 'Grisel Frayre', photo: '/avatars/grisel-frayre.jpg' },
  { name: 'Mario Pardo', photo: '/avatars/mario-pardo.jpg' },
  { name: 'Enrique Vergara' },
  { name: 'Leonel Cisneros' },
];

function initials(name: string): string {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

export function Avatar({ member, size }: { member?: TeamMember; size: number }) {
  if (!member) {
    return <div style={{ width: size, height: size, borderRadius: '50%', backgroundColor: '#E2E8F0', flexShrink: 0 }} />;
  }
  if (member.photo) {
    return (
      <img
        src={member.photo}
        alt={member.name}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
      />
    );
  }
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', backgroundColor: '#0B192C', color: 'white', fontSize: size * 0.4, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {initials(member.name)}
    </div>
  );
}

interface Props {
  value: string;
  onChange: (name: string) => void;
}

export default function OwnerPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const current = TEAM_MEMBERS.find(m => m.name === value);

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', gap: 5, border: '1px solid #E2E8F0', borderRadius: 999, padding: '2px 8px 2px 2px', backgroundColor: 'white', cursor: 'pointer', fontSize: 10.5, fontWeight: 700, color: '#475569', width: 112 }}
      >
        <Avatar member={current} size={20} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>
          {current ? current.name.split(' ')[0] : 'Owner'}
        </span>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '110%', left: 0, zIndex: 50, backgroundColor: 'white', border: '1px solid #E2E8F0', borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,0.12)', padding: 6, minWidth: 190 }}>
          {TEAM_MEMBERS.map(m => (
            <button
              key={m.name}
              type="button"
              onClick={() => { onChange(m.name); setOpen(false); }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', border: 'none', background: value === m.name ? '#EFF6FF' : 'transparent', borderRadius: 8, padding: '6px 8px', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#0F172A', textAlign: 'left' }}
            >
              <Avatar member={m} size={24} />
              {m.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

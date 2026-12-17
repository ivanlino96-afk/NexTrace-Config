import { useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { X, Plus, Trash2, Loader2, Factory, Users, MapPin } from 'lucide-react';
import { HierarchyPlant, HierarchyClient, HierarchyArea } from '../../domain/entities';
import { useHierarchyViewModel } from '../viewmodels/useHierarchyViewModel';
import { ToastType } from './Toast';

interface ManageHierarchyModalProps {
  onClose: () => void;
  onToast: (message: string, type: ToastType) => void;
}

export default function ManageHierarchyModal({ onClose, onToast }: ManageHierarchyModalProps) {
  const vm = useHierarchyViewModel({ showToast: onToast });
  const [selectedPlantId, setSelectedPlantId] = useState<number | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);

  const selectPlant = (id: number) => {
    setSelectedPlantId(id);
    setSelectedClientId(null);
    vm.loadClients(id);
  };

  const selectClient = (id: number) => {
    setSelectedClientId(id);
    vm.loadAreas(id);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-4xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/30">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-sky-100 dark:bg-sky-950/50 rounded-xl flex items-center justify-center">
              <Factory className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h3 className="text-xs font-black text-slate-800 dark:text-white tracking-tight uppercase">Manage Hierarchy</h3>
              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Plant / Client / Area</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer">
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800 max-h-[70vh] overflow-y-auto sm:overflow-visible sm:h-[420px]">
          <HierarchyColumn
            icon={<Factory className="w-3.5 h-3.5" />}
            title="Plants"
            items={vm.plants.map(p => ({ id: p.id, label: p.name }))}
            selectedId={selectedPlantId}
            onSelect={selectPlant}
            onCreate={(name) => vm.createPlant(name)}
            onDelete={(id) => vm.deletePlant(id)}
            placeholder="New plant name..."
          />
          <HierarchyColumn
            icon={<Users className="w-3.5 h-3.5" />}
            title="Clients"
            items={vm.clients.map(c => ({ id: c.id, label: c.name }))}
            selectedId={selectedClientId}
            onSelect={selectClient}
            onCreate={(name) => selectedPlantId != null && vm.createClient(selectedPlantId, name)}
            onDelete={(id) => vm.deleteClient(id)}
            placeholder="New client name..."
            disabled={selectedPlantId == null}
            disabledHint="Select a plant first"
          />
          <HierarchyColumn
            icon={<MapPin className="w-3.5 h-3.5" />}
            title="Areas"
            items={vm.areas.map(a => ({ id: a.id, label: a.name, sublabel: a.database_name }))}
            selectedId={null}
            onSelect={() => {}}
            onCreate={() => {}}
            onDelete={(id) => vm.deleteArea(id)}
            placeholder=""
            disabled={selectedClientId == null}
            disabledHint="Select a client first"
            renderCreate={selectedClientId != null ? (
              <AreaCreateForm onCreate={(name, dbName) => vm.createArea(selectedClientId, name, dbName)} />
            ) : null}
          />
        </div>
      </motion.div>
    </div>
  );
}

interface HierarchyItem {
  id: number;
  label: string;
  sublabel?: string;
}

interface HierarchyColumnProps {
  icon: ReactNode;
  title: string;
  items: HierarchyItem[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onCreate: (name: string) => void;
  onDelete: (id: number) => void;
  placeholder: string;
  disabled?: boolean;
  disabledHint?: string;
  renderCreate?: ReactNode;
}

function HierarchyColumn({
  icon, title, items, selectedId, onSelect, onCreate, onDelete, placeholder, disabled, disabledHint, renderCreate,
}: HierarchyColumnProps) {
  const [newName, setNewName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setSubmitting(true);
    try {
      await onCreate(newName.trim());
      setNewName('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 flex items-center gap-1.5 text-slate-400">
        {icon}
        <span className="text-[10px] font-bold uppercase tracking-widest">{title}</span>
      </div>
      <div className="flex-1 overflow-y-auto px-3 space-y-1">
        {disabled ? (
          <p className="text-[10px] text-slate-400 font-semibold px-1.5 py-2">{disabledHint}</p>
        ) : items.length === 0 ? (
          <p className="text-[10px] text-slate-400 font-semibold px-1.5 py-2">No records yet.</p>
        ) : (
          items.map(item => (
            <div
              key={item.id}
              className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition-all ${
                selectedId === item.id
                  ? 'bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
              onClick={() => onSelect(item.id)}
            >
              <div className="flex-1 min-w-0">
                <p className={`text-[11px] font-bold truncate ${selectedId === item.id ? 'text-sky-700 dark:text-sky-300' : 'text-slate-700 dark:text-slate-200'}`}>{item.label}</p>
                {item.sublabel && <p className="text-[9px] text-slate-400 font-mono truncate">{item.sublabel}</p>}
              </div>
              {confirmDeleteId === item.id ? (
                <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                  <button onClick={() => { onDelete(item.id); setConfirmDeleteId(null); }} className="text-[9px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer">Delete</button>
                  <button onClick={() => setConfirmDeleteId(null)} className="text-[9px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer">Cancel</button>
                </div>
              ) : (
                <button onClick={e => { e.stopPropagation(); setConfirmDeleteId(item.id); }} className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-rose-500 text-slate-400 transition-all shrink-0 cursor-pointer">
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {renderCreate !== undefined ? (
        <div className="p-3 border-t border-slate-100 dark:border-slate-800">{renderCreate}</div>
      ) : !disabled && (
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
          <input
            type="text" value={newName} onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
            placeholder={placeholder}
            className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100"
          />
          <button
            onClick={handleCreate} disabled={submitting || !newName.trim()}
            className="p-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}

function AreaCreateForm({ onCreate }: { onCreate: (name: string, dbName: string) => void }) {
  const [name, setName] = useState('');
  const [dbName, setDbName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async () => {
    if (!name.trim() || !dbName.trim()) return;
    setSubmitting(true);
    try {
      await onCreate(name.trim(), dbName.trim());
      setName('');
      setDbName('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <input
        type="text" value={name} onChange={e => setName(e.target.value)}
        placeholder="New area name..."
        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100"
      />
      <div className="flex items-center gap-1.5">
        <input
          type="text" value={dbName} onChange={e => setDbName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
          placeholder="Database name..."
          className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-[11px] font-semibold focus:outline-none focus:border-sky-500 transition-all text-slate-800 dark:text-slate-100"
        />
        <button
          onClick={handleCreate} disabled={submitting || !name.trim() || !dbName.trim()}
          className="p-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}

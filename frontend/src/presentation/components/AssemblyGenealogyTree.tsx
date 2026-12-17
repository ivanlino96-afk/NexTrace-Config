import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Cpu, ChevronDown, Pencil, Plus, Check, X, Compass, AlertTriangle } from 'lucide-react';
import { AssemblyDef } from '../../domain/entities';
import { CustomDropdown } from './CustomDropdown';

interface TreeNodeData {
  assembly: AssemblyDef;
  children: TreeNodeData[];
}

interface EditForm {
  name: string;
  description: string;
  parent: string;
  mainSerial: boolean;
  serialLength: string;
}

interface ChildForm {
  name: string;
  description: string;
  mainSerial: boolean;
  serialLength: string;
}

interface Props {
  assemblies: AssemblyDef[];
  onAddAssembly: (def: Omit<AssemblyDef, 'id'>) => Promise<string>;
  onUpdateAssembly: (id: number, def: Omit<AssemblyDef, 'id'>) => Promise<AssemblyDef>;
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

const emptyChildForm: ChildForm = { name: '', description: '', mainSerial: true, serialLength: '12' };

function buildTree(assemblies: AssemblyDef[]): TreeNodeData[] {
  const byName = new Map(assemblies.map((a) => [a.Name, a]));
  const childrenByParent = new Map<string, AssemblyDef[]>();
  const roots: AssemblyDef[] = [];

  for (const a of assemblies) {
    if (a.Parent && byName.has(a.Parent)) {
      const siblings = childrenByParent.get(a.Parent) ?? [];
      siblings.push(a);
      childrenByParent.set(a.Parent, siblings);
    } else {
      roots.push(a);
    }
  }

  const build = (a: AssemblyDef, ancestors: Set<string>): TreeNodeData => ({
    assembly: a,
    children: (childrenByParent.get(a.Name) ?? [])
      .filter((c) => !ancestors.has(c.Name))
      .map((c) => build(c, new Set(ancestors).add(c.Name))),
  });

  return roots.map((r) => build(r, new Set([r.Name])));
}

export function getDescendantNames(assemblies: AssemblyDef[], name: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const a of assemblies) {
    if (a.Parent) {
      const list = childrenByParent.get(a.Parent) ?? [];
      list.push(a.Name);
      childrenByParent.set(a.Parent, list);
    }
  }
  const result = new Set<string>();
  const stack = [...(childrenByParent.get(name) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    if (result.has(n)) continue;
    result.add(n);
    stack.push(...(childrenByParent.get(n) ?? []));
  }
  return result;
}

export default function AssemblyGenealogyTree({ assemblies, onAddAssembly, onUpdateAssembly, onToast }: Props) {
  const tree = useMemo(() => buildTree(assemblies), [assemblies]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const [addingChildFor, setAddingChildFor] = useState<string | null>(null);
  const [childForm, setChildForm] = useState<ChildForm>(emptyChildForm);
  const [childSaving, setChildSaving] = useState(false);

  const toggle = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const startEdit = (assembly: AssemblyDef) => {
    setAddingChildFor(null);
    setEditingId(assembly.id);
    setEditForm({
      name: assembly.Name,
      description: assembly.Description,
      parent: assembly.Parent ?? '',
      mainSerial: assembly.MainSerial === 1,
      serialLength: assembly.SerialLength !== null ? String(assembly.SerialLength) : '',
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
  };

  const saveEdit = async (assembly: AssemblyDef) => {
    if (!editForm) return;
    const processedName = editForm.name.trim().toUpperCase().replace(/\s/g, '_');
    if (!processedName) {
      onToast('Component Name cannot be empty', 'error');
      return;
    }
    if (processedName.length > 5) {
      onToast('Component Name must be 5 characters or fewer', 'error');
      return;
    }
    setEditSaving(true);
    try {
      await onUpdateAssembly(assembly.id, {
        Name: processedName,
        Description: editForm.description.trim() || 'No description',
        Parent: editForm.parent || null,
        MainSerial: editForm.mainSerial ? 1 : 0,
        SerialLength: editForm.serialLength ? parseInt(editForm.serialLength) || null : null,
      });
      onToast(`Component '${processedName}' updated`, 'success');
      cancelEdit();
    } catch {
      // toast handled upstream
    } finally {
      setEditSaving(false);
    }
  };

  const startAddChild = (parentName: string) => {
    cancelEdit();
    setAddingChildFor(parentName);
    setChildForm(emptyChildForm);
    setExpanded((prev) => new Set(prev).add(parentName));
  };

  const cancelAddChild = () => {
    setAddingChildFor(null);
    setChildForm(emptyChildForm);
  };

  const saveAddChild = async (parentName: string) => {
    const processedName = childForm.name.trim().toUpperCase().replace(/\s/g, '_');
    if (!processedName) {
      onToast('Component Name cannot be empty', 'error');
      return;
    }
    if (processedName.length > 5) {
      onToast('Component Name must be 5 characters or fewer', 'error');
      return;
    }
    setChildSaving(true);
    try {
      await onAddAssembly({
        Name: processedName,
        Description: childForm.description.trim() || 'No description',
        Parent: parentName,
        MainSerial: childForm.mainSerial ? 1 : 0,
        SerialLength: childForm.serialLength ? parseInt(childForm.serialLength) || null : null,
      });
      onToast(`Component '${processedName}' added under ${parentName}`, 'success');
      cancelAddChild();
    } catch {
      // toast handled upstream
    } finally {
      setChildSaving(false);
    }
  };

  if (assemblies.length === 0) {
    return (
      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl py-8 text-center text-slate-400 text-xs">
        No components registered yet
      </div>
    );
  }

  const rootCount = assemblies.filter((a) => !a.Parent).length;

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
      <div className="max-h-[65vh] overflow-y-auto py-1">
        {tree.map((node) => (
          <TreeNode
            key={node.assembly.Name}
            node={node}
            depth={0}
            expanded={expanded}
            onToggle={toggle}
            assemblies={assemblies}
            editingId={editingId}
            editForm={editForm}
            setEditForm={setEditForm}
            editSaving={editSaving}
            onStartEdit={startEdit}
            onCancelEdit={cancelEdit}
            onSaveEdit={saveEdit}
            addingChildFor={addingChildFor}
            childForm={childForm}
            setChildForm={setChildForm}
            childSaving={childSaving}
            onStartAddChild={startAddChild}
            onCancelAddChild={cancelAddChild}
            onSaveAddChild={saveAddChild}
          />
        ))}
      </div>
      <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-mono">
          {rootCount} root component{rootCount !== 1 ? 's' : ''}
        </span>
      </div>
    </div>
  );
}

interface TreeNodeProps {
  key?: string;
  node: TreeNodeData;
  depth: number;
  expanded: Set<string>;
  onToggle: (name: string) => void;
  assemblies: AssemblyDef[];
  editingId: number | null;
  editForm: EditForm | null;
  setEditForm: (f: EditForm) => void;
  editSaving: boolean;
  onStartEdit: (assembly: AssemblyDef) => void;
  onCancelEdit: () => void;
  onSaveEdit: (assembly: AssemblyDef) => void;
  addingChildFor: string | null;
  childForm: ChildForm;
  setChildForm: (f: ChildForm) => void;
  childSaving: boolean;
  onStartAddChild: (parentName: string) => void;
  onCancelAddChild: () => void;
  onSaveAddChild: (parentName: string) => void;
}

function TreeNode({
  node,
  depth,
  expanded,
  onToggle,
  assemblies,
  editingId,
  editForm,
  setEditForm,
  editSaving,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  addingChildFor,
  childForm,
  setChildForm,
  childSaving,
  onStartAddChild,
  onCancelAddChild,
  onSaveAddChild,
}: TreeNodeProps) {
  const { assembly, children } = node;
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(assembly.Name);
  const isEditing = editingId === assembly.id;
  const isAddingChild = addingChildFor === assembly.Name;
  const paddingLeft = `${1 + depth * 1.25}rem`;

  const parentOptions = useMemo(() => {
    const excluded = getDescendantNames(assemblies, assembly.Name);
    excluded.add(assembly.Name);
    return [
      { value: '', label: 'No Parent Component', sublabel: 'Root Assembly Component' },
      ...assemblies
        .filter((a) => !excluded.has(a.Name))
        .map((a) => ({ value: a.Name, label: a.Name, sublabel: a.Description })),
    ];
  }, [assemblies, assembly.Name]);

  return (
    <div>
      {isEditing && editForm ? (
        <div
          className="border-b border-slate-100 dark:border-slate-800 last:border-0 bg-indigo-50/40 dark:bg-indigo-950/10 px-4 py-3 space-y-2.5"
          style={{ paddingLeft }}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Name</label>
              <input
                type="text"
                maxLength={5}
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none focus:border-indigo-500 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Serial Length</label>
              <input
                type="number"
                value={editForm.serialLength}
                onChange={(e) => setEditForm({ ...editForm, serialLength: e.target.value })}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-indigo-500 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Description</label>
            <input
              type="text"
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-indigo-500 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Parent Component</label>
            <CustomDropdown
              options={parentOptions}
              selectedValue={editForm.parent}
              onSelect={(val) => setEditForm({ ...editForm, parent: val })}
              placeholder="No Parent Component"
              searchPlaceholder="Search components..."
              icon={<Compass className="w-3.5 h-3.5 text-indigo-500" />}
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id={`edit-main-serial-${assembly.id}`}
              checked={editForm.mainSerial}
              onChange={(e) => setEditForm({ ...editForm, mainSerial: e.target.checked })}
              className="rounded border-slate-200 focus:ring-indigo-600 text-indigo-600"
            />
            <label htmlFor={`edit-main-serial-${assembly.id}`} className="font-semibold text-slate-600 dark:text-slate-400 text-xs">
              Is Main Serial? (MainSerial = 1)
            </label>
          </div>

          {editForm.name.trim().toUpperCase().replace(/\s/g, '_') !== assembly.Name && (
            <div className="flex items-start gap-1.5 text-[10px] text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              <span>Renaming does not update existing references in production groups.</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSaveEdit(assembly)}
              disabled={editSaving}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-50"
            >
              <Check className="w-3 h-3" /> {editSaving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onCancelEdit}
              disabled={editSaving}
              className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95"
            >
              <X className="w-3 h-3" /> Cancel
            </button>
          </div>
        </div>
      ) : (
        <div
          className="group w-full flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          style={{ paddingLeft }}
        >
          <button
            type="button"
            onClick={() => hasChildren && onToggle(assembly.Name)}
            className={`flex items-center gap-2 flex-1 min-w-0 text-left ${hasChildren ? 'cursor-pointer' : 'cursor-default'}`}
          >
            {hasChildren ? (
              <ChevronDown
                className="w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200"
                style={{ transform: isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)' }}
              />
            ) : (
              <span className="w-3.5 h-3.5 shrink-0" />
            )}
            <Cpu className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="font-mono font-bold text-xs text-indigo-600 dark:text-indigo-400 shrink-0">{assembly.Name}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{assembly.Description}</span>
            {assembly.MainSerial === 1 && (
              <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 rounded-full px-2 py-0.5 shrink-0">
                MAIN
              </span>
            )}
            {assembly.SerialLength !== null && (
              <span className="text-[9px] font-bold text-slate-400 font-mono shrink-0">len:{assembly.SerialLength}</span>
            )}
            {hasChildren && (
              <span className="ml-auto text-[10px] font-bold text-slate-400 font-mono shrink-0">
                {children.length} child{children.length !== 1 ? 'ren' : ''}
              </span>
            )}
          </button>

          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={() => onStartEdit(assembly)}
              title="Edit component"
              className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStartAddChild(assembly.Name)}
              title="Add child component"
              className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/30 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {isAddingChild && (
          <motion.div
            initial={{ opacity: 0, y: -8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -8, height: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="overflow-hidden"
          >
            <div
              className="border-b border-slate-100 dark:border-slate-800 bg-sky-50/40 dark:bg-sky-950/10 px-4 py-3 space-y-2.5"
              style={{ paddingLeft: `${1 + (depth + 1) * 1.25}rem` }}
            >
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                <Compass className="w-3 h-3" />
                <span>Parent: {assembly.Name}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Name</label>
                  <input
                    type="text"
                    maxLength={5}
                    value={childForm.name}
                    onChange={(e) => setChildForm({ ...childForm, name: e.target.value })}
                    placeholder="e.g. UJLBL"
                    autoFocus
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none focus:border-sky-500 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Serial Length</label>
                  <input
                    type="number"
                    value={childForm.serialLength}
                    onChange={(e) => setChildForm({ ...childForm, serialLength: e.target.value })}
                    placeholder="12"
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-sky-500 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold tracking-widest text-slate-400 uppercase block">Description</label>
                <input
                  type="text"
                  value={childForm.description}
                  onChange={(e) => setChildForm({ ...childForm, description: e.target.value })}
                  placeholder="e.g. Upper Jacket Label"
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-sky-500 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={`child-main-serial-${assembly.Name}`}
                  checked={childForm.mainSerial}
                  onChange={(e) => setChildForm({ ...childForm, mainSerial: e.target.checked })}
                  className="rounded border-slate-200 focus:ring-sky-600 text-sky-600"
                />
                <label htmlFor={`child-main-serial-${assembly.Name}`} className="font-semibold text-slate-600 dark:text-slate-400 text-xs">
                  Is Main Serial? (MainSerial = 1)
                </label>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onSaveAddChild(assembly.Name)}
                  disabled={childSaving}
                  className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-50"
                >
                  <Check className="w-3 h-3" /> {childSaving ? 'Registering…' : 'Add Child'}
                </button>
                <button
                  type="button"
                  onClick={onCancelAddChild}
                  disabled={childSaving}
                  className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-all active:scale-95"
                >
                  <X className="w-3 h-3" /> Cancel
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {hasChildren && isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: -8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -8, height: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="overflow-hidden"
          >
            {children.map((child) => (
              <TreeNode
                key={child.assembly.Name}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                onToggle={onToggle}
                assemblies={assemblies}
                editingId={editingId}
                editForm={editForm}
                setEditForm={setEditForm}
                editSaving={editSaving}
                onStartEdit={onStartEdit}
                onCancelEdit={onCancelEdit}
                onSaveEdit={onSaveEdit}
                addingChildFor={addingChildFor}
                childForm={childForm}
                setChildForm={setChildForm}
                childSaving={childSaving}
                onStartAddChild={onStartAddChild}
                onCancelAddChild={onCancelAddChild}
                onSaveAddChild={onSaveAddChild}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

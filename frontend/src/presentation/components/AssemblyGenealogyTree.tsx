import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Cpu, ChevronDown } from 'lucide-react';
import { AssemblyDef } from '../../domain/entities';

interface TreeNodeData {
  assembly: AssemblyDef;
  children: TreeNodeData[];
}

interface Props {
  assemblies: AssemblyDef[];
}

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

export default function AssemblyGenealogyTree({ assemblies }: Props) {
  const tree = useMemo(() => buildTree(assemblies), [assemblies]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  if (assemblies.length === 0) {
    return (
      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl py-8 text-center text-slate-400 text-xs">
        No components registered yet
      </div>
    );
  }

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
      <div className="max-h-80 overflow-y-auto py-1">
        {tree.map((node) => (
          <TreeNode key={node.assembly.Name} node={node} depth={0} expanded={expanded} onToggle={toggle} />
        ))}
      </div>
    </div>
  );
}

function TreeNode({
  node,
  depth,
  expanded,
  onToggle,
}: {
  node: TreeNodeData;
  depth: number;
  expanded: Set<string>;
  onToggle: (name: string) => void;
}) {
  const { assembly, children } = node;
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(assembly.Name);

  return (
    <div>
      <button
        type="button"
        onClick={() => hasChildren && onToggle(assembly.Name)}
        className={`w-full flex items-center gap-2 px-4 py-2.5 text-left border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
          hasChildren ? 'cursor-pointer' : 'cursor-default'
        }`}
        style={{ paddingLeft: `${1 + depth * 1.25}rem` }}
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
        <span className="font-mono font-bold text-xs text-indigo-600 dark:text-indigo-400">{assembly.Name}</span>
        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{assembly.Description}</span>
        {hasChildren && (
          <span className="ml-auto text-[10px] font-bold text-slate-400 font-mono shrink-0">
            {children.length} child{children.length !== 1 ? 'ren' : ''}
          </span>
        )}
      </button>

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
              <TreeNode key={child.assembly.Name} node={child} depth={depth + 1} expanded={expanded} onToggle={onToggle} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

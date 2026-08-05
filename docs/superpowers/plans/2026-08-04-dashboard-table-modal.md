# Dashboard Table Modal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the inert "View All" button on the Structure Node panel to open a full-screen modal with the stations table enlarged, a cell-filter dropdown, and text search — closing the modal resets both filters to default.

**Architecture:** All changes are in a single file (`DashboardView.tsx`). The table JSX is extracted to a local `StationsTable` sub-component (bottom of file) that accepts filter/selection state as props and a `showActions` flag. The modal overlays the full viewport using `AnimatePresence` + `motion.div`; it shares the existing `selectedCellFilter` and `searchTerm` states and resets them on close.

**Tech Stack:** React 19, TypeScript, Framer Motion (`motion/react`), Tailwind CSS v4, lucide-react, Playwright (e2e tests)

## Global Constraints

- No new files — all changes in `frontend/src/presentation/views/DashboardView.tsx` and `frontend/tests/e2e/dashboard.spec.ts`
- No new npm packages
- All buttons must match design system (Tipo A = `rounded-full` sky, Tipo B = `rounded-xl` midnight navy)
- Inputs/selects: `rounded-xl`
- Dark mode: every color class must include `dark:` variant
- Icons: lucide-react only, `w-4 h-4` in buttons, `w-5 h-5` for close
- `AnimatePresence` required for any conditionally-mounted element
- Modal z-index: `z-50`; dropdown inside table (inside modal): `z-[60]` and `z-[61]`
- The actions 3-dots column is **NOT shown in the modal** (avoids z-index/overflow-clip conflicts); `showActions={false}` in the modal render

---

### Task 1: Extract `StationsTable` sub-component

**Files:**
- Modify: `frontend/src/presentation/views/DashboardView.tsx:394-563` (table JSX → sub-component)
- Modify: `frontend/src/presentation/views/DashboardView.tsx:828-1038` (delete hidden table)

**Interfaces:**
- Produces: `StationsTable` local function component, callable as `<StationsTable ... />` in Tasks 2 and 3

- [ ] **Step 1: Add `StationsTableProps` interface and `StationsTable` function at end of file**

Add immediately before the final `}` that closes the `Dashboard` function — or as a standalone function after the `Dashboard` export. Place it at the very bottom of the file, after all JSX, as a named (non-exported) function.

```tsx
interface StationsTableProps {
  filteredOperations: LineOperation[];
  cells: LineCell[];
  groups: LineGroup[];
  mappedGroupIds: Set<number>;
  selectedOp: LineOperation | null;
  onSelectOp: (op: LineOperation, fromTree: boolean) => void;
  collapsedCells: Set<number>;
  onToggleCell: (cellId: number) => void;
  openDropdownOpId: number | null;
  onSetDropdownOpId: (id: number | null) => void;
  onRunParse: (op: LineOperation) => void;
  onStartMapping: (op: LineOperation) => void;
  onEditMapping: (op: LineOperation) => void;
  showActions: boolean;
}

function StationsTable({
  filteredOperations,
  cells,
  groups,
  mappedGroupIds,
  selectedOp,
  onSelectOp,
  collapsedCells,
  onToggleCell,
  openDropdownOpId,
  onSetDropdownOpId,
  onRunParse,
  onStartMapping,
  onEditMapping,
  showActions,
}: StationsTableProps) {
  return (
    <table className="w-full text-left border-collapse">
      <thead className="sticky top-0 z-10">
        <tr className="bg-neutral-50/95 dark:bg-neutral-900/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-700">
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider min-w-56">Structure Node</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Station ID</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">OP</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Assembly</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Mapped</th>
          <th className="px-4 py-3 text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Status</th>
          {showActions && <th className="px-4 py-3 w-24"></th>}
        </tr>
      </thead>
      <tbody className="text-xs text-neutral-700 dark:text-neutral-300">
        {filteredOperations.length > 0 ? (() => {
          const activeCells = cells.filter(c =>
            filteredOperations.some(op => {
              const g = groups.find(gr => gr.id === op.id_GROUP);
              return g?.id_CELL === c.ID;
            })
          );
          return activeCells.map(cell => {
            const cellOps = filteredOperations.filter(op => {
              const g = groups.find(gr => gr.id === op.id_GROUP);
              return g?.id_CELL === cell.ID;
            });
            const isCollapsed = collapsedCells.has(cell.ID);
            return (
              <React.Fragment key={cell.ID}>
                <tr
                  onClick={() => onToggleCell(cell.ID)}
                  className="bg-neutral-50 dark:bg-neutral-800/60 cursor-pointer select-none hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  <td colSpan={showActions ? 7 : 6} className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      {isCollapsed
                        ? <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                        : <ChevronDown className="w-3.5 h-3.5 text-[#1a73e8] shrink-0" />
                      }
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">{cell.NAME}</span>
                      <span className="text-[9px] font-semibold text-neutral-400 bg-white dark:bg-neutral-700 px-2 py-0.5 rounded-full border border-neutral-200 dark:border-neutral-600 ml-1">
                        {cellOps.length} station{cellOps.length !== 1 ? 's' : ''}
                      </span>
                    </div>
                  </td>
                </tr>
                {!isCollapsed && cellOps.map((op) => {
                  const parentGroup = groups.find(g => g.id === op.id_GROUP);
                  const isSelected = selectedOp?.ID === op.ID;
                  return (
                    <tr
                      key={op.ID}
                      onClick={() => onSelectOp(op, true)}
                      className={`group cursor-pointer transition-colors border-t border-neutral-100 dark:border-neutral-800 ${isSelected ? 'bg-[#e8f0fe] dark:bg-[#1a73e8]/10' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'}`}
                    >
                      <td className={`px-4 py-3 transition-all ${isSelected ? 'border-l-[3px] border-l-[#1a73e8] pl-3.5' : 'border-l-[3px] border-l-transparent'}`}>
                        <div className="flex items-center gap-2.5">
                          <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${isSelected ? 'bg-[#e8f0fe] dark:bg-[#1a73e8]/20' : 'bg-neutral-50 dark:bg-neutral-800'}`}>
                            <Cpu className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1a73e8]' : 'text-neutral-300 dark:text-neutral-500'}`} />
                          </div>
                          <div>
                            <span className="font-semibold text-neutral-800 dark:text-neutral-100 block leading-tight">{op.StationName}</span>
                            <span className="text-[11px] text-neutral-400 dark:text-neutral-500">{parentGroup?.Description || 'UNKNOWN GROUP'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[12px] text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded">{op.StationID}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 px-2 py-0.5 rounded font-mono text-[12px]">OP {op.StationOP}</span>
                      </td>
                      <td className="px-4 py-3">
                        {parentGroup?.AssemblyName ? (
                          <span className="text-[11px] font-mono font-medium text-[#1a73e8] bg-[#e8f0fe] px-2 py-0.5 rounded">{parentGroup.AssemblyName}</span>
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {mappedGroupIds.has(parentGroup?.id ?? -1) ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1e8e3e]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Mapped
                          </span>
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {op.Deleted === 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase text-[#1e8e3e]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#34a853] shrink-0"></span>ONLINE
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase text-neutral-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0"></span>OFFLINE
                            </span>
                          )}
                          {op.DoNotMove === 1 && (
                            <span className="flex items-center gap-1 text-[9px] bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-extrabold">
                              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />SAFETY
                            </span>
                          )}
                        </div>
                      </td>
                      {showActions && (
                        <td className="px-3 py-3">
                          <div className={`flex items-center justify-end transition-opacity ${openDropdownOpId === op.ID ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                            <div className="relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSetDropdownOpId(openDropdownOpId === op.ID ? null : op.ID);
                                }}
                                className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 dark:text-neutral-400 transition-colors cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {openDropdownOpId === op.ID && (
                                <>
                                  <div className="fixed inset-0 z-30" onClick={(e) => { e.stopPropagation(); onSetDropdownOpId(null); }} />
                                  <div className="absolute right-0 mt-1 w-36 rounded-xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-lg py-1 z-40 animate-in fade-in slide-in-from-top-1 duration-100">
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); onSetDropdownOpId(null); onRunParse(op); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left cursor-pointer"
                                    >
                                      <PlayCircle className="w-3.5 h-3.5 text-[#1a73e8]" />Run Parse
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); onSetDropdownOpId(null); mappedGroupIds.has(parentGroup?.id ?? -1) ? onEditMapping(op) : onStartMapping(op); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left cursor-pointer"
                                    >
                                      <GitMerge className="w-3.5 h-3.5 text-neutral-900 dark:text-[#1a73e8]" />
                                      {mappedGroupIds.has(parentGroup?.id ?? -1) ? 'Edit Mapping' : 'Map Group'}
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          });
        })() : (
          <tr>
            <td colSpan={showActions ? 7 : 6} className="py-20 text-center">
              <div className="flex flex-col items-center gap-3 opacity-60">
                <svg width="64" height="64" viewBox="0 0 64 64" fill="none" className="text-neutral-300 dark:text-neutral-700">
                  <rect x="8" y="16" width="48" height="36" rx="6" stroke="currentColor" strokeWidth="2" fill="none"/>
                  <path d="M8 24h48" stroke="currentColor" strokeWidth="2"/>
                  <path d="M20 32h8M20 40h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  <circle cx="48" cy="38" r="8" fill="white" className="dark:fill-neutral-900"/>
                  <path d="M44 38h8M48 34v8" stroke="#bdc1c6" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                <p className="text-sm font-semibold text-neutral-400 dark:text-neutral-500">No matching records</p>
                <p className="text-xs text-neutral-300 dark:text-neutral-600 max-w-50">Try adjusting your search term or cell filter</p>
              </div>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
```

> **Note:** `StationsTable` must be defined OUTSIDE the `Dashboard` component function (after its closing brace) to avoid re-creating it on every render. Since it uses types from the outer scope (`LineOperation`, `LineCell`, etc.), place it after the closing `}` of `Dashboard`.

- [ ] **Step 2: Replace inline table JSX (lines 394–563) with `<StationsTable>` call**

Replace the entire `<div className="overflow-x-auto overflow-y-auto flex-1" ...>` block (lines 394–563) with:

```tsx
<div className="overflow-x-auto overflow-y-auto flex-1" style={{ maxHeight: '26rem' }}>
  <StationsTable
    filteredOperations={filteredOperations}
    cells={cells}
    groups={groups}
    mappedGroupIds={mappedGroupIds}
    selectedOp={selectedOp}
    onSelectOp={(op, fromTree) => { setSelectedOp(op); setSelectedFromTree(fromTree); }}
    collapsedCells={collapsedCells}
    onToggleCell={toggleCell}
    openDropdownOpId={openDropdownOpId}
    onSetDropdownOpId={setOpenDropdownOpId}
    onRunParse={onRunParse}
    onStartMapping={onStartMapping}
    onEditMapping={onEditMapping}
    showActions={true}
  />
</div>
```

- [ ] **Step 3: Delete the hidden duplicate table (lines 828–1038)**

Remove the entire block:
```tsx
{/* VIEW: Hierarchical Tree — grouped by Cell (duplicate removed) */}
<div className="bg-white dark:bg-neutral-900 rounded-2xl border ... overflow-hidden hidden">
  ...
</div>
```
That is, from the `{/* VIEW: Hierarchical Tree */}` comment through the closing `</div>` at line 1038.

- [ ] **Step 4: Verify the app compiles and the inline table still works**

```bash
cd frontend && npx tsc --noEmit 2>&1 | head -30
```
Expected: zero errors. Also open the app in the browser and confirm the Structure Node table renders identically to before.

---

### Task 2: Add modal state + wire "View All" button

**Files:**
- Modify: `frontend/src/presentation/views/DashboardView.tsx` — state section (~line 107) and "View All" button (~line 384)

**Interfaces:**
- Produces: `isTableModalOpen: boolean`, `closeModal: () => void`, wired button

- [ ] **Step 1: Add `isTableModalOpen` state after existing state declarations**

After line 113 (`const [collapsedCells, setCollapsedCells] = useState<Set<number>>(new Set());`), add:

```tsx
const [isTableModalOpen, setIsTableModalOpen] = useState(false);
```

- [ ] **Step 2: Add `closeModal` helper after `toggleCell`**

After the `toggleCell` function (line 114–119), add:

```tsx
const closeModal = () => {
  setIsTableModalOpen(false);
  setSelectedCellFilter('All');
  setSearchTerm('');
};
```

- [ ] **Step 3: Wire the "View All" button**

Find the existing "View All" button (currently at ~line 384):

```tsx
<button className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[12px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer">
  View All <ArrowUpRight className="w-3.5 h-3.5" />
</button>
```

Add `onClick={() => setIsTableModalOpen(true)}`:

```tsx
<button
  onClick={() => setIsTableModalOpen(true)}
  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[12px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer"
>
  View All <ArrowUpRight className="w-3.5 h-3.5" />
</button>
```

- [ ] **Step 4: Verify state is wired — no type errors**

```bash
cd frontend && npx tsc --noEmit 2>&1 | head -20
```

---

### Task 3: Build the modal JSX

**Files:**
- Modify: `frontend/src/presentation/views/DashboardView.tsx` — add modal JSX inside the `return` block, just before the closing `</div>` of the outermost section

**Interfaces:**
- Consumes: `isTableModalOpen`, `closeModal`, `selectedCellFilter`, `setSelectedCellFilter`, `searchTerm`, `setSearchTerm`, `filteredOperations`, `cells`, `groups`, `mappedGroupIds`, `selectedOp`, `collapsedCells`, `toggleCell`, `openDropdownOpId`, `setOpenDropdownOpId`, `onRunParse`, `onStartMapping`, `onEditMapping`
- Consumes: `StationsTable` component from Task 1

- [ ] **Step 1: Add modal JSX inside `<AnimatePresence>` just before the closing `</div>` of the main `<section>`**

The main section opens at line 286. Find its closing `</section>` tag. Immediately before it, add the `AnimatePresence` block:

```tsx
{/* TABLE MODAL */}
<AnimatePresence>
  {isTableModalOpen && (
    <motion.div
      key="table-modal-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={closeModal}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="w-[95vw] h-[90vh] bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-neutral-900 dark:bg-neutral-700 flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">Structure Nodes</h2>
              <p className="text-[12px] text-neutral-400 leading-tight">{filteredOperations.length} stations</p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-1 justify-end">
            {/* Cell filter dropdown */}
            <select
              value={selectedCellFilter}
              onChange={(e) => setSelectedCellFilter(e.target.value)}
              className="rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-semibold px-3 py-2 border-0 outline-none cursor-pointer"
            >
              <option value="All">All Cells</option>
              {cells.map(c => (
                <option key={c.ID} value={String(c.ID)}>{c.NAME}</option>
              ))}
            </select>

            {/* Search input */}
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search station, ID or OP..."
                className="pl-9 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs text-neutral-700 dark:text-neutral-200 placeholder-neutral-400 outline-none w-56"
              />
            </div>

            {/* Close button */}
            <button
              onClick={closeModal}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal table body */}
        <div className="overflow-x-auto overflow-y-auto flex-1">
          <StationsTable
            filteredOperations={filteredOperations}
            cells={cells}
            groups={groups}
            mappedGroupIds={mappedGroupIds}
            selectedOp={selectedOp}
            onSelectOp={(op, fromTree) => { setSelectedOp(op); setSelectedFromTree(fromTree); }}
            collapsedCells={collapsedCells}
            onToggleCell={toggleCell}
            openDropdownOpId={openDropdownOpId}
            onSetDropdownOpId={setOpenDropdownOpId}
            onRunParse={onRunParse}
            onStartMapping={onStartMapping}
            onEditMapping={onEditMapping}
            showActions={false}
          />
        </div>
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

```bash
cd frontend && npx tsc --noEmit 2>&1 | head -30
```
Expected: zero errors.

- [ ] **Step 3: Manual smoke test in browser**

1. Open the app — dashboard loads normally
2. Click "View All" → modal opens with spring animation, background darkens
3. Click outside the panel → modal closes, cell filter resets to "All Cells", search clears
4. Reopen modal → type in search box → table filters live
5. Change cell dropdown → table filters to that cell
6. Press ✕ button → modal closes, both filters reset
7. Verify dark mode: toggle theme, reopen modal — all backgrounds/texts correct

---

### Task 4: Add Playwright e2e test

**Files:**
- Modify: `frontend/tests/e2e/dashboard.spec.ts`

- [ ] **Step 1: Add test cases for the modal**

Append to `frontend/tests/e2e/dashboard.spec.ts`:

```ts
test('abre el modal al hacer click en View All', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /View All/i }).click();
  await expect(page.getByRole('heading', { name: 'Structure Nodes' })).toBeVisible();
});

test('el modal muestra el dropdown de celdas', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /View All/i }).click();
  await expect(page.locator('select')).toBeVisible();
  await expect(page.locator('select option[value="All"]')).toBeAttached();
});

test('cerrar modal con botón X resetea los filtros', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /View All/i }).click();
  // Type in search
  await page.getByPlaceholder(/Search station, ID or OP/i).fill('SD802');
  // Close with X
  await page.getByRole('button', { name: '' }).last().click(); // ✕ button
  // Modal gone
  await expect(page.getByRole('heading', { name: 'Structure Nodes' })).not.toBeVisible();
  // Original search input (dashboard) should be empty
  await expect(page.getByPlaceholder(/Search station by ID/i)).toHaveValue('');
});

test('cerrar modal haciendo click en el overlay resetea los filtros', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /View All/i }).click();
  await expect(page.getByRole('heading', { name: 'Structure Nodes' })).toBeVisible();
  // Click the overlay (top-left corner of the screen, outside the panel)
  await page.mouse.click(10, 10);
  await expect(page.getByRole('heading', { name: 'Structure Nodes' })).not.toBeVisible();
});
```

- [ ] **Step 2: Run the Playwright tests**

```bash
cd frontend && npx playwright test tests/e2e/dashboard.spec.ts --reporter=line 2>&1 | tail -20
```

> Note: Playwright tests require the dev server to be running (`npm run dev` in a separate terminal) or configure `webServer` in `playwright.config.ts`. If tests can't connect, skip this step and mark for manual QA.

---

## Self-Review Checklist

- [x] Spec requirement "View All button opens full-screen modal" → Task 2 Step 3 + Task 3 Step 1
- [x] Spec requirement "95vw × 90vh, rounded-3xl" → Task 3 Step 1 (`w-[95vw] h-[90vh] rounded-3xl`)
- [x] Spec requirement "backdrop darkens + blur" → `bg-black/60 backdrop-blur-sm`
- [x] Spec requirement "cell dropdown in modal header" → Task 3 Step 1 (`<select>`)
- [x] Spec requirement "search input in modal header" → Task 3 Step 1
- [x] Spec requirement "close resets selectedCellFilter + searchTerm" → Task 2 Step 2 (`closeModal`)
- [x] Spec requirement "AnimatePresence + spring" → Task 3 Step 1 (`type: 'spring'`)
- [x] Spec requirement "delete hidden duplicate table" → Task 1 Step 3
- [x] Spec requirement "sticky column headers in modal" → `sticky top-0 z-10` in `StationsTable` thead
- [x] Spec requirement "extract StationsTable sub-component" → Task 1
- [x] All `colSpan` values adjusted for `showActions={false}` (6 cols) and `showActions={true}` (7 cols) ✓
- [x] `StationsTable` placed OUTSIDE `Dashboard` function → no re-creation on render ✓
- [x] `onSelectOp` signature matches call site in both inline and modal renders ✓

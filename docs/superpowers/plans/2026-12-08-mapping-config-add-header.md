# Mapping Config Add Header Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user add a new `TA_LINE_OPERATION_MAP` header row directly from the Mapping Config tab, through the same SQL-confirmation and execution flow the Fix Error Wizard already uses.

**Architecture:** Entirely additive JSX + local state inside `TraceAuditView.tsx`'s existing `mapping_config` tab section. Reuses the file's own `buildInsertSql`/`calcNameInTable`/`EditableMapRow` (SQL construction) and `execSqlWizard`/`onConfirmSql` (review + execution) — no new files, no backend change.

**Tech Stack:** React 19 + TypeScript (frontend only).

**Spec:** `docs/superpowers/specs/2026-12-08-mapping-config-add-header-design.md`

## Global Constraints
- No new backend endpoint, no new component file — everything lives in `frontend/src/presentation/views/TraceAuditView.tsx`.
- The insert must go through `onConfirmSql` before executing (every INSERT in this app is SQL-reviewed first).
- `POSITION` is auto-computed: `mappingRows.length > 0 ? Math.max(...mappingRows.map(r => r.POSITION ?? 0)) + 1 : 1`.
- No test harness exists for this file (same disclosed gap as every other plan touching `TraceAuditView.tsx` this session) — verification is `tsc --noEmit` plus manual browser checks.

## Review Focus
- No group selected (`selectedGroupId === null`): the "+ Add Header" button must be disabled, not just hidden-on-click-failure.
- Empty/whitespace-only header name submitted: must be rejected client-side with a toast, never reach `buildInsertSql`/`onConfirmSql`.
- A group with zero existing rows (`mappingRows.length === 0`, e.g. right after selecting a group that has never been mapped): `nextPos` must still compute to `1`, not `NaN` or `-Infinity` from an empty-array `Math.max(...[])`.
- Submitting while a previous "add_header" SQL is still executing: the button must show the existing `execLoading['add_header']` state and not allow a second submit (same guard every other `execSqlWizard`-driven button in this file already relies on via `disabled`).
- After a successful insert, the panel must close and the form must reset to empty — a re-open must not show the previous submission's values.

---

## File Structure
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx:4` (icon import), `:1163` (new local state near `mappingRows`), `:2543-2551` (controls bar — new button), `:2553-2565` (new inline panel after the existing Filter panel).

---

### Task 1: "+ Add Header" button and inline form in the Mapping Config tab

**Files:**
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx`

**Interfaces:**
- Consumes (all pre-existing in this file, unchanged): `buildInsertSql(groupId: number | null, rows: EditableMapRow[], offset: number, dbName: string): string` (`:183`); `EditableMapRow` (`:709`); `execSqlWizard(key: string, sql: string, onDone: () => void): Promise<void>` (`:4957`); `onConfirmSql: (sql: string, onConfirm: () => void) => void` (component prop); `mappingRows`, `selectedGroupId`, `dbName`, `loadMapping`, `onToast`, `execLoading`.
- Produces: nothing other files consume — this is the leaf UI task.

- [ ] **Step 1: Add the `Plus` icon to the existing lucide-react import**

In the icon import block (`:4-10`), add `Plus` to the list (e.g. next to `Minus`).

- [ ] **Step 2: Add local state for the add-header panel**

Next to the `mappingRows` state declaration (`:1163`), add:
```typescript
const EMPTY_NEW_HEADER: EditableMapRow = {
  NAME_IN_HEADER: '', DISPLAY_NAME: '', TYPE: '', FTC: false, FTQ_Error: false,
  FTQ_ErrorGroup: '', FTQ_TestOrder: '', Report: false, AssemblyName: '',
  Numeric: false, Multiplier: '1.0', UOMCode: '', Y_Axis: false, X_Axis: false,
};
const [showAddHeader, setShowAddHeader] = useState(false);
const [newHeader, setNewHeader] = useState<EditableMapRow>(EMPTY_NEW_HEADER);
```
(`EMPTY_NEW_HEADER` can be declared at module scope near `EditableMapRow`, or as a `const` inside the component right above the two `useState` calls — either is fine, just define it once.)

- [ ] **Step 3: Add the submit handler**

Inside the component, define:
```typescript
const handleAddHeader = () => {
  if (!newHeader.NAME_IN_HEADER.trim()) {
    onToast('Header name is required.', 'error');
    return;
  }
  const nextPos = mappingRows.length > 0 ? Math.max(...mappingRows.map(r => r.POSITION ?? 0)) + 1 : 1;
  const sql = buildInsertSql(selectedGroupId, [newHeader], nextPos, dbName);
  onConfirmSql(sql, () => execSqlWizard('add_header', sql, () => {
    setShowAddHeader(false);
    setNewHeader(EMPTY_NEW_HEADER);
    void loadMapping();
  }));
};
```

- [ ] **Step 4: Add the "+ Add Header" button to the controls bar**

In the controls bar (`:2543-2551`, right after the `exportCsv` button's closing `)}` and before the bar's closing `</div>`), add:
```tsx
<button
  onClick={() => setShowAddHeader(v => !v)}
  disabled={selectedGroupId === null}
  className="bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-lg px-4 py-2.5 text-[12px] font-medium transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
>
  <Plus className="w-3.5 h-3.5" /> Add Header
</button>
```

- [ ] **Step 5: Add the inline form panel**

Right after the existing Filter panel's closing `)}` (`:2565`) and before the `{/* Mapping table */}` comment, add:
```tsx
{showAddHeader && selectedGroupId !== null && (
  <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      <input
        type="text" placeholder="Header name (required)" value={newHeader.NAME_IN_HEADER}
        onChange={e => setNewHeader(h => ({ ...h, NAME_IN_HEADER: e.target.value }))}
        className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
      />
      <input
        type="text" placeholder="Display name" value={newHeader.DISPLAY_NAME}
        onChange={e => setNewHeader(h => ({ ...h, DISPLAY_NAME: e.target.value }))}
        className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
      />
      <input
        type="text" placeholder="Type" value={newHeader.TYPE}
        onChange={e => setNewHeader(h => ({ ...h, TYPE: e.target.value }))}
        className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
      />
      <input
        type="text" placeholder="Multiplier" value={newHeader.Multiplier}
        onChange={e => setNewHeader(h => ({ ...h, Multiplier: e.target.value }))}
        className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
      />
      <input
        type="text" placeholder="UOM code" value={newHeader.UOMCode}
        onChange={e => setNewHeader(h => ({ ...h, UOMCode: e.target.value }))}
        className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
      />
      <input
        type="text" placeholder="Assembly name" value={newHeader.AssemblyName}
        onChange={e => setNewHeader(h => ({ ...h, AssemblyName: e.target.value }))}
        className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-[13px] text-neutral-800 dark:text-neutral-100 px-3 py-2 focus:outline-none focus:border-blue-400"
      />
    </div>
    <div className="flex items-center gap-4 text-[12px] text-neutral-600 dark:text-neutral-400">
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={newHeader.FTC} onChange={e => setNewHeader(h => ({ ...h, FTC: e.target.checked }))} /> FTC
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={newHeader.FTQ_Error} onChange={e => setNewHeader(h => ({ ...h, FTQ_Error: e.target.checked }))} /> FTQ
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={newHeader.Report} onChange={e => setNewHeader(h => ({ ...h, Report: e.target.checked }))} /> Report
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={newHeader.Numeric} onChange={e => setNewHeader(h => ({ ...h, Numeric: e.target.checked }))} /> Numeric
      </label>
    </div>
    <div className="flex justify-end gap-2">
      <button
        onClick={() => { setShowAddHeader(false); setNewHeader(EMPTY_NEW_HEADER); }}
        className="px-4 py-2 text-[12px] font-medium text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 cursor-pointer"
      >
        Cancel
      </button>
      <button
        onClick={handleAddHeader}
        disabled={execLoading['add_header']}
        className="bg-sky-600 hover:bg-sky-700 text-white rounded-full px-5 py-2 text-[13px] font-semibold shadow-sm transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
      >
        {execLoading['add_header'] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
        Add
      </button>
    </div>
  </div>
)}
```

- [ ] **Step 6: Type-check**

Run: `cd frontend && npm run lint`
Expected: same pre-existing baseline errors (7 distinct issues across unrelated files, confirmed this session — `App.tsx`, `FloatingActionButton.tsx`, `ProjectDetailModal.tsx`, `RecordPullGroupHistoryModal.tsx`, `LookupToolView.tsx`, `TraceInputAnalizer.tsx`), zero new errors in `TraceAuditView.tsx`.

- [ ] **Step 7: Manual verification**

Start the dev server (`preview_start`). Without real SQL Server/SSO access, verify what's feasible: the app loads with no console/render errors; the Mapping Config tab renders; with no group selected, "+ Add Header" is disabled; selecting a group enables it; clicking it shows the panel with empty fields; typing in "Header name" and clicking "Add" with other fields blank does not error client-side (will fail server-side without a real backend session, which is expected and out of scope here — note this limitation rather than claiming full verification). State the limitation to the user: the actual INSERT, the SQL-confirmation modal content, and the post-insert table refresh need to be checked by the user against a real database.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/presentation/views/TraceAuditView.tsx
git commit -m "feat: add header mapping directly from Mapping Config tab"
```

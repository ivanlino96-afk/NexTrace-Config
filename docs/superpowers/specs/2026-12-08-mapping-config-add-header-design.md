# Mapping Config — Add Header

## Intent
The Mapping Config tab (`TraceAuditView.tsx`, `tab === 'mapping_config'`) loads and displays an operation's existing `TA_LINE_OPERATION_MAP` rows, read-only. The user wants to add a new header mapping directly from this tab, using the exact same insert mechanism the Fix Error Wizard already uses, instead of only being able to add headers from inside the Wizard's error-driven flow.

## Goals
- A "+ Add Header" action in the Mapping Config tab that inserts one new `TA_LINE_OPERATION_MAP` row for the currently selected group, through the same SQL-confirmation flow (`onConfirmSql`) and the same generic executor (`ApiService.runTraceAuditSql`) every other mutation in this app already goes through.
- Reuse, don't reimplement: the SQL is built with the existing `buildInsertSql`/`calcNameInTable` functions and `EditableMapRow` type (already used by the Fix Error Wizard's own insert step); execution reuses the existing `execSqlWizard` helper (handles loading state, abort, success/error toast).
- After a successful insert, the tab's mapping table refreshes (`loadMapping()`) so the new row shows immediately.

## Non-goals
- No new backend endpoint — there isn't one to reuse; the Wizard's own "add a header" is client-built SQL + the generic SQL executor, and that's what gets reused.
- No editing or deleting existing mapping rows from this tab (out of scope; this is additive only).
- No change to the Fix Error Wizard's own insert flow.

## Constraints
- `POSITION` (and therefore `NAME_IN_TABLE`, via `calcNameInTable`) is auto-computed as the next free slot: `Math.max(...mappingRows.map(r => r.POSITION ?? 0)) + 1` (or `1` if the group has no rows yet) — the same expression already used elsewhere in this file (`:4746`) for the same purpose.
- Still goes through `onConfirmSql` before executing (project rule: every INSERT is reviewed as SQL before running).
- Action is disabled when no group is selected (`selectedGroupId === null`).

## Approach
(One sensible way — everything needed already exists in this file, nothing to design from scratch.)

- New local state in the `mapping_config` tab section: `showAddHeader` (boolean), `newHeader` (an `EditableMapRow`, starts empty/defaulted).
- New "+ Add Header" button in the tab's controls bar, next to "Load Mapping"/"Export CSV", enabled only when `selectedGroupId !== null`; toggles an inline form panel (not a separate modal — this tab already has an inline "Filter" panel in the same spot, so a small inline add-header panel matches the tab's own existing layout rather than introducing a new overlay pattern).
- The panel's fields mirror `EditableMapRow`: header name (required), display name, type, multiplier, UOM code, assembly name, and the FTC/FTQ/Report/Numeric checkboxes.
- On submit: compute `nextPos`, call `buildInsertSql(selectedGroupId, [newHeader], nextPos, dbName)`, then `onConfirmSql(sql, () => execSqlWizard('add_header', sql, () => { setShowAddHeader(false); setNewHeader(<empty>); void loadMapping(); }))` — the exact same call shape already used elsewhere in this file for Wizard inserts (e.g. `:7460`).
- Button's loading state reads the existing `execLoading['add_header']` (no new loading-state mechanism).

## What's left to the builder
- Exact field layout/spacing of the inline panel (styling only — follow the tab's existing Tailwind conventions, no new component library).

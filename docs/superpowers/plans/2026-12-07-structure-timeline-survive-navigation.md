# Structure Timeline Survives Screen Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running Data Structure Timeline scan (and the Fix Error Wizard session opened from its "Map these columns" button) survives navigating to a different top-level screen, instead of being silently cancelled and vanishing from the Task Tray.

**Architecture:** Lift `StructureTimelineModal`'s state (`structureTimelineOp`, `structureTimelineMinimized`) and render from `TraceAuditView.tsx` up to `App.tsx` — mirroring the already-working pattern `useDrainManager`/`useWizardSessions` use for drains and the main Fix Error Wizard, both of which already live in `App.tsx` and already survive view switches. Route the "Map these columns" callback through the existing `wizard.openWizard(...)` mechanism (already used identically for drain's own "map columns" flow) instead of the TraceAuditView-local `mapSeed` state and its own separate `FixErrorWizardModal` instance — removing that local instance entirely.

**Tech Stack:** React 19 + TypeScript (frontend only; no backend change).

**Spec:** None (small change; the design was worked out and approved inline in conversation — root cause found via superpowers:systematic-debugging, fix approach confirmed by the user against the existing drain/wizard precedent in this same codebase).

## Global Constraints
- No change to `StructureTimelineModal`'s internal scan/polling/pause logic, nor to `useWizardSessions.ts`, nor to the wizard sessions' shared `onDone`/`onClose` handling in `App.tsx` (lines 1160-1183) — all already correct, reused as-is.
- `StructureTimelineModal` gains only an `export` keyword; no other change to its own definition.
- No new files; no new tests (no test harness exists for these two React view files in this repo — verification is `tsc --noEmit` plus manual browser checks, the same convention the prior Structure Timeline plans used for their UI-wiring tasks).

## Review Focus
- A scan left running, minimized, then the user navigates to a different top-level screen (not just minimizing) and back — the scan and its Task Tray entry must still be there, not cancelled. This is the exact reported bug; verify manually.
- Opening "Map these columns" while a scan is minimized must still suspend the Structure Timeline modal while the wizard is open, and un-suspend (and refresh mapped headers) when the wizard closes — this logic lives inside `StructureTimelineModal` itself and depends only on its `suspended` prop being computed correctly from the new `App.tsx`-level state.
- The "Analyze DATA structure" button must still open the scan for the exact station clicked (`s.StationOP`), with `structureTimelineMinimized` reset to `false` each time it's reopened (today's `setStructureTimelineOp`+`setStructureTimelineMinimized(false)` pair, done together).
- The 3 existing `openWizard(...)` call sites inside `TraceAuditView.tsx` unrelated to this change (plain "Fix Now"/"New entry" flows, no `seed`) must keep compiling and behaving exactly as before — this plan does not touch the `openWizard` prop's type or those call sites.
- `tsc --noEmit` must show no *new* type errors in `App.tsx` or `TraceAuditView.tsx` (the repo already has a handful of pre-existing, unrelated errors in other files — not this plan's concern).

---

## File Structure
- Modify: `frontend/src/App.tsx` — new state, new `<StructureTimelineModal>` render, new prop passed to `<TraceAuditView>`.
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx` — remove the lifted state/JSX, add the new prop, export `StructureTimelineModal`.

---

### Task 1: Lift Structure Timeline state and the segment-mapping wizard session to `App.tsx`

**Files:**
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx:46-55` (`Props` interface), `:1051` (function signature), `:1113-1117` (state), `:2415-2426` (button), `:3331-3384` (the two JSX blocks being removed), `:3834` (`StructureTimelineModal` declaration)
- Modify: `frontend/src/App.tsx:30` (import), `:188-192` (state), `:827-836` (`<TraceAuditView>` render), near `:1133-1159` (new `<StructureTimelineModal>` render, alongside the existing `<DrainChoiceModal>`/`<RunParseModal>`)

**Interfaces:**
- Consumes: `useWizardSessions`'s existing `WizardSeed`/`openWizard`/`wizardSessions` (unchanged, already imported and instantiated in `App.tsx:190`); `StructureTimelineSegment`'s existing `sample_id`/`headers`/`record_count` fields (unchanged).
- Produces: `TraceAuditView`'s `Props` gains `onOpenStructureTimeline: (stationOp: string) => void`; no other file consumes anything new from this task.

- [ ] **Step 1: In `TraceAuditView.tsx`, remove the lifted state and JSX, add the new prop**

In the `Props` interface (`:46-55`), add `onOpenStructureTimeline: (stationOp: string) => void;` next to `onRunParse`. Add `onOpenStructureTimeline` to the function's destructured parameters (`:1051`).

Delete the `structureTimelineOp`, `structureTimelineMinimized`, and `mapSeed` state declarations (`:1114-1115` and `:1117` — keep `:1116`'s `recordPullTarget` line, it's unrelated).

At the "Analyze DATA structure" button (`:2417-2421`), replace the `onClick` body:
```typescript
onClick={(e) => {
  e.stopPropagation();
  onOpenStructureTimeline(s.StationOP);
}}
```

Delete both JSX blocks in their entirety: the `{structureTimelineOp && (<StructureTimelineModal ...>)}` block (`:3331-3345`) and the `{mapSeed && (<FixErrorWizardModal ...>)}` block (`:3367-3384`).

Add `export` to the `StructureTimelineModal` declaration (`:3834`): `export function StructureTimelineModal({`.

- [ ] **Step 2: In `App.tsx`, add the lifted state and render `StructureTimelineModal` there**

Add `StructureTimelineModal` to the existing named import (`:30`): `import TraceAuditView, { FixErrorWizardModal, StructureTimelineModal } from './presentation/views/TraceAuditView';`.

Add new state next to `drainMappingId` (`:191`):
```typescript
const [structureTimelineOp, setStructureTimelineOp] = useState<string | null>(null);
const [structureTimelineMinimized, setStructureTimelineMinimized] = useState(false);
const [structureTimelineMappingId, setStructureTimelineMappingId] = useState<string | null>(null);
```

Pass `onOpenStructureTimeline={(op) => { setStructureTimelineOp(op); setStructureTimelineMinimized(false); }}` to `<TraceAuditView>` (`:827-836`).

Render `<StructureTimelineModal>` alongside `<DrainChoiceModal>`/`<RunParseModal>` (near `:1133-1159`), guarded the same way the removed JSX block was:
```tsx
{structureTimelineOp && (
  <StructureTimelineModal
    stationOp={structureTimelineOp}
    dbName={activeDb}
    minimized={structureTimelineMinimized}
    suspended={structureTimelineMappingId !== null && wizard.wizardSessions.some(s => s.id === structureTimelineMappingId)}
    onMinimizeChange={setStructureTimelineMinimized}
    taskTray={taskTray}
    onClose={() => { setStructureTimelineOp(null); setStructureTimelineMinimized(false); }}
    onMapColumns={(seg) => setStructureTimelineMappingId(wizard.openWizard(structureTimelineOp ?? '', undefined, {
      recordId: seg.sample_id, headers: seg.headers, recordCount: seg.record_count,
    }))}
    onRunParse={(op, stationId, dateRange) => drainManager.requestStart(op, stationId || `OP ${op}`, dateRange)}
  />
)}
```

- [ ] **Step 3: Type-check**

Run: `cd frontend && npm run lint`
Expected: same pre-existing errors as the current baseline (unrelated files), no new errors in `App.tsx` or `TraceAuditView.tsx`.

- [ ] **Step 4: Manual verification**

Start the dev server (`preview_start`), sign in, go to Trace Audit → Mapping Audit, click "Analyze DATA structure" on any station, let it start scanning, minimize it. Navigate to a different top-level screen (e.g. Monitor or DB Settings) and back to Trace Audit. Confirm: the Task Tray still shows the scan running (or finished), reopening it shows live/finished state, not a vanished entry. Then repeat and, while the scan is minimized, open "Map these columns" on a segment; confirm the Structure Timeline modal visually suspends while the wizard is open, navigate away and back, confirm the wizard session is still there too; close the wizard and confirm the Structure Timeline modal un-suspends and its mapped-columns indicator refreshes.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/App.tsx frontend/src/presentation/views/TraceAuditView.tsx
git commit -m "fix: keep Data Structure Timeline scan and its mapping wizard alive across screen navigation"
```

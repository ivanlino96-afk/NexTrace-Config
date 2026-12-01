# Individual Record Pull Setup Wizard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a one-click wizard in Trace Audit → Mapping Audit that automates the manual process of moving a station out of a shared Record Pull group into its own dedicated group + station + SQL Agent job, following the real naming convention already in use.

**Architecture:** Single new modal component (`IndividualRecordPullWizardModal.tsx`) that detects the station's current Record Pull state (unregistered / under a shared group / already dedicated) by calling existing endpoints client-side, then orchestrates existing `ApiService` calls (optional delete → create group → create station → create job) behind one SQL preview + confirmation step. Wired into `TraceAuditView.tsx`'s Mapping Audit row actions. No backend changes.

**Tech Stack:** React 19 + TypeScript, Tailwind CSS v4, `motion/react`, `lucide-react`. Reuses `ApiService` (`frontend/src/data/datasources/api.ts`) and `DangerConfirmModal`.

**Spec:** Design agreed in conversation (brainstorming session, 2026-12-01) — summarized in Global Constraints below; no separate spec file was written (small-change sizing, zero backend surface, fully pinned down by live data).

## Global Constraints

- Zero backend changes — every call this feature needs already exists (`createRecordPullGroup`, `createRecordPullStation`, `deleteRecordPullStation`, `createAgentJob`, `getRecordPullGroups`, `getRecordPullStations`, `getRecordPullSources`, `getRecordPullDestinations`, `getRecordPullGroupsJobStatus`).
- RecordPullGroups.Description convention: `Nxt_{Area}_{StationID}` (verified live, e.g. `Nxt_Shaft_SD802468X01`).
- SQL Agent job name convention: `RecPullGroup_{Area}_{StationID}` (verified live; fixes the typos the user currently makes by hand — `RecPulGroup_`/`RecPullGrop_`).
- Defaults copied from the most recent real groups: `DataFunctions="10,12"`, `NumRecsPull="5000"`, `FreqSec=60`; job schedule every 30s from `00:00` (`freq_subday_type=2`, `freq_subday_interval=30`, `start_time_int=0`).
- `RecordPullStations.Enabled` is fixed `true` for the station created by this wizard (not user-editable in v1 — matches every recently migrated station).
- Job `Enabled` is an explicit toggle the user sets every time — never silently defaulted without being shown (user's own requirement).
- The destructive step (removing a station row from a shared group) must go through `DangerConfirmModal` (`confirmWord="DELETE"`), same as every other real delete in this app.
- No new ViewModel/UseCase — Record Pull features already call `ApiService` directly from components (established exception, see `NEXTRACE_APPLICATION_REFERENCE.md` §7.2); stay consistent.
- No frontend test runner exists in this repo (`frontend/package.json` has no test script/Jest/Vitest). Verification is `npm run build` (TypeScript compile) plus manual browser check per `CLAUDE.md`'s UI rule — not automated tests.
- Entry point: new icon button in the Mapping Audit table row actions (`TraceAuditView.tsx`), alongside the existing "Analyze DATA structure" (`Layers`, violet) and "Run Parse SP" (`Zap`, sky) buttons.

## Review Focus

- Blank/whitespace `Area` field reaching Review → produces malformed `Nxt__SD...` / `RecPullGroup__SD...`. Block "Confirm and Execute" while Area is empty.
- A station with no `StationID` yet (`s.StationID` renders as `'—'` in the table today) must not be able to open the wizard — nothing to migrate.
- Partial failure mid-execution (group created, station created, job creation throws) must not be silently retried from scratch — store the created group/station IDs so retry only runs the remaining steps, and the error view must say which steps already succeeded.
- "Dedicated group, no job yet" vs "fully complete" must be distinguished by actually checking `getRecordPullGroupsJobStatus()` for that group ID — not assumed from the group existing alone.
- Reopening the wizard for the same row without a full page reload must re-fetch groups/stations/job-status fresh each time (not reuse stale state from a previous open), so a station just migrated shows as "complete" instead of offering to migrate it again.

---

### Task 1: `IndividualRecordPullWizardModal` component

**Files:**
- Create: `frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx`
- Verify (no test runner in repo): `cd frontend && npm run build`

**Interfaces:**
- Consumes from `frontend/src/domain/entities/index.ts`: `RecordPullGroup`, `RecordPullStation`, `RecordPullSource`, `RecordPullDestination`, `RecordPullGroupJobStatus`.
- Consumes from `frontend/src/data/datasources/api.ts` (`ApiService`, exact existing signatures):
  - `getRecordPullGroups(): Promise<RecordPullGroup[]>`
  - `getRecordPullStations(): Promise<RecordPullStation[]>`
  - `getRecordPullSources(): Promise<RecordPullSource[]>`
  - `getRecordPullDestinations(): Promise<RecordPullDestination[]>`
  - `getRecordPullGroupsJobStatus(): Promise<Record<string, RecordPullGroupJobStatus>>` (keyed by `String(groupId)`)
  - `createRecordPullGroup(params: { description: string; data_functions: string; num_recs_pull: string; source_id: number; freq_sec: number; destination_id: number }): Promise<{ id: number }>`
  - `createRecordPullStation(params: { group_id: number; station_id: string; enabled: boolean | null }): Promise<{ id: number }>`
  - `deleteRecordPullStation(id: number): Promise<void>`
  - `createAgentJob(params: { job_name: string; group_id: number; freq_subday_type: number; freq_subday_interval: number; start_time_int: number; enabled: boolean }): Promise<{ success: boolean; job_name: string }>`
- Consumes `DangerConfirmModal` from `./DangerConfirmModal` (props: `isOpen, onClose, title, itemLabel, consequence, confirmWord, onConfirm: () => Promise<void>`).
- Consumes `ToastType` from `./Toast`.
- Produces (for Task 2) — default export with this exact prop shape:
  ```ts
  interface Props {
    stationOp: string;
    stationId: string;
    onClose: () => void;
    onSuccess: () => void;
    onToast: (msg: string, type: ToastType) => void;
  }
  ```

- [ ] **Step 1: Scaffold component — props, imports, state**

  Create the file with the `Props` interface above as the default export's props. Local state needed: `phase: 'loading' | 'wizard' | 'executing' | 'success' | 'error'`, `status: 'new' | 'shared' | 'dedicated_needs_job' | 'complete' | null` (result of detection), `step: number` (wizard sub-step within `phase === 'wizard'`), form fields `{ area: string; dataFunctions: string; numRecsPull: string; freqSec: string; sourceId: number | ''; destinationId: number | ''; jobEnabled: boolean; scheduleInterval: string; scheduleStartTime: string }`, `existingStation: RecordPullStation | null`, `currentGroup: RecordPullGroup | null`, `hasExistingJob: boolean`, `createdGroupId: number | null`, `createdStationRowId: number | null`, `showDeleteConfirm: boolean`, `deleteDone: boolean`, `errorMsg: string`, `errorStep: 'delete' | 'group' | 'station' | 'job' | null`. Import icons from `lucide-react` matching sibling modals' style (`X, ChevronRight, ChevronLeft, Check, Loader2, Copy, ClipboardCheck, CheckCircle2, XCircle, RotateCcw, Wand2, AlertTriangle`).

- [ ] **Step 2: Detection logic**

  Write `deriveAreaGuess(description: string): string` — strip the first matching prefix from `['Nxt_', 'Nextrace_CD6_', 'Nextrace_']` (test in that order) and return the remainder; if none match, return the description unchanged.

  On mount (`useEffect`, deps `[stationId]`), fetch `getRecordPullGroups()`, `getRecordPullStations()`, `getRecordPullSources()`, `getRecordPullDestinations()`, `getRecordPullGroupsJobStatus()` in parallel via `Promise.all`, then compute:
  - `existingStation = stations.find(s => s.StationID === stationId)`
  - if no `existingStation` → `status = 'new'`, `currentGroup = null`, form stays empty (user must pick a template group — see Step 3).
  - else `currentGroup = groups.find(g => g.ID === existingStation.RecordPullGroupsID) ?? null`
    - `isDedicated = !!currentGroup && new RegExp(`^Nxt_.+_${stationId}$`).test(currentGroup.Description)`
    - if `isDedicated`: `hasExistingJob = jobStatus[String(currentGroup!.ID)] != null`; `status = hasExistingJob ? 'complete' : 'dedicated_needs_job'`; prefill `area` by capturing the middle segment of `currentGroup.Description` with `/^Nxt_(.+)_<stationId>$/`.
    - else (shared group): `status = 'shared'`; prefill form from `currentGroup` (`area` via `deriveAreaGuess(currentGroup.Description)`, `dataFunctions`/`numRecsPull`/`freqSec`/`sourceId`/`destinationId` copied from `currentGroup` fields directly).
  - Defaults when nothing to prefill (status `'new'`, before a template is picked): `dataFunctions: '10,12'`, `numRecsPull: '5000'`, `freqSec: '60'`, `scheduleInterval: '30'`, `scheduleStartTime: '00:00'`, `jobEnabled: true`.
  - Set `phase` to `'wizard'` once loaded (or keep `'loading'` with a spinner while the `Promise.all` is in flight).

- [ ] **Step 3: Step-1 UI per status**

  Render a step driven by `status`:
  - `'new'`: dropdown/list of all fetched `groups` (sorted `ID` desc) as a template picker; selecting one copies `SourceID→sourceId`, `DestinationID→destinationId`, `DataFunctions→dataFunctions`, `NumRecsPull→numRecsPull`, `FreqSec→freqSec` into form state and sets `area` via `deriveAreaGuess(group.Description)`.
  - `'shared'`: info card showing `currentGroup.Description`, `currentGroup.ID`, and count of stations under it (`stations.filter(s => s.RecordPullGroupsID === currentGroup.ID).length`); a "Migrate" button sets `showDeleteConfirm = true`, rendering `DangerConfirmModal` with `title="Remove station from shared group"`, `itemLabel={stationId}`, `consequence` text explaining it stops this station's records flowing through the shared group's job, `confirmWord="DELETE"`, `onConfirm` calling `ApiService.deleteRecordPullStation(existingStation!.ID)` then setting `deleteDone = true` and closing the confirm modal. The rest of the form (same fields as `'new'`, already prefilled from `currentGroup`) is shown only after `deleteDone` is `true`.
  - `'dedicated_needs_job'`: skip group/station fields entirely; show only job fields (`area` read-only display, `scheduleInterval`, `scheduleStartTime`, `jobEnabled` toggle).
  - `'complete'`: read-only summary (`currentGroup.Description`, job name from `jobStatus`) and only a Close button — no action buttons.
  - Validation gating "Next"/"Confirm": `area.trim().length > 0` always required (except `'complete'`); for `'new'`/`'shared'` also require `sourceId !== '' && destinationId !== ''`.

- [ ] **Step 4: Review step — combined SQL preview**

  Build one `sqlPreview` string (template literal, `useMemo`) assembled from whichever parts apply to `status`:
  - Shared case: comment line noting the station row was already removed via step 3 (do **not** re-include the DELETE here — it already ran).
  - Group + station INSERTs: copy the exact INSERT shapes from `CreateRecordPullGroupWizardModal.tsx`'s `sqlPreview` and `CreateRecordPullStationWizardModal.tsx`'s `sqlPreview` (same table/column names), substituting `description = Nxt_${area}_${stationId}`.
  - Job script: copy `buildSqlPreview` from `CreateAgentJobModal.tsx` verbatim as a helper, called with `job_name = RecPullGroup_${area}_${stationId}`.
  - Status `'dedicated_needs_job'` only includes the job script block.
  - Include the same Copy-to-clipboard button pattern (`copied` state, `navigator.clipboard.writeText`) used by the sibling modals.

- [ ] **Step 5: Execute phase + Success/Error**

  On "Confirm and Execute", set `phase = 'executing'` and run steps sequentially, updating a visible progress log (reuse the terminal-style log pattern from `CreateRecordPullStationWizardModal`'s `executing` phase):
  1. Skip delete (already done in Step 3 if `status === 'shared'`).
  2. If `status` is `'new'` or `'shared'`: call `createRecordPullGroup({ description: `Nxt_${area}_${stationId}`, data_functions: dataFunctions, num_recs_pull: numRecsPull, source_id: sourceId as number, freq_sec: Number(freqSec), destination_id: destinationId as number })`, store result `id` as `createdGroupId`; on throw, set `errorStep = 'group'`, `phase = 'error'`, stop.
  3. If `status` is `'new'` or `'shared'`: call `createRecordPullStation({ group_id: createdGroupId ?? currentGroup!.ID, station_id: stationId, enabled: true })`, store result `id` as `createdStationRowId`; on throw, set `errorStep = 'station'`, `phase = 'error'`, stop (group already created — do not recreate it on retry).
  4. Always: call `createAgentJob({ job_name: `RecPullGroup_${area}_${stationId}`, group_id: createdGroupId ?? currentGroup!.ID, freq_subday_type: 2, freq_subday_interval: Number(scheduleInterval), start_time_int: toStartTimeInt(scheduleStartTime), enabled: jobEnabled })` (write a local `toStartTimeInt(hhmm: string): number` identical to `CreateAgentJobModal`'s); on throw, set `errorStep = 'job'`, `phase = 'error'`, stop.
  5. On full success: `phase = 'success'`, call `onToast('Individual Record Pull setup complete', 'success')`.

  Error phase shows `errorMsg`, which `errorStep` failed, and which of group/station/job already succeeded (from `createdGroupId`/`createdStationRowId` being non-null) plus a "Retry" button that re-enters the executing phase starting from the first step that has not succeeded yet (never re-creates an already-created group or station row).

  Success phase shows the final `Nxt_{area}_{stationId}` description, the job name, and a Close button calling `onSuccess()` then `onClose()`.

- [ ] **Step 6: Verify — build**

  Run: `cd frontend && npm run build`
  Expected: build succeeds with no TypeScript errors referencing `IndividualRecordPullWizardModal.tsx`.

- [ ] **Step 7: Commit**

  ```bash
  git add frontend/src/presentation/components/IndividualRecordPullWizardModal.tsx
  git commit -m "feat: add individual Record Pull setup wizard component"
  ```

---

### Task 2: Wire the wizard into Mapping Audit

**Files:**
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx:1-11` (icon import), `:1122` (state, next to `structureTimelineOp`), `:2333-2362` (row actions), `:3220-3232` (modal render block)

**Interfaces:**
- Consumes `IndividualRecordPullWizardModal` exactly as produced by Task 1 (props `stationOp`, `stationId`, `onClose`, `onSuccess`, `onToast`).
- Uses existing `onToast` prop already available on `TraceAuditView` (`Props.onToast`).

- [ ] **Step 1: Import**

  Add `Wand2` to the existing `lucide-react` import list at the top of `TraceAuditView.tsx`. Add `import IndividualRecordPullWizardModal from '../components/IndividualRecordPullWizardModal';` near the other local component imports.

- [ ] **Step 2: State**

  Next to the existing `const [structureTimelineOp, setStructureTimelineOp] = useState<string | null>(null);` (line 1122), add:
  ```ts
  const [recordPullWizardTarget, setRecordPullWizardTarget] = useState<{ op: string; stationId: string } | null>(null);
  ```

- [ ] **Step 3: Row action button**

  In the Mapping Audit row actions block (the `<div className="flex items-center justify-end gap-2">` around line 2334-2360, after the existing "Analyze DATA structure" and "Run Parse SP" buttons, before the trailing `<ChevronRight>`), add a button rendered only when `s.StationID` is non-empty:
  ```tsx
  {s.StationID && (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRecordPullWizardTarget({ op: s.StationOP, stationId: s.StationID });
      }}
      title="Configure individual Record Pull (group + station + job)"
      className="w-6 h-6 flex items-center justify-center rounded-lg text-neutral-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-900/20 dark:hover:text-indigo-400 transition-colors cursor-pointer"
    >
      <Wand2 className="w-3.5 h-3.5" />
    </button>
  )}
  ```

- [ ] **Step 4: Modal render**

  Near the existing `{structureTimelineOp && !mapSeed && (<StructureTimelineModal .../>)}` block (around line 3221-3232), add:
  ```tsx
  {recordPullWizardTarget && (
    <IndividualRecordPullWizardModal
      stationOp={recordPullWizardTarget.op}
      stationId={recordPullWizardTarget.stationId}
      onClose={() => setRecordPullWizardTarget(null)}
      onSuccess={() => setRecordPullWizardTarget(null)}
      onToast={onToast}
    />
  )}
  ```

- [ ] **Step 5: Verify — build**

  Run: `cd frontend && npm run build`
  Expected: build succeeds with no TypeScript errors.

- [ ] **Step 6: Verify — manual browser check**

  Start the frontend dev server, open Trace Audit → Mapping Audit tab for `NexTrace_CD6`. Confirm:
  - The new indigo `Wand2` button renders in every row that has a `StationID`, and is absent where it's `—`.
  - Opening it for a `StationID` still under group 31/`Nextrace_CD6_Shafts` (e.g. `SD802340X05`) shows the `'shared'` flow, and after confirming the `DangerConfirmModal` the form appears prefilled with the group's Area/Source/Destination/DataFunctions/NumRecsPull/FreqSec.
  - Opening it for `SD802468X01` (already migrated, has a job) shows the `'complete'` read-only state.
  - Take a screenshot of the wizard's Review step (SQL preview) as proof.

- [ ] **Step 7: Commit**

  ```bash
  git add frontend/src/presentation/views/TraceAuditView.tsx
  git commit -m "feat: wire individual Record Pull wizard into Mapping Audit"
  ```

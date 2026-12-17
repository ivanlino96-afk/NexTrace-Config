# Structure Timeline Scan Progress Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the current scan date and percent-complete while Data Structure Timeline scans a station's full `TA_BUFFER_TABLE` history, instead of a static "Scanning…" message.

**Architecture:** Backend adds an optional progress callback to the existing synchronous scan function, writes `{processed, total, last_timestamp}` into the already-existing per-`run_id` registry, and exposes it via a new lightweight polling GET endpoint. Frontend polls that endpoint every 1.5s while the scan request is in flight and renders the result in the modal and Task Tray.

**Tech Stack:** FastAPI + pyodbc (backend), React + TypeScript (frontend), pytest (backend tests), plain `assert`-based scripts run with `tsx` (frontend tests, matching `frontend/tests/structureTimelineRange.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-07-structure-timeline-scan-progress-design.md`

## Global Constraints
- New user-facing text in English only.
- No change to segment calculation output (`segments`, `total_records`, `mapped_headers` keys unchanged).
- No SSE/streaming conversion; stays polling-based.
- The extra `COUNT(*)` query must use the same `WHERE StationOP = ?` predicate (no date range) as the existing scan query.
- Progress state lives only in the existing `_STRUCTURE_TIMELINE_RUNS` in-memory dict; no new persistence, no new TTL/cleanup logic.

## Review Focus
- **No `run_id` passed** (direct `_calculate_structure_timeline` call, as the existing test does): must not crash when `progress_cb` is `None` — every `progress_cb` call site needs a null check.
- **Empty buffer for a StationOP** (`total == 0`): progress endpoint and frontend formatter must not divide by zero; `pct` should read `0.0`/fallback copy, not `NaN` or a crash.
- **Progress endpoint polled for an unknown/expired `run_id`** (scan finished and was cleaned up, or typo'd id): must return 404, not 500 or a stale value from a different run.
- **Concurrent reopen of the same scan** (two browser tabs/poll loops hitting the same `run_id` while it's still running): each read must return an independent snapshot — mutating one response, or a later write to the registry, must not retroactively change a response already handed out.
- **`last_timestamp` is `None`** (scan just started, before the first batch completes): formatter must render a sensible placeholder, not `"Scanning undefined"` or throw on `.slice()`.

---

## File Structure

- Modify: `backend/app/presentation/api/v1/trace_audit_router.py` — add `progress_cb` param to `_calculate_structure_timeline`, add `'progress'` field to the run registry, add the new progress endpoint.
- Modify: `backend/tests/test_structure_timeline.py` — cover the new progress-tracking behavior and the new endpoint.
- Modify: `frontend/src/domain/entities/index.ts` — add `StructureTimelineProgress` type.
- Modify: `frontend/src/data/datasources/api.ts` — add `getStructureTimelineProgress`.
- Create: `frontend/src/presentation/viewmodels/structureTimelineProgress.ts` — pure formatter, one responsibility.
- Create: `frontend/tests/structureTimelineProgress.test.ts` — tests for the formatter.
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx` (`StructureTimelineModal`) — poll, store progress state, render it, feed Task Tray detail.

---

### Task 1: Backend — progress callback + total count in `_calculate_structure_timeline`

**Files:**
- Modify: `backend/app/presentation/api/v1/trace_audit_router.py:4` (imports), `:507-563` (`_calculate_structure_timeline`)
- Test: `backend/tests/test_structure_timeline.py`

**Interfaces:**
- Consumes: nothing new from other tasks.
- Produces: `_calculate_structure_timeline(station_op: int, dbName: Optional[str], pause: ProcessPause | None = None, progress_cb: Optional[Callable[[int, int, object], None]] = None)` — `progress_cb(processed, total, last_timestamp)` is called once with `processed=0` right after the total count is known, and once per `fetchmany(1000)` batch with the running `processed` count and the last row's `timestamp` in that batch. `total` is the `SELECT COUNT(*) WHERE StationOP = ?` result, constant across all calls. Task 2 registers a closure as this callback.

- [ ] **Step 1: Write the failing test for the new callback behavior**

```python
def test_timeline_reports_progress_via_callback():
    class Cursor:
        def __init__(self):
            self.batches = iter([
                [
                    (1, datetime(2021, 1, 1, 8), 'A,1,B,2'),
                    (2, datetime(2021, 1, 1, 9), 'A,3,B,4'),
                ],
                [
                    (3, datetime(2021, 1, 2, 8), 'A,5,B,6'),
                ],
                [],
            ])
            self.last_sql = None

        def execute(self, sql, *args):
            self.last_sql = sql
            return self

        def fetchone(self):
            if 'COUNT(*)' in self.last_sql:
                return (3,)
            return (140,)  # id_GROUP lookup

        def fetchall(self):
            return [('A',), ('B',)]

        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    calls = []
    conn = Connection()
    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=conn):
        router._calculate_structure_timeline(1865, 'NexTrace_CD6', None, lambda p, t, ts: calls.append((p, t, ts)))

    assert calls[0] == (0, 3, None)
    assert calls[1] == (2, 3, datetime(2021, 1, 1, 9))
    assert calls[2] == (3, 3, datetime(2021, 1, 2, 8))
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest backend/tests/test_structure_timeline.py::test_timeline_reports_progress_via_callback -v`
Expected: FAIL (`TypeError: _calculate_structure_timeline() takes from 2 to 3 positional arguments but 4 were given`, or `COUNT(*)` not queried)

- [ ] **Step 3: Implement the callback and total-count query**

In `trace_audit_router.py`: add `Callable` to the `typing` import line. Change the signature to `_calculate_structure_timeline(station_op: int, dbName: Optional[str], pause: ProcessPause | None = None, progress_cb: Optional[Callable[[int, int, object], None]] = None)`. Right after `group_id, mapped_headers = _load_mapped_headers(cur, station_op)` and its `pause.checkpoint()`, run the `COUNT(*) WHERE StationOP = ?` query, store it as `total_count`, and call `progress_cb(0, total_count, None)` if `progress_cb` is not `None`. Inside the existing `while True: rows = cur.fetchmany(1000)` loop, after the inner `for record_id, timestamp, data in rows:` loop finishes processing a non-empty batch, call `progress_cb(total_records, total_count, timestamp)` if `progress_cb` is not `None` (reuses the `timestamp` left over from the last iteration of the `for` loop).

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest backend/tests/test_structure_timeline.py -v`
Expected: PASS (both the new test and the pre-existing two tests in this file)

- [ ] **Step 5: Commit**

```bash
git add backend/app/presentation/api/v1/trace_audit_router.py backend/tests/test_structure_timeline.py
git commit -m "feat: report structure timeline scan progress via callback"
```

---

### Task 2: Backend — progress registry field + polling endpoint

**Files:**
- Modify: `backend/app/presentation/api/v1/trace_audit_router.py:442-475` (`_STRUCTURE_TIMELINE_RUNS` owner branch, new endpoint)
- Test: `backend/tests/test_structure_timeline.py`

**Interfaces:**
- Consumes: `_calculate_structure_timeline(..., progress_cb=...)` from Task 1.
- Produces: `GET /trace-audit/structure-timeline/{station_op}/progress?run_id=&dbName=` → `200 {"processed": int, "total": int, "pct": float, "last_timestamp": str | null}` or `404` when no run is registered for that `(dbName, station_op, run_id)` key.

- [ ] **Step 1: Write the failing tests**

```python
def test_structure_timeline_progress_tracks_running_scan_and_returns_404_when_unknown():
    class Cursor:
        def __init__(self):
            self.batches = iter([[(1, datetime(2021, 1, 1, 8), 'A,1,B,2')], []])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            return (1,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            return [('A',), ('B',)]
        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        router.get_structure_timeline(1865, 'NexTrace_CD6', run_id='run-1')
        progress = router.get_structure_timeline_progress(1865, run_id='run-1', dbName='NexTrace_CD6')

    assert progress == {'processed': 1, 'total': 1, 'pct': 100.0, 'last_timestamp': datetime(2021, 1, 1, 8)}

    # Each response must be an independent snapshot, not a view into the live registry.
    progress['processed'] = 999
    progress_again = router.get_structure_timeline_progress(1865, run_id='run-1', dbName='NexTrace_CD6')
    assert progress_again['processed'] == 1

    with pytest.raises(HTTPException) as exc_info:
        router.get_structure_timeline_progress(1865, run_id='does-not-exist', dbName='NexTrace_CD6')
    assert exc_info.value.status_code == 404


def test_structure_timeline_progress_zero_total_is_not_a_division_error():
    class Cursor:
        def __init__(self):
            self.batches = iter([[]])
            self.last_sql = None
        def execute(self, sql, *args):
            self.last_sql = sql
            return self
        def fetchone(self):
            return (0,) if 'COUNT(*)' in self.last_sql else (140,)
        def fetchall(self):
            return [('A',)]
        def fetchmany(self, size):
            return next(self.batches)

    class Connection:
        closed = False
        def cursor(self): return Cursor()
        def close(self): self.closed = True

    with patch.object(router, '_sim_check'), patch.object(router, '_get_pyodbc_conn', return_value=Connection()):
        router.get_structure_timeline(1865, 'NexTrace_CD6', run_id='run-2')
        progress = router.get_structure_timeline_progress(1865, run_id='run-2', dbName='NexTrace_CD6')

    assert progress == {'processed': 0, 'total': 0, 'pct': 0.0, 'last_timestamp': None}
```

Add `import pytest` at the top of `backend/tests/test_structure_timeline.py` if not already present.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest backend/tests/test_structure_timeline.py -k progress -v`
Expected: FAIL (`AttributeError: module has no attribute 'get_structure_timeline_progress'`)

- [ ] **Step 3: Implement the registry field and the endpoint**

In the `owner` branch of `get_structure_timeline` (around line 458-460), change the run dict literal to include `'progress': {'processed': 0, 'total': 0, 'last_timestamp': None}`. Define a local closure `def _update_progress(processed, total, last_timestamp):` that does `with _STRUCTURE_TIMELINE_LOCK: run['progress'] = {'processed': processed, 'total': total, 'last_timestamp': last_timestamp}`, and pass it as the fourth positional argument when calling `_calculate_structure_timeline` only inside the `if owner:`-equivalent branch (the `try:` block that currently calls `_calculate_structure_timeline(station_op, dbName, run['pause'])` — add `_update_progress` as the 4th argument there).

Add the new route directly after `get_structure_timeline`:

```python
@router.get("/structure-timeline/{station_op}/progress")
def get_structure_timeline_progress(station_op: int, run_id: str, dbName: Optional[str] = Query(None)):
    key = (dbName or db_manager.current_config.get('database'), station_op, run_id)
    with _STRUCTURE_TIMELINE_LOCK:
        run = _STRUCTURE_TIMELINE_RUNS.get(key)
        if run is None:
            raise HTTPException(status_code=404, detail="No active scan for this run_id")
        progress = dict(run['progress'])
    total = progress['total']
    processed = progress['processed']
    pct = round(processed / total * 100, 1) if total else 0.0
    return {"processed": processed, "total": total, "pct": pct, "last_timestamp": progress['last_timestamp']}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest backend/tests/test_structure_timeline.py -v`
Expected: PASS (all tests in the file)

- [ ] **Step 5: Commit**

```bash
git add backend/app/presentation/api/v1/trace_audit_router.py backend/tests/test_structure_timeline.py
git commit -m "feat: add structure timeline scan progress endpoint"
```

---

### Task 3: Frontend — progress type, API call, pure formatter

**Files:**
- Modify: `frontend/src/domain/entities/index.ts:538-544` (near `StructureTimelineResponse`)
- Modify: `frontend/src/data/datasources/api.ts:446-454` (near `getStructureTimeline`)
- Create: `frontend/src/presentation/viewmodels/structureTimelineProgress.ts`
- Test: `frontend/tests/structureTimelineProgress.test.ts`

**Interfaces:**
- Consumes: backend `GET /trace-audit/structure-timeline/{station_op}/progress` from Task 2.
- Produces: `StructureTimelineProgress { processed: number; total: number; pct: number; last_timestamp: string | null }` (entity type); `ApiService.getStructureTimelineProgress(stationOp: number, runId: string, dbName?: string, signal?: AbortSignal): Promise<StructureTimelineProgress>`; `formatStructureScanProgress(progress: StructureTimelineProgress | null): string` — both consumed by Task 4.

- [ ] **Step 1: Write the failing test for the formatter**

```typescript
import assert from 'node:assert/strict';
import { formatStructureScanProgress } from '../src/presentation/viewmodels/structureTimelineProgress';

assert.equal(
  formatStructureScanProgress(null),
  'Scanning full history — this may take a moment on large backlogs…',
);
assert.equal(
  formatStructureScanProgress({ processed: 0, total: 0, pct: 0, last_timestamp: null }),
  'Scanning full history — this may take a moment on large backlogs…',
);
assert.equal(
  formatStructureScanProgress({ processed: 412000, total: 1000000, pct: 41.2, last_timestamp: '2023-04-12T10:15:00' }),
  'Scanning 2023-04-12 · 412,000/1,000,000 (41.2%)',
);
assert.equal(
  formatStructureScanProgress({ processed: 0, total: 50, pct: 0, last_timestamp: null }),
  'Scanning —  · 0/50 (0%)',
);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx frontend/tests/structureTimelineProgress.test.ts`
Expected: FAIL (module `structureTimelineProgress` not found)

- [ ] **Step 3: Add the `StructureTimelineProgress` type, the API call, and implement the formatter**

In `frontend/src/domain/entities/index.ts`, right after the `StructureTimelineResponse` interface:

```typescript
export interface StructureTimelineProgress {
  processed: number;
  total: number;
  pct: number;
  last_timestamp: string | null;
}
```

In `frontend/src/data/datasources/api.ts`, right after `getStructureTimeline`:

```typescript
static getStructureTimelineProgress(stationOp: number, runId: string, dbName?: string, signal?: AbortSignal): Promise<StructureTimelineProgress> {
  const params = new URLSearchParams({ run_id: runId });
  if (dbName) params.set('dbName', dbName);
  return this.request<StructureTimelineProgress>(`/trace-audit/structure-timeline/${stationOp}/progress?${params}`, { signal });
}
```

In new `frontend/src/presentation/viewmodels/structureTimelineProgress.ts`:

```typescript
import type { StructureTimelineProgress } from '../../domain/entities';

export function formatStructureScanProgress(progress: StructureTimelineProgress | null): string {
  // implement per the test cases above: fallback copy when progress is null or total <= 0;
  // otherwise "Scanning {date} · {processed}/{total} ({pct}%)" with processed/total
  // rendered via toLocaleString() and date = last_timestamp ? last_timestamp.slice(0, 10) : '—'
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx frontend/tests/structureTimelineProgress.test.ts`
Expected: no output, exit code 0 (matches the convention of `structureTimelineRange.test.ts`)

- [ ] **Step 5: Run the project's type check**

Run: `cd frontend && npm run lint`
Expected: no TypeScript errors

- [ ] **Step 6: Commit**

```bash
git add frontend/src/domain/entities/index.ts frontend/src/data/datasources/api.ts frontend/src/presentation/viewmodels/structureTimelineProgress.ts frontend/tests/structureTimelineProgress.test.ts
git commit -m "feat: add structure timeline scan progress type, API call and formatter"
```

---

### Task 4: Frontend — poll progress in `StructureTimelineModal` and render it

**Files:**
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx:3833-3951` (`StructureTimelineModal`), `:4013` (rendered fallback text)

**Interfaces:**
- Consumes: `ApiService.getStructureTimelineProgress` and `formatStructureScanProgress` from Task 3; `timelineRun.current.id` (the `runId` already generated in the existing effect, line ~3898); `taskTray.upsert` (existing `TaskTray` interface, already used in this component).
- Produces: nothing new consumed elsewhere — this is the leaf UI task.

- [ ] **Step 1: Add progress state and start/stop the poll inside the existing fetch effect**

In `StructureTimelineModal`, add `const [progress, setProgress] = useState<StructureTimelineProgress | null>(null);` next to the other `useState` calls. Inside the existing `useEffect` that calls `ApiService.getStructureTimeline(...)` (starting at line 3884), right after `const pause = bindRemotePause(controller.signal, runId);`, add:

```typescript
setProgress(null);
const progressTimer = setInterval(() => {
  ApiService.getStructureTimelineProgress(op, runId, dbName, controller.signal)
    .then(p => {
      if (cancelled) return;
      setProgress(p);
      taskTray.upsert({ ...task, status: 'running', detail: formatStructureScanProgress(p), setPaused: pause.setPaused });
    })
    .catch(() => {});
}, 1500);
```

Clear it in three places: at the top of the `.then(res => ...)` success branch (`clearInterval(progressTimer);`), at the top of the `.catch((e: unknown) => ...)` error branch (`clearInterval(progressTimer);`), and in the effect's `return () => { cancelled = true; controller.abort(); clearInterval(progressTimer); };`.

- [ ] **Step 2: Render the formatted progress instead of the fixed string**

Replace the `<span>` at line 4013 (`{timelinePaused ? 'Resume from the Process Monitor.' : 'Scanning full history — this may take a moment on large backlogs…'}`) with `{timelinePaused ? 'Resume from the Process Monitor.' : formatStructureScanProgress(progress)}`.

Add the import `import { formatStructureScanProgress } from '../viewmodels/structureTimelineProgress';` and the `StructureTimelineProgress` type to the existing entities import at the top of the file.

- [ ] **Step 3: Type-check**

Run: `cd frontend && npm run lint`
Expected: no TypeScript errors

- [ ] **Step 4: Manual verification**

Start the dev server (`preview_start`), open Trace Audit → Mapping Audit, click "Analyze DATA structure" on a station with a large buffer, and confirm the modal and the Task Tray entry show an updating date/percentage instead of the static message, and that minimizing/reopening still shows live progress (reusing the same `run_id`).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/presentation/views/TraceAuditView.tsx
git commit -m "feat: show live date and percent progress in Data Structure Timeline scan"
```

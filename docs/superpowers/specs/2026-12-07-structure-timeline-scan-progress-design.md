# Structure Timeline Scan Progress — Design

## Intent
Data Structure Timeline (Mapping Audit) scans the full `TA_BUFFER_TABLE` history for a station's operation before showing segments. Today the modal only shows a static "Scanning full history…" message with no indication of how far along the scan is. The user wants to see which date is currently being scanned and what percentage of records have been processed, so they can judge remaining time from the known date range of their data.

## Goals
- Show the timestamp of the record currently being scanned.
- Show percent complete (processed / total records for that StationOP).
- Update both in the modal and in the Task Tray detail while the scan is running.

## Non-goals
- No change to segment calculation/output.
- No new cancel/pause control (pause already exists via Process Monitor / `ProcessPause`).
- No SSE/streaming conversion — stays a single blocking request plus a lightweight polling endpoint.

## Constraints
- Must not add a second full scan: the extra `COUNT(*)` query must be cheap (same `WHERE StationOP = ?` predicate already used by drain's `_counts`, backed by existing indexes).
- Progress state only needs to exist while a scan with a `run_id` is in flight; reuses the existing `_STRUCTURE_TIMELINE_RUNS` registry and its 60s cleanup — no new TTL logic.
- All new user-facing text in English (existing project convention).

## Approach picked
Polling (approach 1 of 2 considered; rejected: full SSE conversion — too invasive for a read-only scan that doesn't need live cancel).

### Backend (`backend/app/presentation/api/v1/trace_audit_router.py`)
- `_calculate_structure_timeline` takes an optional `progress_cb(processed: int, total: int, last_timestamp) -> None`, called once before the scan loop (with `processed=0`) and once per `fetchmany(1000)` batch.
- Before the scan loop, run `SELECT COUNT(*) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ?` to get `total`.
- `get_structure_timeline`'s run registry entry (`_STRUCTURE_TIMELINE_RUNS[key]`) gains a `'progress'` field (`{processed, total, last_timestamp}`), written under `_STRUCTURE_TIMELINE_LOCK` by a closure passed as `progress_cb`, only for the owner branch (the one actually running the scan).
- New read-only endpoint: `GET /trace-audit/structure-timeline/{station_op}/progress?run_id=&dbName=` → `{processed, total, pct, last_timestamp}`. 404 when no run is registered for that key (caller treats this as "no progress yet", not an error).

### Frontend
- New type `StructureTimelineProgress` in `frontend/src/domain/entities/index.ts`.
- New `ApiService.getStructureTimelineProgress(stationOp, runId, dbName?, signal?)` in `frontend/src/data/datasources/api.ts`.
- New pure formatter `formatStructureScanProgress(progress: StructureTimelineProgress | null): string` in `frontend/src/presentation/viewmodels/structureTimelineProgress.ts` — returns the existing fallback copy when `progress` is null or `total <= 0`, otherwise `"Scanning {YYYY-MM-DD} · {processed}/{total} ({pct}%)"` (date taken as `last_timestamp.slice(0, 10)`, no `Date` locale formatting, so it's deterministic).
- `StructureTimelineModal` (`frontend/src/presentation/views/TraceAuditView.tsx`): while the scan request is in flight, poll the new endpoint every 1500ms with the same `runId`; store the result in state; render `formatStructureScanProgress(progress)` in place of the current fixed string; feed the same text into the Task Tray `detail`. A poll failure (404 or network) is ignored — keep showing the last known progress or the fallback.

## What's left to the builder
- Exact pct rounding (plan uses 1 decimal, e.g. `41.3`).
- Where precisely to start/stop the polling `setInterval` relative to the existing fetch effect (plan says: inside the same effect, cleared in both the fetch's completion and the effect cleanup).

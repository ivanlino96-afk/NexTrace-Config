# Structure Timeline Scan — Cheap Fingerprint Optimization

## Intent
`_calculate_structure_timeline` (backend/app/presentation/api/v1/trace_audit_router.py) scans every row of `TA_BUFFER_TABLE` for a station, transferring the full `DATA` text column and parsing it in Python for every single row, just to detect where the column structure changes. On a station with 1M+ rows this is slow (confirmed live: ~2% progress after a noticeable wait) — most of that cost is transferring and parsing rows whose structure didn't change from the previous row.

## Goals
- Same output shape as today: `{station_op, group_id, mapped_headers, total_records, segments}`, with each segment's `headers`, `unmapped_headers`, `new_headers_vs_previous`, `first_timestamp`, `last_timestamp`, `record_count`, `sample_id` computed exactly as today (same `_repair_glued_tokens` logic, unchanged).
- Drastically cut what travels from SQL to Python for rows whose structure is unchanged from the previous row: no `DATA` text, just a cheap per-row fingerprint.
- Keep the progress/pause mechanism built in the prior plan (`2026-12-07-structure-timeline-scan-progress`) working exactly as before: same `fetchmany(1000)` batch loop, same `progress_cb` call sites and arguments, same `pause.checkpoint()` cadence.
- Keep the public endpoint contract (`GET /structure-timeline/{station_op}`, `GET /structure-timeline/{station_op}/progress`) unchanged.

## Non-goals
- Not moving to a fully SQL-side header fingerprint (T-SQL string splitting/shredding) — too complex/risky for the win it would add.
- Not changing the Parse-Results-first alternative strategy the user considered and declined.

## Constraints
- `NOLOCK` read semantics stay as today.
- No change to `_repair_glued_tokens` or how `unmapped_headers`/`new_headers_vs_previous` are computed from a segment's `headers` — reuse that code path unchanged, only change what triggers it (every row today → only boundary rows going forward).
- Requires `TRANSLATE()` (SQL Server 2017+) — assumed available; flag at implementation time if the target server predates it.

## Approach picked
(Already discussed and refined once with the user after finding a real regression — see "Rejected/refined" below. Refined a second time after a final-review subagent found the first fingerprint was itself wrong — see "Post-implementation fix" at the end.)

- **Fingerprint:** `CHECKSUM(REPLACE(TRANSLATE(ISNULL(CAST(DATA AS NVARCHAR(MAX)), ''), '0123456789.-+', <13 '#'s>), '#', ''))` computed in SQL per row — strips digits and numeric punctuation (`.`, `-`, `+`) entirely before hashing (translate to a placeholder, then remove the placeholder), so same-structure rows whose numeric values differ in sign, decimals, or digit count hash identically. Cheap (one scalar expression, no string splitting), and unlike a pure comma-count it still distinguishes two rows with the same column count but different header names (e.g. `"A,1,B,2"` vs `"A,5,C,6"` — same comma count, different fingerprint). An earlier version of this fingerprint only *masked* digits with `#` instead of removing them — see "Post-implementation fix" below for why that was wrong.
- SQL query changes from `SELECT ID, [Timestamp], CAST(DATA AS NVARCHAR(MAX))` to `SELECT ID, [Timestamp], CHECKSUM(TRANSLATE(...)) AS Fingerprint FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE StationOP = ? ORDER BY [Timestamp], ID OPTION (MAXDOP 4)` — same filter/order, far smaller payload (one int instead of the full `DATA` text).
- **Two passes, not an interleaved point-lookup per boundary** (refined during planning: the connection this app uses has no MARS enabled, so a second query on the same connection while the main scan's result set is still open would error with "Connection is busy with results for another command"). Instead:
  1. **Pass 1 (unchanged cursor/loop):** stream `(ID, Timestamp, Fingerprint)` via the existing `fetchmany(1000)` loop. Track `previous_fingerprint` (starts `None`, so the first row always opens a segment). Same fingerprint as the previous row → extend the current segment (`record_count += 1`, `last_timestamp = timestamp`), no further SQL. Different fingerprint (or first row) → open a new segment dict keyed by `sample_id = record_id`, deferring `headers`/`unmapped_headers`/`new_headers_vs_previous` to pass 2. `total_records`, `progress_cb` call sites/arguments, and `pause.checkpoint()` placement are unchanged.
  2. **Pass 2 (after the scan cursor is drained — `rows` empty, loop exited):** fetch `DATA` for exactly the segments' `sample_id`s, in chunks of 1000 (same batch size convention as pass 1, so a pathological station with many tiny segments still stays within SQL Server's ~2100-parameter limit per query): `SELECT ID, CAST(DATA AS NVARCHAR(MAX)) FROM dbo.TA_BUFFER_TABLE WITH (NOLOCK) WHERE ID IN (...)`. Build a `{id: data}` dict from the results, then iterate `segments` in order, running the existing `_repair_glued_tokens` → `headers` logic per segment (not per row) to fill in `headers`, `unmapped_headers`, and `new_headers_vs_previous` (compared against the *previous segment's* `headers`, exactly as today — first segment's is always `[]`).
- **Rejected/refined:** a pure comma-count fingerprint was proposed first and approved, but planning found it would silently merge the two segments in the project's own existing test (`test_timeline_splits_same_day_and_same_size_header_changes`, row 3 `"A,5,C,6"` has the same comma count as rows 1-2 but a different header) — the user then picked the `TRANSLATE`+`CHECKSUM` fingerprint instead, specifically to keep that case correct.

## What's left to the builder
- None of real consequence — the two-pass structure, the exact fingerprint expression, and the chunk size are all fixed above.

## Post-implementation fix (found by final review, not during design)
The first implementation masked digits with `#` (`TRANSLATE(..., '0123456789', '##########')`) rather than removing them, reasoning that "values stop affecting the hash." That reasoning was wrong: masking is a 1-for-1 character substitution, so it preserves the *digit count* of a value — `"A,1,B,2"` → `"A,#,B,#"` but `"A,9,B,10"` → `"A,#,B,##"`, a different string (and therefore a different `CHECKSUM`) despite identical headers. On real traceability data (torque/angle magnitudes, signs, decimals all vary row to row) this would have split a large fraction of genuinely-identical-structure rows into their own one-row segments, both burying the real schema-drift signal in noise and making pass 2 (which does a lookup per segment) slower than the original single-pass scan it was meant to replace. Two fixes landed together:
1. The fingerprint now **removes** digits and numeric punctuation (`.`, `-`, `+`) instead of masking them, closing the common numeric-value case.
2. Pass 2 now **merges adjacent segments whose actually-parsed headers are identical**, regardless of what the fingerprint said. This is the real correctness backstop: it makes the final output correct independent of how precise the fingerprint is — an over-eager fingerprint split now only costs a little extra pass-2 work, never a wrong result. The only remaining risk is a fingerprint *collision* between two adjacent rows with genuinely different headers (an under-split), which is the same class of risk any hash-based scheme carries and was not attempted to be closed further.

Also added during this fix: a fallback to the original full-DATA per-row scan on SQL Server older than 2017 (detected via `SERVERPROPERTY('ProductMajorVersion')`, since `TRANSLATE()` requires 2017+) instead of the endpoint 500ing, and a `pause.checkpoint()` per pass-2 chunk so a long pass 2 stays pausable.

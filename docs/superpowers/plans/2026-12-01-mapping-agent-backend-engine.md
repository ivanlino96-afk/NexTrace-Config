# Mapping Agent — Backend Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the backend engine that scans active operations overnight for Error-12-style unmapped headers, classifies each one (Numeric/X_Axis/Y_Axis automatically; Component/Lote as a suggested candidate, never auto-assigned), and stages the results in a per-DB JSON cache that a future review screen (separate plan) will read.

**Architecture:** A new `mapping_agent_usecases.py` module mirrors the existing `index_health_usecases.py` precedent exactly: pure functions for config/cache I/O, DB-querying functions that reuse the private helpers already defined in `trace_audit_router.py` (`_get_pyodbc_conn`, `_extract_signature`, `_repair_glued_tokens`), a classification function backed by the existing `anthropic` client pattern (`app/data/llm/anthropic_client.py`), and an `asyncio` loop registered in `main.py` exactly like `index_health_loop`. No new HTTP auth, no new INSERT path — this plan only produces read-only proposal data; applying a mapping still goes through the existing `SqlBox` + `ApiService.runTraceAuditSql` flow in a later plan.

**Tech Stack:** Python, FastAPI, pyodbc, `anthropic` SDK (already in `requirements.txt`), `unittest` (matches `backend/tests/test_hierarchy.py`), `unittest.mock` for DB cursor and Anthropic client stubs.

**Spec:** [docs/superpowers/specs/2026-12-01-error12-mapping-agent-design.md](../specs/2026-12-01-error12-mapping-agent-design.md)

## Scope note

The spec covers three independent subsystems: (1) this backend engine, (2) a new frontend "Mapping Proposals" review screen, (3) a "Suggest mapping" button inside the existing Fix Error Wizard. They're split into separate plans — this one first, since (2) and (3) both consume the cache file and the two endpoints this plan produces. Each plan ships working, independently testable software on its own.

## Global Constraints

- Never write to `TA_LINE_OPERATION_MAP` directly — this plan is read-only; it produces proposals, never SQL that executes itself.
- All reads against SQL Server use `WITH (NOLOCK)`.
- No f-string SQL in endpoints — only parameterized `cursor.execute(sql, params)`.
- The nightly scan runs in-process inside the FastAPI app (`asyncio.create_task`, like `index_health_loop`) — no new HTTP call, no new auth mechanism.
- Proposal/precedent cache is partitioned per DB (`mapping_proposals_<db>.json`) — never merged across DBs.
- Scan targets come from an explicit, human-maintained list (`mapping_scan_targets.json`), not from any frontend `localStorage` state.
- Only operations with an `id_GROUP` already configured in `TA_LINE_GROUP` are scanned, and only those whose `StationName` doesn't match the existing audit-exclusion keywords (`RECOVERY`, `RECUPERACION`, `PRUEBA`, `PRUEBAS`, `TEST`, `CALIDAD`, `LANZAMIENTO`, `ANALISIS`, `ANÁLISIS`).
- A dismissed header must never reappear in a later scan for the same operation.

## Review Focus

- A DATA string with a trailing comma / odd token count on one operation (known issue, see `project_error12_odd_elements_bug` memory) must not abort the whole nightly scan — it should skip that operation and continue with the rest. → Task 4.
- Transient contention on the shared SQL Server (documented incident, drain backoff fix 2026-11-28) means one DB failing mid-scan must not prevent the other configured DBs from being scanned. → Task 6.
- A header Ivan already dismissed must not resurface in the next scan for the same operation, even though it's still technically unmapped in the DB. → Task 2.
- A malformed or non-JSON response from the classification call must degrade to a low-confidence/no-proposal result for that header, not crash the operation's scan. → Task 5.
- A DB with zero candidate operations (none configured, or all excluded by keyword) must still produce a valid, empty cache file, not an error. → Task 6.

---

## File Structure

- Modify: `backend/app/core/config.py` — add `MAPPING_AGENT_MODEL` and `MAPPING_SCAN_INTERVAL_HOURS` constants.
- Modify: `backend/app/data/llm/anthropic_client.py` — add `classify_mapping_header(...)`.
- Create: `backend/app/usecases/mapping_agent_usecases.py` — scan targets I/O, cache I/O/merge, candidate discovery, unmapped-header+sample extraction, scan orchestration, the async loop.
- Modify: `backend/app/presentation/api/v1/trace_audit_router.py` — add `GET /mapping-proposals` and `POST /mapping-proposals/dismiss`.
- Modify: `backend/app/main.py` — register `mapping_scan_loop` on startup/shutdown, same pattern as `index_health_loop`.
- Create: `backend/tests/test_mapping_agent.py` — all tests for this plan.

---

### Task 1: Scan targets config (which DBs to scan)

**Files:**
- Create/Modify: `backend/app/usecases/mapping_agent_usecases.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Produces: `load_scan_targets() -> list[str]`, `save_scan_targets(targets: list[str]) -> None`. Both read/write a JSON file named `mapping_scan_targets.json` in the backend process's working directory (same convention as `index_health_cache_<db>.json` — no path prefix, relative to cwd).
- File format: `{"databases": ["NexTrace_CD6", "NexTrace_P68_Ford"]}`. Missing file → `load_scan_targets()` returns `[]` (nothing scanned, no error).

- [ ] **Step 1: Write the failing tests**

```python
import json, os, tempfile, unittest
from unittest import mock
from app.usecases import mapping_agent_usecases as mau

class TestScanTargets(unittest.TestCase):
    def test_load_scan_targets_missing_file_returns_empty(self):
        with mock.patch.object(mau, '_SCAN_TARGETS_FILE', '/tmp/does-not-exist-xyz.json'):
            self.assertEqual(mau.load_scan_targets(), [])

    def test_save_then_load_round_trip(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'mapping_scan_targets.json')
            with mock.patch.object(mau, '_SCAN_TARGETS_FILE', path):
                mau.save_scan_targets(['NexTrace_CD6', 'NexTrace_P68_Ford'])
                self.assertEqual(mau.load_scan_targets(), ['NexTrace_CD6', 'NexTrace_P68_Ford'])
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — `mapping_agent_usecases` module/attributes don't exist yet.

- [ ] **Step 3: Implement `_SCAN_TARGETS_FILE`, `load_scan_targets()`, `save_scan_targets(targets: list[str]) -> None` in `mapping_agent_usecases.py`**

`_SCAN_TARGETS_FILE = "mapping_scan_targets.json"` module-level constant (mockable by tests, matches the `_cache_filename` style already used in `index_health_usecases.py`). Read/write with `json.dump(..., indent=4)` like the existing cache precedent; wrap file I/O in try/except that logs and returns `[]` on any read error.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/usecases/mapping_agent_usecases.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): add scan targets config load/save"
```

---

### Task 2: Proposal cache — filename, read, and dismissed-header persistence

**Files:**
- Modify: `backend/app/usecases/mapping_agent_usecases.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces:
  - `_proposals_cache_filename(db_name: str) -> str` → `f"mapping_proposals_{safe_name}.json"` (same sanitizing regex as `index_health_usecases._cache_filename`).
  - `read_mapping_proposals(db_name: str) -> dict` → `{"db": db_name, "generated_at": str|None, "operations": [{"station_op": int, "dismissed_headers": list[str], "proposals": list[dict]}]}`. Missing/corrupt file → same shape with `generated_at: None, operations: []`.
  - `dismiss_mapping_proposal(db_name: str, station_op: int, header: str) -> dict` → loads the cache, adds `header` to that operation's `dismissed_headers` (creating the operation entry if missing), removes any proposal for that header already in `proposals`, writes the file back, returns the updated cache dict.
  - `_write_mapping_proposals(db_name: str, cache: dict) -> None` — internal helper, writes with `json.dump(..., indent=4)`.

- [ ] **Step 1: Write the failing tests**

```python
class TestProposalsCache(unittest.TestCase):
    def test_read_missing_cache_returns_empty_shape(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=os.path.join(d, 'nope.json')):
                cache = mau.read_mapping_proposals('NexTrace_CD6')
                self.assertEqual(cache, {"db": "NexTrace_CD6", "generated_at": None, "operations": []})

    def test_dismiss_adds_header_and_removes_matching_proposal(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'cache.json')
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=path):
                mau._write_mapping_proposals('NexTrace_CD6', {
                    "db": "NexTrace_CD6", "generated_at": "2026-12-01T00:00:00Z",
                    "operations": [{"station_op": 1835, "dismissed_headers": [],
                        "proposals": [{"name_in_header": "CAM_LABEL", "suggested_role": "component"}]}],
                })
                updated = mau.dismiss_mapping_proposal('NexTrace_CD6', 1835, 'CAM_LABEL')
                op = updated["operations"][0]
                self.assertIn('CAM_LABEL', op["dismissed_headers"])
                self.assertEqual(op["proposals"], [])

    def test_dismiss_creates_operation_entry_if_missing(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'cache.json')
            with mock.patch.object(mau, '_proposals_cache_filename', return_value=path):
                updated = mau.dismiss_mapping_proposal('NexTrace_CD6', 1835, 'CAM_LABEL')
                self.assertEqual(updated["operations"][0]["station_op"], 1835)
                self.assertIn('CAM_LABEL', updated["operations"][0]["dismissed_headers"])
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — functions don't exist yet.

- [ ] **Step 3: Implement the four functions above in `mapping_agent_usecases.py`**

Follow the exact try/except-and-log pattern already used by `index_health_usecases.read_index_health_cache`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/usecases/mapping_agent_usecases.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): add proposal cache read/dismiss with per-DB partitioning"
```

---

### Task 3: Candidate operation discovery

**Files:**
- Modify: `backend/app/usecases/mapping_agent_usecases.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Consumes: nothing new.
- Produces: `get_candidate_operations(conn) -> list[dict]`, taking an already-open pyodbc connection (caller owns connect/close, matching the plan's existing-connection pattern in Task 4), returning `[{"station_op": int, "station_name": str, "id_group": int, "assembly_name": str}]` — excludes rows whose `station_name` contains (case-insensitive) any of `_EXCLUDED_KEYWORDS = ["RECOVERY", "RECUPERACION", "PRUEBA", "PRUEBAS", "TEST", "CALIDAD", "LANZAMIENTO", "ANALISIS", "ANÁLISIS"]`.

- [ ] **Step 1: Write the failing tests**

```python
class TestCandidateOperations(unittest.TestCase):
    def _mock_conn(self, rows):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.fetchall.return_value = rows
        cur.description = [('StationOP',), ('StationName',), ('id_GROUP',), ('AssemblyName',)]
        return conn

    def test_excludes_blacklisted_keyword_case_insensitive(self):
        conn = self._mock_conn([
            (1835, 'Rundown Angle', 134, 'SHFLB'),
            (1840, 'recovery station', 135, 'CAMLB'),
        ])
        result = mau.get_candidate_operations(conn)
        self.assertEqual([r['station_op'] for r in result], [1835])

    def test_returns_empty_list_when_no_rows(self):
        conn = self._mock_conn([])
        self.assertEqual(mau.get_candidate_operations(conn), [])
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — `get_candidate_operations` doesn't exist yet.

- [ ] **Step 3: Implement `get_candidate_operations(conn)` in `mapping_agent_usecases.py`**

Query:
```sql
SELECT o.StationOP, o.StationName, o.id_GROUP, g.AssemblyName
FROM dbo.TA_LINE_OPERATION o WITH (NOLOCK)
JOIN dbo.TA_LINE_GROUP g WITH (NOLOCK) ON g.id = o.id_GROUP
WHERE o.id_GROUP IS NOT NULL
```
Fetch rows via `_rows_to_dicts(cur)` (import from `trace_audit_router` rather than reimplementing — it calls `cursor.fetchall()` internally and zips against `cursor.description`), giving dicts keyed by the raw column names (`StationOP`, `StationName`, `id_GROUP`, `AssemblyName`). Re-key each into the function's own output shape (`station_op`, `station_name`, `id_group`, `assembly_name`), then filter out any row whose `station_name` contains (case-insensitive) a substring from `_EXCLUDED_KEYWORDS`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/usecases/mapping_agent_usecases.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): add candidate operation discovery with audit-keyword exclusion"
```

---

### Task 4: Unmapped headers with sample values per operation

**Files:**
- Modify: `backend/app/usecases/mapping_agent_usecases.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Consumes: `_extract_signature(data_str: str) -> tuple[str, list[str], str, int]` and `_rows_to_dicts(cursor) -> list[dict]` from `app.presentation.api.v1.trace_audit_router` (import directly — same cross-module reuse this router already does internally). Takes an already-open connection; opening it is `run_mapping_scan`'s job (Task 6).
- Produces: `get_unmapped_headers_with_samples(conn, station_op: int) -> list[dict]` → `[{"name_in_header": str, "sample_values": list[str], "record_count": int}]`, one entry per header present in the dominant current-month structure that isn't yet in `TA_LINE_OPERATION_MAP` for that OP's `id_GROUP`. On any exception while processing one `station_op`, logs and returns `[]` for that OP rather than raising (Review Focus item 1).

- [ ] **Step 1: Write the failing tests**

```python
class TestUnmappedHeaders(unittest.TestCase):
    def test_returns_empty_list_on_internal_exception(self):
        conn = mock.MagicMock()
        conn.cursor.side_effect = RuntimeError("boom")
        result = mau.get_unmapped_headers_with_samples(conn, 1835)
        self.assertEqual(result, [])

    def test_extracts_sample_value_for_unmapped_header(self):
        conn = mock.MagicMock()
        cur = conn.cursor.return_value
        cur.description = [('yr',), ('mo',), ('cc',), ('cnt',), ('sample_id',)]  # used by _rows_to_dicts for the bucket query only
        # 1) month/shape buckets, 2) sample DATA row, 3) id_GROUP lookup, 4) mapped headers
        cur.fetchall.side_effect = [
            [(2026, 11, 3, 10, 501)],                       # bucket: 1 segment
            [(501, 'TORQUE_FINAL,12.4,CAM_LABEL,X9T')],      # sample DATA for that segment
            [('CAM_LABEL',)],                                # already-mapped headers
        ]
        cur.fetchone.return_value = (134,)                  # id_GROUP
        result = mau.get_unmapped_headers_with_samples(conn, 1835)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]['name_in_header'], 'TORQUE_FINAL')
        self.assertEqual(result[0]['sample_values'], ['12.4'])
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — function doesn't exist yet.

- [ ] **Step 3: Implement `get_unmapped_headers_with_samples(conn, station_op)` in `mapping_agent_usecases.py`**

Wrap the whole body in try/except returning `[]` on error (log via `print(f"Error scanning station_op {station_op}: {e}")`, matching the existing `except Exception as e: print(...)` style elsewhere in this codebase). Reuse the exact bucket→dominant-month→sample→signature approach already implemented in `get_structure_timeline` (`trace_audit_router.py:419-524`): get the dominant month's sample DATA, call `_extract_signature` to get `headers`, intersect with headers NOT in the mapped set, then re-split the sample DATA string on commas to pair each header with its positional value (same even/odd pairing `_extract_signature` itself uses internally) to populate `sample_values`. One sample value per header is enough for this plan — Task 5's classifier works with whatever list it's given.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/usecases/mapping_agent_usecases.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): extract unmapped headers with sample values per operation"
```

---

### Task 5: LLM classification of a single header

**Files:**
- Modify: `backend/app/core/config.py`
- Modify: `backend/app/data/llm/anthropic_client.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Produces:
  - `config.MAPPING_AGENT_MODEL = os.getenv("MAPPING_AGENT_MODEL", "claude-sonnet-4-6")`
  - `config.MAPPING_SCAN_INTERVAL_HOURS = float(os.getenv("MAPPING_SCAN_INTERVAL_HOURS", "24"))`
  - `anthropic_client.classify_mapping_header(header: str, sample_values: list[str], candidate_components: list[str]) -> dict` → always returns `{"suggested_numeric": bool, "suggested_x_axis": bool, "suggested_y_axis": bool, "suggested_role": "process_value"|"component"|"lot", "candidate_components": list[str], "confidence": "high"|"low", "rationale": str}`. Never raises — a malformed/non-JSON model response or any API error is caught and converted to `{"suggested_numeric": False, "suggested_x_axis": False, "suggested_y_axis": False, "suggested_role": "process_value", "candidate_components": [], "confidence": "low", "rationale": "classification failed: <reason>"}` (Review Focus item 4).

- [ ] **Step 1: Write the failing tests**

```python
class TestClassifyMappingHeader(unittest.TestCase):
    def test_parses_valid_json_response(self):
        fake_response = mock.MagicMock()
        fake_response.content = [mock.MagicMock(text='{"suggested_numeric": true, "suggested_x_axis": true, "suggested_y_axis": true, "suggested_role": "process_value", "candidate_components": [], "confidence": "high", "rationale": "Header name and samples are numeric torque readings"}')]
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.return_value = fake_response
            result = mau_llm.classify_mapping_header('TORQUE_FINAL', ['12.4', '11.9'], ['SHFLB', 'CAMLB'])
        self.assertTrue(result['suggested_numeric'])
        self.assertEqual(result['suggested_role'], 'process_value')
        self.assertEqual(result['confidence'], 'high')

    def test_malformed_response_degrades_to_low_confidence(self):
        fake_response = mock.MagicMock()
        fake_response.content = [mock.MagicMock(text='not json at all')]
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.return_value = fake_response
            result = mau_llm.classify_mapping_header('CAM_LABEL', ['X9T'], ['SHFLB'])
        self.assertEqual(result['confidence'], 'low')
        self.assertEqual(result['suggested_role'], 'process_value')

    def test_api_exception_degrades_to_low_confidence(self):
        with mock.patch('anthropic.Anthropic') as MockClient:
            MockClient.return_value.messages.create.side_effect = RuntimeError("timeout")
            result = mau_llm.classify_mapping_header('CAM_LABEL', ['X9T'], ['SHFLB'])
        self.assertEqual(result['confidence'], 'low')
```
(`mau_llm` = `from app.data.llm import anthropic_client as mau_llm`.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — `classify_mapping_header` doesn't exist yet.

- [ ] **Step 3: Implement `classify_mapping_header(...)` in `anthropic_client.py`**

Add a second system prompt (`MAPPING_SYSTEM_PROMPT`) instructing the model to answer with **only** a JSON object matching the exact keys above — no prose, no markdown fences — given the header name, its sample values, and the list of known component names for that operation (`candidate_components` input, from `TA_ASSEMBLY_DEF` — sourced by the caller in Task 6, not this function). Parse `message.content[0].text` with `json.loads`, wrapped in try/except that returns the low-confidence fallback dict on any `json.JSONDecodeError`, `KeyError`, or exception from the API call itself. Use `config.MAPPING_AGENT_MODEL`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/core/config.py backend/app/data/llm/anthropic_client.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): add LLM header classification with graceful degradation"
```

---

### Task 6: Scan orchestration — `run_mapping_scan()` and candidate components lookup

**Files:**
- Modify: `backend/app/usecases/mapping_agent_usecases.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Consumes: `load_scan_targets()` (Task 1), `read_mapping_proposals()`/`_write_mapping_proposals()`/`_proposals_cache_filename()` (Task 2), `get_candidate_operations(conn)` (Task 3), `get_unmapped_headers_with_samples(conn, station_op)` (Task 4), `db_manager` from `app.data.database` (consumed the same way `index_health_usecases.py` consumes it, for `is_simulation`), `_get_pyodbc_conn` from `trace_audit_router`.
- **Import style matters for testability:** `mapping_agent_usecases.py` must import the module, not the function — `from app.data.llm import anthropic_client` — and call `anthropic_client.classify_mapping_header(...)` at the call site. Do **not** `from app.data.llm.anthropic_client import classify_mapping_header`: that binds a local copy at import time that `mock.patch('app.data.llm.anthropic_client.classify_mapping_header', ...)` (used by this task's own tests) cannot intercept, since patching the source module's attribute only affects callers that look it up through the module each time.
- Produces:
  - `get_assembly_candidates(conn) -> list[str]` — `SELECT DISTINCT Parent FROM dbo.TA_ASSEMBLY_DEF WITH (NOLOCK)` unioned with `SELECT DISTINCT Child FROM dbo.TA_ASSEMBLY_DEF WITH (NOLOCK)`, deduplicated, sorted.
  - `run_mapping_scan() -> dict` → `{"scanned_at": iso str, "databases": {db_name: {"operations_scanned": int, "proposals_written": int}}}`. For each `db_name` in `load_scan_targets()`: open a connection via `_get_pyodbc_conn(db_name=db_name)`; on any exception for that DB, log it, record `{"error": str(e)}` for that DB in the result, and continue to the next DB (Review Focus item 2) — never let one DB's failure stop the loop. For each candidate operation, build each unmapped header's proposal via `classify_mapping_header`, skip any header present in that operation's existing `dismissed_headers` (loaded from the prior cache), and write the merged cache via `_write_mapping_proposals`. If `db_manager.is_simulation` is true, skip all DB work entirely and return `{"scanned_at": ..., "databases": {}, "skipped": "simulation_mode"}` (same convention as `run_index_health_check`).

- [ ] **Step 1: Write the failing tests**

```python
class TestRunMappingScan(unittest.TestCase):
    def test_skips_entirely_in_simulation_mode(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', True):
            result = mau.run_mapping_scan()
        self.assertEqual(result['skipped'], 'simulation_mode')

    def test_empty_scan_targets_produces_empty_result(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=[]):
            result = mau.run_mapping_scan()
        self.assertEqual(result['databases'], {})

    def test_one_db_failure_does_not_block_the_next_db(self):
        def fake_conn(db_name=None, autocommit=True):
            if db_name == 'DB_BROKEN':
                raise RuntimeError("connection refused")
            return mock.MagicMock()
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_BROKEN', 'DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', side_effect=fake_conn), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[]):
            result = mau.run_mapping_scan()
        self.assertIn('error', result['databases']['DB_BROKEN'])
        self.assertEqual(result['databases']['DB_OK']['operations_scanned'], 0)

    def test_db_with_zero_candidate_operations_produces_empty_cache(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_EMPTY']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=mock.MagicMock()), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[]), \
             mock.patch.object(mau, '_write_mapping_proposals') as write_mock:
            result = mau.run_mapping_scan()
        self.assertEqual(result['databases']['DB_EMPTY']['operations_scanned'], 0)
        written_cache = write_mock.call_args[0][1]
        self.assertEqual(written_cache['operations'], [])

    def test_dismissed_header_excluded_from_new_proposals(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=mock.MagicMock()), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[{"station_op": 1835, "station_name": "Rundown Angle", "id_group": 134, "assembly_name": "SHFLB"}]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=[{"name_in_header": "CAM_LABEL", "sample_values": ["X9T"], "record_count": 10}]), \
             mock.patch.object(mau, 'get_assembly_candidates', return_value=["SHFLB", "CAMLB"]), \
             mock.patch.object(mau, 'read_mapping_proposals', return_value={"db": "DB_OK", "generated_at": None, "operations": [{"station_op": 1835, "dismissed_headers": ["CAM_LABEL"], "proposals": []}]}), \
             mock.patch('app.data.llm.anthropic_client.classify_mapping_header') as classify_mock, \
             mock.patch.object(mau, '_write_mapping_proposals') as write_mock:
            mau.run_mapping_scan()
        written_cache = write_mock.call_args[0][1]
        self.assertEqual(written_cache['operations'][0]['proposals'], [])
        # Dismissed headers are filtered out BEFORE classification, not after —
        # no need to pay for an LLM call on a header Ivan already said no to.
        classify_mock.assert_not_called()

    def test_non_dismissed_header_is_classified_and_merged_into_proposal(self):
        with mock.patch.object(mau.db_manager, 'is_simulation', False), \
             mock.patch.object(mau, 'load_scan_targets', return_value=['DB_OK']), \
             mock.patch.object(mau, '_get_pyodbc_conn', return_value=mock.MagicMock()), \
             mock.patch.object(mau, 'get_candidate_operations', return_value=[{"station_op": 1835, "station_name": "Rundown Angle", "id_group": 134, "assembly_name": "SHFLB"}]), \
             mock.patch.object(mau, 'get_unmapped_headers_with_samples', return_value=[{"name_in_header": "TORQUE_FINAL", "sample_values": ["12.4"], "record_count": 50}]), \
             mock.patch.object(mau, 'get_assembly_candidates', return_value=["SHFLB", "CAMLB"]), \
             mock.patch.object(mau, 'read_mapping_proposals', return_value={"db": "DB_OK", "generated_at": None, "operations": []}), \
             mock.patch('app.data.llm.anthropic_client.classify_mapping_header', return_value={
                 "suggested_numeric": True, "suggested_x_axis": True, "suggested_y_axis": True,
                 "suggested_role": "process_value", "candidate_components": [], "confidence": "high",
                 "rationale": "Numeric torque reading",
             }) as classify_mock, \
             mock.patch.object(mau, '_write_mapping_proposals') as write_mock:
            mau.run_mapping_scan()
        classify_mock.assert_called_once_with('TORQUE_FINAL', ['12.4'], ["SHFLB", "CAMLB"])
        written_cache = write_mock.call_args[0][1]
        proposal = written_cache['operations'][0]['proposals'][0]
        self.assertEqual(proposal['name_in_header'], 'TORQUE_FINAL')
        self.assertEqual(proposal['record_count'], 50)
        self.assertTrue(proposal['suggested_numeric'])
        self.assertEqual(proposal['confidence'], 'high')
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — `run_mapping_scan`/`get_assembly_candidates` don't exist yet.

- [ ] **Step 3: Implement `get_assembly_candidates(conn)` and `run_mapping_scan()` in `mapping_agent_usecases.py`**

`run_mapping_scan` is the composition root: loop DBs → loop candidate operations → **filter out any header already in that operation's `dismissed_headers` (from the prior cache) before doing anything else with it** → for each header that survives the filter, call `anthropic_client.classify_mapping_header(name_in_header, sample_values, candidate_components)` → assemble each header's full proposal dict (merging the classifier's output with `name_in_header`, `sample_values`, `record_count` from Task 4) → write the cache, preserving `dismissed_headers` unchanged from whatever was already on disk for that operation. A dismissed header must never reach `classify_mapping_header` — there's no reason to pay for a classification call on something Ivan already said no to.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/usecases/mapping_agent_usecases.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): add run_mapping_scan orchestration with per-DB fault isolation"
```

---

### Task 7: Nightly loop registration

**Files:**
- Modify: `backend/app/usecases/mapping_agent_usecases.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Consumes: `run_mapping_scan()` (Task 6), `config.MAPPING_SCAN_INTERVAL_HOURS` (Task 5).
- Produces: `async def mapping_scan_loop(interval_hours: float)` — identical shape to `index_health_loop`: runs `run_mapping_scan()` immediately via `asyncio.to_thread`, catches and logs any exception without stopping the loop, then `asyncio.sleep(interval_hours * 3600)`, forever.

- [ ] **Step 1: Write the failing test**

```python
class TestMappingScanLoop(unittest.IsolatedAsyncioTestCase):
    async def test_loop_runs_scan_and_sleeps(self):
        with mock.patch.object(mau, 'run_mapping_scan', return_value={}) as scan_mock, \
             mock.patch('asyncio.sleep', side_effect=asyncio.CancelledError):
            with self.assertRaises(asyncio.CancelledError):
                await mau.mapping_scan_loop(24.0)
        scan_mock.assert_called_once()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — `mapping_scan_loop` doesn't exist yet.

- [ ] **Step 3: Implement `mapping_scan_loop(interval_hours)` in `mapping_agent_usecases.py`, register it in `main.py`**

In `mapping_agent_usecases.py`, copy the exact structure of `index_health_loop`. In `main.py`, add the import and two `@app.on_event` handlers (`start_mapping_scan_loop` / `stop_mapping_scan_loop`), copying the `index_health_task` start/cancel pattern verbatim with `app.state.mapping_scan_task`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/usecases/mapping_agent_usecases.py backend/app/main.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): register nightly scan loop on app startup/shutdown"
```

---

### Task 8: Read and dismiss endpoints

**Files:**
- Modify: `backend/app/presentation/api/v1/trace_audit_router.py`
- Test: `backend/tests/test_mapping_agent.py`

**Interfaces:**
- Consumes: `read_mapping_proposals(db_name)`, `dismiss_mapping_proposal(db_name, station_op, header)` (Task 2).
- Produces:
  - `GET /trace-audit/mapping-proposals?dbName=<optional>` → returns `read_mapping_proposals(dbName or <active db>)` as-is (same bare-dict-return convention as `structure-timeline`, no Pydantic response model).
  - `POST /trace-audit/mapping-proposals/dismiss` body `{"dbName": str | None, "station_op": int, "header": str}` → calls `dismiss_mapping_proposal` and returns the updated cache.

- [ ] **Step 1: Write the failing tests**

There is no existing precedent for FastAPI `TestClient` in this repo's test suite — `test_hierarchy.py` only tests Pydantic schemas directly. Set this up from scratch, at module level in `test_mapping_agent.py`:

```python
from fastapi.testclient import TestClient
from app.main import app
from app.core.security import get_current_user, AuthenticatedUser

app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
    oid="test-oid", name="Test User", email="test@example.com", is_admin=True,
)
client = TestClient(app)

class TestMappingProposalsEndpoints(unittest.TestCase):
    def test_get_mapping_proposals_returns_cache_shape(self):
        with mock.patch('app.presentation.api.v1.trace_audit_router.read_mapping_proposals',
                         return_value={"db": "NexTrace_CD6", "generated_at": None, "operations": []}):
            resp = client.get("/api/v1/trace-audit/mapping-proposals?dbName=NexTrace_CD6")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["db"], "NexTrace_CD6")

    def test_dismiss_endpoint_calls_usecase_with_body_fields(self):
        with mock.patch('app.presentation.api.v1.trace_audit_router.dismiss_mapping_proposal',
                         return_value={"db": "NexTrace_CD6", "operations": []}) as dismiss_mock:
            resp = client.post("/api/v1/trace-audit/mapping-proposals/dismiss",
                                json={"dbName": "NexTrace_CD6", "station_op": 1835, "header": "CAM_LABEL"})
        self.assertEqual(resp.status_code, 200)
        dismiss_mock.assert_called_once_with("NexTrace_CD6", 1835, "CAM_LABEL")
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: FAIL — endpoints don't exist yet (404).

- [ ] **Step 3: Implement both endpoints in `trace_audit_router.py`**

`mapping_agent_usecases.py` already imports `trace_audit_router` at module level (for `_rows_to_dicts`/`_extract_signature`/`_get_pyodbc_conn`, Tasks 3-4) — importing `read_mapping_proposals`/`dismiss_mapping_proposal` back at `trace_audit_router.py`'s module level would create a circular import. Import them **locally, inside each endpoint function body** instead (`from app.usecases.mapping_agent_usecases import read_mapping_proposals` inside `get_mapping_proposals`, same for `dismiss_mapping_proposal` inside the POST endpoint) — both modules are fully loaded by the time a request handler runs, so this breaks the cycle at zero cost. `mock.patch('app.presentation.api.v1.trace_audit_router.read_mapping_proposals', ...)` (as this task's own tests use) still works with a function-local import, since the patch target is the *source* module's attribute, which the local import looks up fresh on every call. Wrap each body in the existing `try/except: handle_exception(e)` pattern used by every other endpoint in this router. Use a small inline Pydantic model for the POST body (`station_op: int`, `header: str`, `dbName: Optional[str] = None`) — no need for a shared schema file given this router's existing convention of defining small request models inline where needed.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python -m pytest tests/test_mapping_agent.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/presentation/api/v1/trace_audit_router.py backend/tests/test_mapping_agent.py
git commit -m "feat(mapping-agent): add mapping-proposals read and dismiss endpoints"
```

---

## After this plan

Two follow-up plans consume what this one produces, each a separate brainstorming pass before its own plan:
- **Mapping Proposals review screen** (frontend): reads `GET /mapping-proposals`, renders the batch-review UI sketched in the design doc, and reuses the existing `buildInsertSql` + `SqlBox` + `ApiService.runTraceAuditSql` flow to apply accepted proposals — no new "apply" endpoint needed.
- **Suggest mapping in the Fix Error Wizard** (frontend + a thin wrapper endpoint around `classify_mapping_header` for on-demand, single-header use).

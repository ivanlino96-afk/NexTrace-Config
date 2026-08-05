# Buffer Records Table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new "Registros del Buffer" section to TraceAuditView dashboard with all buffer records and error code filtering.

**Architecture:** 
- Backend: New endpoint `/trace-audit/buffer-records` queries `TA_TRACE_BUFFER` with `WITH (NOLOCK)` and returns list of records
- Frontend: Load records on dashboard init, display in table, filter client-side by error code dropdown

**Tech Stack:** FastAPI (backend), React 19 + TypeScript (frontend), Tailwind CSS v4, Framer Motion

## Global Constraints
- All queries to SQL Server include `WITH (NOLOCK)` hint
- Assembly names convert to uppercase with spaces → underscores
- No `DELETE` operations allowed (HTTP 403)
- Use only Tailwind custom components (no external UI libraries)
- Use lucide-react for icons only
- Use `motion` from `motion/react` for animations
- Dark mode: always add `dark:` variants for colors/backgrounds

---

## Task 1: Backend Repository Method

**Files:**
- Modify: `backend/app/domain/repositories/trace_repository.py`

**Interfaces:**
- Consumes: Database session (from FastAPI Depends)
- Produces: `get_buffer_records() -> List[dict]` returning list of records with id, StationID, StationOP, Serial, Error_Code, Error_Message, Timestamp

- [ ] **Step 1: Open trace_repository.py and find the class TraceRepository**

File location: `backend/app/domain/repositories/trace_repository.py`

This file should contain a `TraceRepository` class with methods like `get_totals()`, `get_by_station()`, etc.

- [ ] **Step 2: Add the new method at the end of TraceRepository class**

```python
def get_buffer_records(self) -> List[dict]:
    """
    Get all records from TA_TRACE_BUFFER with error information.
    Returns all records; frontend filters client-side by error code.
    """
    from sqlalchemy import text
    
    query = text("""
        SELECT 
            id,
            StationID,
            StationOP,
            Serial,
            Error_Code,
            Error_Message,
            Timestamp
        FROM TA_TRACE_BUFFER WITH (NOLOCK)
        ORDER BY Timestamp DESC
    """)
    
    result = self.session.execute(query)
    rows = result.fetchall()
    
    return [
        {
            'id': row.id,
            'StationID': row.StationID,
            'StationOP': row.StationOP,
            'Serial': row.Serial,
            'Error_Code': row.Error_Code,
            'Error_Message': row.Error_Message,
            'Timestamp': row.Timestamp.isoformat() if row.Timestamp else None,
        }
        for row in rows
    ]
```

- [ ] **Step 3: Commit**

```bash
cd backend
git add app/domain/repositories/trace_repository.py
git commit -m "feat: add get_buffer_records method to TraceRepository"
```

---

## Task 2: Backend Pydantic Schema

**Files:**
- Modify: `backend/app/presentation/schemas/hierarchy_schemas.py`

**Interfaces:**
- Consumes: Nothing
- Produces: `TraceBufferRecord` Pydantic model with fields: id, StationID, StationOP, Serial, Error_Code (optional), Error_Message (optional), Timestamp

- [ ] **Step 1: Open hierarchy_schemas.py and scroll to the bottom**

File location: `backend/app/presentation/schemas/hierarchy_schemas.py`

This file should have other Trace-related schemas like `TraceBufferTotalsResponse`, `TraceErrorCodeSummaryResponse`, etc.

- [ ] **Step 2: Add TraceBufferRecord schema before the last schema**

```python
class TraceBufferRecord(BaseModel):
    """Single record from TA_TRACE_BUFFER"""
    id: int
    StationID: str
    StationOP: str
    Serial: str
    Error_Code: Optional[int] = None
    Error_Message: Optional[str] = None
    Timestamp: str  # ISO format datetime
```

- [ ] **Step 3: Commit**

```bash
cd backend
git add app/presentation/schemas/hierarchy_schemas.py
git commit -m "feat: add TraceBufferRecord Pydantic schema"
```

---

## Task 3: Backend Endpoint

**Files:**
- Modify: `backend/app/presentation/api/v1/endpoints.py`

**Interfaces:**
- Consumes: TraceRepository.get_buffer_records() from Task 1
- Produces: `GET /api/v1/trace-audit/buffer-records` returning List[TraceBufferRecord]

- [ ] **Step 1: Open endpoints.py and find the trace_audit router**

File location: `backend/app/presentation/api/v1/endpoints.py`

Look for the section with `/trace-audit/totals`, `/trace-audit/by-station`, etc. This is where you'll add the new endpoint.

- [ ] **Step 2: Add the new endpoint route**

Find the line with `@router.get("/totals")` (or similar trace-audit route), and add this route after the other trace-audit endpoints:

```python
@router.get("/buffer-records")
def get_buffer_records(use_case: TraceAuditUseCase = Depends(get_trace_audit_use_case)):
    """Get all records from trace buffer with error information"""
    try:
        records = use_case.get_buffer_records()
        return records
    except Exception as e:
        handle_exception(e)
```

- [ ] **Step 3: Add the use case method if not exists**

Check if `TraceAuditUseCase` has a method `get_buffer_records()`. If not, open:
`backend/app/domain/usecases/trace_audit_use_case.py`

And add:

```python
def get_buffer_records(self) -> list:
    """Get all records from trace buffer"""
    return self.repository.get_buffer_records()
```

- [ ] **Step 4: Commit**

```bash
cd backend
git add app/presentation/api/v1/endpoints.py
if [ -f app/domain/usecases/trace_audit_use_case.py ]; then
  git add app/domain/usecases/trace_audit_use_case.py
fi
git commit -m "feat: add GET /trace-audit/buffer-records endpoint"
```

---

## Task 4: Frontend Entity Type

**Files:**
- Modify: `frontend/src/domain/entities/index.ts`

**Interfaces:**
- Consumes: Nothing
- Produces: `TraceBufferRecord` TypeScript interface

- [ ] **Step 1: Open domain/entities/index.ts**

File location: `frontend/src/domain/entities/index.ts`

This file contains all entity interfaces. Find other Trace-related interfaces like `TraceBufferTotals`, `TraceActiveError`, etc.

- [ ] **Step 2: Add TraceBufferRecord interface**

Add this at the end of the file, after the other Trace interfaces:

```typescript
export interface TraceBufferRecord {
  id: number;
  StationID: string;
  StationOP: string;
  Serial: string;
  Error_Code: number | null;
  Error_Message: string | null;
  Timestamp: string;
}
```

- [ ] **Step 3: Commit**

```bash
cd frontend
git add src/domain/entities/index.ts
git commit -m "feat: add TraceBufferRecord interface"
```

---

## Task 5: Frontend API Service Method

**Files:**
- Modify: `frontend/src/data/datasources/api.ts`

**Interfaces:**
- Consumes: TraceBufferRecord from Task 4
- Produces: `static getTraceBufferRecords(): Promise<TraceBufferRecord[]>`

- [ ] **Step 1: Open api.ts**

File location: `frontend/src/data/datasources/api.ts`

This is the single point of access for all HTTP calls. Find other `getTrace*` methods.

- [ ] **Step 2: Add the new API method**

Find where other trace-audit methods are (around line 430+), and add:

```typescript
static getTraceBufferRecords(): Promise<TraceBufferRecord[]> {
  return this.request<TraceBufferRecord[]>('/trace-audit/buffer-records');
}
```

- [ ] **Step 3: Commit**

```bash
cd frontend
git add src/data/datasources/api.ts
git commit -m "feat: add getTraceBufferRecords API method"
```

---

## Task 6: Frontend State and Logic

**Files:**
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx` (lines 305-380, state section)

**Interfaces:**
- Consumes: TraceBufferRecord from Task 4, ApiService.getTraceBufferRecords() from Task 5
- Produces: State variables and callbacks for buffer records

- [ ] **Step 1: Add state variables after existing tab states**

In TraceAuditView.tsx, find the section around line 305 where other state is declared:

```typescript
// Tab 1 — Dashboard (add these AFTER existing tab states)
const [bufferRecords, setBufferRecords] = useState<TraceBufferRecord[]>([]);
const [loadingRecords, setLoadingRecords] = useState(false);
const [selectedErrorCode, setSelectedErrorCode] = useState<number | null | 'all'>('all');
```

- [ ] **Step 2: Add loadBufferRecords callback**

Find the section with other callbacks like `loadTotals`, `loadStations`, etc. (around line 332), and add:

```typescript
const loadBufferRecords = useCallback(async () => {
  setLoadingRecords(true);
  try {
    const records = await ApiService.getTraceBufferRecords();
    setBufferRecords(records);
  } catch (e: unknown) {
    onToast((e as Error).message, 'error');
  } finally {
    setLoadingRecords(false);
  }
}, [onToast]);
```

- [ ] **Step 3: Add useMemo hooks for filtering**

Add these after the `loadBufferRecords` callback:

```typescript
const uniqueCodes = useMemo(() => {
  const codes = new Set(bufferRecords.map(r => r.Error_Code).filter(c => c !== null) as number[]);
  return Array.from(codes).sort((a, b) => a - b);
}, [bufferRecords]);

const filteredRecords = useMemo(() => {
  if (selectedErrorCode === 'all') return bufferRecords;
  return bufferRecords.filter(r => r.Error_Code === selectedErrorCode);
}, [bufferRecords, selectedErrorCode]);
```

- [ ] **Step 4: Add handleErrorCodeFilter callback**

Add after the useMemo hooks:

```typescript
const handleErrorCodeFilter = useCallback((code: number | 'all') => {
  setSelectedErrorCode(code);
}, []);
```

- [ ] **Step 5: Update switchTab to load buffer records**

Find the `switchTab` function (around line 373) and modify the dashboard case:

Change from:
```typescript
if (t === 'dashboard') { loadTotals(); loadErrorCodes(); }
```

To:
```typescript
if (t === 'dashboard') { loadTotals(); loadErrorCodes(); loadBufferRecords(); }
```

- [ ] **Step 6: Update useEffect initialization to load buffer records**

Find the `useEffect` hook (around line 383, which you fixed in the earlier session), and modify it:

Change from:
```typescript
useEffect(() => {
  if (!tabInited.dashboard) {
    setTabInited(prev => ({ ...prev, dashboard: true }));
    loadTotals();
    loadErrorCodes();
    loadStations();
  }
}, []);
```

To:
```typescript
useEffect(() => {
  if (!tabInited.dashboard) {
    setTabInited(prev => ({ ...prev, dashboard: true }));
    loadTotals();
    loadErrorCodes();
    loadStations();
    loadBufferRecords();
  }
}, []);
```

- [ ] **Step 7: Commit**

```bash
cd frontend
git add src/presentation/views/TraceAuditView.tsx
git commit -m "feat: add buffer records state, callbacks, and filtering logic"
```

---

## Task 7: Frontend UI Component (Buffer Records Table)

**Files:**
- Modify: `frontend/src/presentation/views/TraceAuditView.tsx` (rendering section, above "Top Estaciones")

**Interfaces:**
- Consumes: bufferRecords, filteredRecords, uniqueCodes, loadingRecords, selectedErrorCode, handleErrorCodeFilter from Task 6
- Produces: Rendered table section with dropdown filter

- [ ] **Step 1: Find the dashboard tab rendering section**

In TraceAuditView.tsx, find where the dashboard content is rendered. Look for the section with `tab === 'dashboard'` and the KPI cards. This should be around line 600+.

- [ ] **Step 2: Locate where to insert the new section**

Find the section that renders "Top Estaciones con Errores" (around line 747). The buffer records table should go BEFORE this section.

- [ ] **Step 3: Insert the Buffer Records Table section**

Add this JSX block BEFORE the "Top Estaciones con Errores" section:

```tsx
{/* Registros del Buffer */}
<div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
  <div className="flex items-center gap-2 mb-2">
    <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
    <h2 className="text-[15px] font-semibold text-neutral-800 dark:text-neutral-100">
      Registros del Buffer
    </h2>
  </div>
  
  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
    Total: {filteredRecords.length} / {bufferRecords.length} registros
  </p>

  {/* Dropdown + Load Button */}
  <div className="flex gap-3 mb-4">
    <div className="relative flex-1 max-w-xs">
      <select
        value={selectedErrorCode === 'all' ? 'all' : selectedErrorCode ?? 'none'}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'all') handleErrorCodeFilter('all');
          else if (val === 'none') handleErrorCodeFilter(null);
          else handleErrorCodeFilter(parseInt(val));
        }}
        className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <option value="all">Todos los códigos</option>
        <option value="none">Sin error</option>
        {uniqueCodes.map(code => (
          <option key={code} value={code}>
            Error {code}
          </option>
        ))}
      </select>
      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 transform -translate-y-1/2 pointer-events-none" />
    </div>

    <button
      onClick={loadBufferRecords}
      disabled={loadingRecords}
      className="bg-sky-600 hover:bg-sky-700 disabled:bg-slate-400 text-white rounded-full px-4 py-2 text-xs font-bold transition-all active:scale-95 shadow-md flex items-center gap-2"
    >
      {loadingRecords ? (
        <>
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Cargando
        </>
      ) : (
        <>
          <RefreshCw className="w-3.5 h-3.5" />
          Cargar
        </>
      )}
    </button>
  </div>

  {/* Loading State */}
  {loadingRecords && (
    <div className="flex items-center justify-center py-8 gap-2">
      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
      <span className="text-sm text-slate-600 dark:text-slate-400">Cargando registros...</span>
    </div>
  )}

  {/* Empty State */}
  {!loadingRecords && filteredRecords.length === 0 && bufferRecords.length > 0 && (
    <div className="text-center py-8 text-slate-500 dark:text-slate-400">
      <AlertCircle className="w-5 h-5 mx-auto mb-2 opacity-50" />
      <p className="text-sm">No hay registros con este código</p>
    </div>
  )}

  {/* Table */}
  {!loadingRecords && filteredRecords.length > 0 && (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700">
            <th className="text-left py-3 px-4 font-bold text-slate-700 dark:text-slate-300 uppercase tracking-widest">
              Estación
            </th>
            <th className="text-left py-3 px-4 font-bold text-slate-700 dark:text-slate-300 uppercase tracking-widest">
              Serial
            </th>
            <th className="text-left py-3 px-4 font-bold text-slate-700 dark:text-slate-300 uppercase tracking-widest">
              Código
            </th>
            <th className="text-left py-3 px-4 font-bold text-slate-700 dark:text-slate-300 uppercase tracking-widest">
              Mensaje
            </th>
          </tr>
        </thead>
        <tbody>
          {filteredRecords.map((record, idx) => (
            <tr
              key={record.id}
              className={`border-b border-slate-100 dark:border-slate-700 ${
                idx % 2 === 0 ? 'bg-slate-50 dark:bg-slate-800/30' : ''
              } hover:bg-blue-50 dark:hover:bg-slate-700/50 transition-colors`}
            >
              <td className="py-3 px-4 text-slate-900 dark:text-slate-100 font-mono">
                {record.StationID}
              </td>
              <td className="py-3 px-4 text-slate-900 dark:text-slate-100 font-mono">
                {record.Serial}
              </td>
              <td className="py-3 px-4">
                {record.Error_Code !== null ? (
                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300">
                    Error {record.Error_Code}
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">—</span>
                )}
              </td>
              <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-xs truncate">
                {record.Error_Message || '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}

  {/* No data loaded yet */}
  {!loadingRecords && bufferRecords.length === 0 && (
    <div className="text-center py-8 text-slate-500 dark:text-slate-400">
      <Database className="w-5 h-5 mx-auto mb-2 opacity-50" />
      <p className="text-sm">Carga los registros para ver el buffer</p>
    </div>
  )}
</div>
```

- [ ] **Step 4: Verify imports**

Make sure these icons are imported at the top of the file:
- `Database` ✓ (should already be there)
- `ChevronDown` ✓ (should already be there)
- `Loader2` ✓ (should already be there)
- `RefreshCw` ✓ (should already be there)
- `AlertCircle` ✓ (should already be there)

If any are missing, add them to the import statement at line 4-6.

- [ ] **Step 5: Commit**

```bash
cd frontend
git add src/presentation/views/TraceAuditView.tsx
git commit -m "feat: add Registros del Buffer table with error code filtering"
```

---

## Task 8: E2E Verification

**Files:**
- No new files
- Test: Manual browser test

**Interfaces:**
- Consumes: Everything from Tasks 1-7
- Produces: Visual verification that feature works

- [ ] **Step 1: Ensure dev server is running**

```bash
cd frontend
npm run dev
# Should say "Local: http://localhost:3000"
```

- [ ] **Step 2: Open browser and navigate to dashboard**

- Open `http://localhost:3000`
- If prompted for login, use test credentials
- Navigate to "Trace Audit" section
- Go to "Dashboard" tab

- [ ] **Step 3: Verify table loads automatically**

Expected: Table "Registros del Buffer" appears with data loading automatically
- Row count shows "Total: X / X registros"
- Table displays columns: Estación, Serial, Código, Mensaje
- Error codes show as rose badges with "Error N" text
- Records without errors show "—"

- [ ] **Step 4: Test dropdown filter**

- Click dropdown that says "Todos los códigos"
- Verify options appear: "Todos los códigos", "Sin error", "Error 12", "Error 60", etc.
- Select "Error 12"
- Verify table updates instantly (no reload)
- Verify only records with Error_Code = 12 show
- Verify row count updates: "Total: X / Y registros" (where X < Y)

- [ ] **Step 5: Test "Sin error" filter**

- Click dropdown
- Select "Sin error"
- Verify only records with Error_Code = null show
- Verify message shows "—" for all rows

- [ ] **Step 6: Test reload button**

- Click "Cargar" button
- Verify spinner appears with "Cargando registros..."
- Verify data reloads after request completes

- [ ] **Step 7: Test dark mode**

- Toggle dark mode (if available in app UI)
- Verify badges and text colors follow dark:* variants
- Verify background is dark-slate-900 and borders are dark-slate-700

- [ ] **Step 8: Test responsive (if time permits)**

- Resize browser to mobile (375px width)
- Verify table stacks or scrolls horizontally without breaking
- Verify dropdown still works

- [ ] **Step 9: Check browser console**

- Open dev tools (F12)
- Go to Console tab
- Verify NO errors appear
- Verify NO TypeScript warnings

- [ ] **Step 10: Run type check**

```bash
cd frontend
npx tsc --noEmit 2>&1 | grep -i "TraceAuditView\|buffer" || echo "✓ No errors"
```

Expected: No TypeScript errors related to TraceAuditView or buffer

- [ ] **Step 11: Mark complete**

If all steps pass, the feature is working. Move on to documentation.

---

## Checklist Summary

All tasks must be completed in order:

- [ ] Task 1: Backend Repository Method
- [ ] Task 2: Backend Pydantic Schema
- [ ] Task 3: Backend Endpoint
- [ ] Task 4: Frontend Entity Type
- [ ] Task 5: Frontend API Service Method
- [ ] Task 6: Frontend State and Logic
- [ ] Task 7: Frontend UI Component
- [ ] Task 8: E2E Verification

---

## Notes

- Each task ends with a commit. These are bite-sized so they're easy to review.
- Frontend filtering is client-side (no API calls on dropdown change) — performance is instant
- Loading state uses existing pattern (Loader2 spinner + text)
- Empty state message matches design system language ("Carga los registros...")
- Table uses striped rows (alt bg-slate-50) for readability
- Error badges use Rose color (#F87171) as per design system
- Dark mode handled with `dark:` prefix throughout

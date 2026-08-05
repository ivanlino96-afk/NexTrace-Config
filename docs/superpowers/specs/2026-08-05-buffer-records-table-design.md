# Buffer Records Table — Design Spec
**Date:** 2026-08-05  
**Component:** TraceAuditView Dashboard  
**Scope:** Add buffer records table with code filtering

---

## Overview
Add a new "Registros del Buffer" section to the TraceAuditView dashboard that displays all buffer records (~3,373) with StationID, Serial, Error Code, and Error Message. Include a dropdown filter to view records by error code.

---

## Architecture

### Backend: New Endpoint
**Route:** `GET /api/v1/trace-audit/buffer-records`

**Response Schema:**
```python
class TraceBufferRecord(BaseModel):
    id: int
    StationID: str          # e.g., "SD802524X01"
    StationOP: str          # e.g., "1435"
    Serial: str             # e.g., "99082210806861"
    Error_Code: int | None  # e.g., 12, 60, or None if no error
    Error_Message: str | None
    Timestamp: str          # ISO format datetime
```

**Implementation:**
- Query `TA_TRACE_BUFFER` with all columns
- Include `WITH (NOLOCK)` hint for read consistency
- Return all records (frontend filters client-side)
- Paginate if >5000 records (add limit/offset params)

---

### Frontend: New Interface & Hook

**Entity:** Add to `domain/entities/index.ts`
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

**API Call:** Add to `data/datasources/api.ts`
```typescript
static getTraceBufferRecords(): Promise<TraceBufferRecord[]> {
  return this.request<TraceBufferRecord[]>('/trace-audit/buffer-records');
}
```

---

## UI Component: "Registros del Buffer" Section

**Location:** TraceAuditView dashboard tab, above "Top Estaciones con Errores"

**Layout:**
```
┌─────────────────────────────────────────────────────┐
│ 📋 Registros del Buffer                             │
│ Total: 3,373 / 3,464 con error de mapeo            │
│                                                     │
│ [Todos los códigos ▼]  [Cargar 🔄]                │
│                                                     │
│ ┌──────────┬──────────┬────────┬──────────────┐   │
│ │ESTACIÓN  │SERIAL    │CÓDIGO  │MESSAGE       │   │
│ ├──────────┼──────────┼────────┼──────────────┤   │
│ │SD8031... │99082... │Error 12│Invalid value │   │
│ │SD8025... │65242... │Error 60│Format error  │   │
│ │SD8031... │99082... │  —     │  —           │   │
│ └──────────┴──────────┴────────┴──────────────┘   │
└─────────────────────────────────────────────────────┘
```

**Table Columns:**
1. **ESTACIÓN** (StationID) — Left-aligned, mono font, width 30%
2. **SERIAL** — Mono font, width 25%
3. **CÓDIGO** — Badge styled (Rose for error, Slate for None), width 15%
4. **MESSAGE** — Ellipsis if >50 chars, width 30%

**Dropdown Filter:**
- Label: "Todos los códigos" (when no filter) or "Error 12" (when filtered)
- Options: Auto-populate from unique `Error_Code` values in loaded data
- Special option: "Sin error" (for null Error_Code)
- Selection updates table in real-time client-side

**Loading State:**
- Spinner + "Cargando registros..." while fetching
- Same style as existing spinners (Loader2 from lucide)

**Empty State:**
- "No hay registros con este código" if filter returns zero rows

---

## Data Flow

```
Dashboard Tab Opens
  ↓
useEffect Hook (tab init)
  ↓
loadBufferRecords() async
  ↓
ApiService.getTraceBufferRecords()
  ↓
setBufferRecords(data)
  ↓
setFilteredRecords(data) [init with all]
  ↓
Render Table + Dropdown
  ↓
User selects code in dropdown
  ↓
handleFilterChange(code)
  ↓
setFilteredRecords(buffRecords.filter(r => r.Error_Code === code || (code === null && r.Error_Code === null)))
  ↓
Table re-renders with filtered data
```

---

## Implementation Details

### Frontend State (TraceAuditView)
```typescript
const [bufferRecords, setBufferRecords] = useState<TraceBufferRecord[]>([]);
const [loadingRecords, setLoadingRecords] = useState(false);
const [selectedErrorCode, setSelectedErrorCode] = useState<number | null | 'all'>('all');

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

### Unique Error Codes (for dropdown)
```typescript
const uniqueCodes = useMemo(() => {
  const codes = new Set(bufferRecords.map(r => r.Error_Code).filter(c => c !== null));
  return Array.from(codes).sort((a, b) => a! - b!);
}, [bufferRecords]);

const filteredRecords = useMemo(() => {
  if (selectedErrorCode === 'all') return bufferRecords;
  return bufferRecords.filter(r => r.Error_Code === selectedErrorCode);
}, [bufferRecords, selectedErrorCode]);
```

### Badge Styling
- Error Code badge: `Rose` (`#F87171`) for error, `Slate-400` for None
- Small rounded pill: `rounded-full px-2 py-0.5 text-[10px] font-bold`

---

## Success Criteria
- ✅ Table loads all buffer records on dashboard init
- ✅ Dropdown filters by error code client-side (no re-fetch)
- ✅ Visual matches "Registros del Buffer" in reference image
- ✅ "Sin error" option visible in dropdown
- ✅ Responsive: stacks on mobile if needed
- ✅ Loading and empty states handled
- ✅ No TypeScript errors

---

## Testing Strategy
- **Unit:** Mock ApiService, verify filter logic with `useMemo`
- **E2E:** Load dashboard, verify table renders, test dropdown filter, verify count updates
- **Visual:** Compare to reference image, check badge colors in light/dark mode

---

## File Changes Summary
| File | Change | Type |
|------|--------|------|
| `backend/app/presentation/api/v1/endpoints.py` | Add `/buffer-records` endpoint | New endpoint |
| `backend/app/domain/repositories/trace_repository.py` | Add `get_buffer_records()` method | New method |
| `frontend/src/domain/entities/index.ts` | Add `TraceBufferRecord` interface | New type |
| `frontend/src/data/datasources/api.ts` | Add `getTraceBufferRecords()` method | New API call |
| `frontend/src/presentation/views/TraceAuditView.tsx` | Add buffer table section + state + filter | Feature |

# Modal "View All" — Dashboard Station Table

**Date:** 2026-08-04
**Status:** Approved by user

---

## Goal

Wire the existing inert "View All" button on the DashboardView station table to open a full-screen modal that renders the same table with better visibility, plus a cell-filter dropdown and text search in the modal header.

---

## Scope

- `frontend/src/presentation/views/DashboardView.tsx` — only file modified
- No new files, no new dependencies, no backend changes

---

## Approach

Approach A: Modal with identical table structure, enlarged. Reuses existing filter state and filtered data — no new data logic.

---

## State Changes

One new boolean added to `DashboardView`:

```ts
const [isTableModalOpen, setIsTableModalOpen] = useState(false);
```

On modal **close**, reset `selectedCellFilter` to `'All'` and `searchTerm` to `''`. This ensures the dashboard filter returns to its default state.

---

## Refactor: Extract `StationsTable`

The table JSX (lines 395–563) is extracted into a local sub-component `StationsTable` defined at the bottom of the file. It receives props:

```ts
interface StationsTableProps {
  filteredOperations: CellGroup[];
  mappedGroupIds: Set<number>;
  onRunParse: (op: Operation) => void;
  onMapGroup: (op: Operation) => void;
  onEditMapping: (op: Operation) => void;
  compact?: boolean; // true = current dashboard size, false = modal size (larger text/padding)
}
```

Both the inline table and the modal render `<StationsTable />` — no duplication.

The hidden duplicate table at line 828 is deleted.

---

## Modal Structure

```
┌─ fixed inset-0 bg-black/60 backdrop-blur-sm z-50 ──────────────────────┐
│                                                                          │
│   ┌─ 95vw × 90vh, rounded-3xl, bg-white/dark:bg-neutral-900 ─────────┐ │
│   │ HEADER (sticky, no scroll)                                         │ │
│   │  [⚡ Structure Nodes]  [Dropdown: All Cells ▾] [🔍 Search]  [✕]  │ │
│   │  124 stations visible                                              │ │
│   ├────────────────────────────────────────────────────────────────────┤ │
│   │ TABLE BODY (overflow-y-auto, flex-1)                               │ │
│   │  sticky column headers                                             │ │
│   │  same cell-group collapsible rows + station rows                   │ │
│   │  same 3-dots actions per row                                       │ │
│   └────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

### Overlay

```tsx
<div
  className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
  onClick={() => closeModal()}
/>
```

Clicking the overlay closes the modal (same as ✕ button).

### Panel

```tsx
<motion.div
  initial={{ opacity: 0, scale: 0.96 }}
  animate={{ opacity: 1, scale: 1 }}
  exit={{ opacity: 0, scale: 0.96 }}
  transition={{ type: 'spring', stiffness: 400, damping: 28 }}
  className="relative w-[95vw] h-[90vh] bg-white dark:bg-neutral-900 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
  onClick={(e) => e.stopPropagation()}
/>
```

`stopPropagation` prevents overlay click from firing when clicking inside the panel.

### Header (sticky)

Left side: icon + title "Structure Nodes" + station count badge.

Center-right: 
- **Cell dropdown** — `<select>` or custom dropdown using existing `cells` array. Options: "All Cells" + one per cell (`cell.NAME`). Writes to `selectedCellFilter`.
- **Search input** — binds to `searchTerm`. Placeholder: "Search station, ID or OP...".

Far right: ✕ button (`X` lucide icon, `w-5 h-5`).

### Cell Dropdown Options

```tsx
<select value={selectedCellFilter} onChange={e => setSelectedCellFilter(e.target.value)}>
  <option value="All">All Cells</option>
  {cells.map(c => (
    <option key={c.ID} value={String(c.ID)}>{c.NAME}</option>
  ))}
</select>
```

Styled to match the design system: `rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold px-3 py-2`.

### Table Body

Renders `<StationsTable compact={false} ... />`. The `compact={false}` flag can apply slightly larger row padding (`py-3` vs `py-2`) for better readability in the modal. Column structure and data are identical to the inline table.

Column headers are `sticky top-0` within the scrollable body div.

---

## Close Behavior

```ts
const closeModal = () => {
  setIsTableModalOpen(false);
  setSelectedCellFilter('All');
  setSearchTerm('');
};
```

---

## Animation

Uses `AnimatePresence` wrapping the modal. Spring transition on scale + opacity. No layout shift on the background content.

---

## Deleted Code

- Hidden duplicate table (`<div className="... hidden">` at line 828–1038) is removed. It was unused.

---

## Out of Scope

- No pagination
- No column sorting
- No export/download
- No changes to the 3-dots action handlers — they work identically to the inline table

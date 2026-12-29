# 07 – Component Library Specification

Goal: a small, consistent set of reusable components so pages contain layout and wiring, not styling decisions. Location: primitives in `src/components/ui/` (shadcn style, as now), application components in `src/components/app/`. Each component: typed props, no data fetching (except where stated), one test file, ≤ 400 lines, accessible by default.

Legend: **Reuse** = exists, keep as is · **Restyle** = same API, new look · **Extend** = same API plus new optional props · **New** · **Retire**.

## 1. Primitives (`components/ui`)

| Component | Action | Notes |
|---|---|---|
| `button` | Restyle | New variants per doc 05; add `loading` prop (spinner, `aria-busy`, disabled) so pages stop hand-writing "Saving…". Existing `variant`/`size` names stay. |
| `badge` | Restyle | Keep for neutral counts. Status semantics move to `StatusChip`. |
| `card` | Restyle | Radius 12, shadow-xs; `CardHeader` simplified (title + `CardAction`). |
| `input`, `label`, `form`, `tabs`, `tooltip`, `dropdown-menu`, `dialog`, `sheet`, `sonner`, `skeleton` | Restyle | Token changes only. `tabs` gains a `count` slot on `TabsTrigger` via a small `TabBadge`. |
| `table` | Extend | Header styling, sticky header option, density context (`comfortable|compact`), truncate helper cell. No API break; `DataTable` composes it. |
| `native-select` | Keep for tests/forms where a native control is required (mobile pickers); not the default any more. |
| `select` (Radix) | Reuse (G6) | Becomes the default dropdown. Add `placeholder`, icon support, `aria-label` passthrough. |
| `checkbox`, `radio-group`? | New (`checkbox` only) | Radix checkbox; replaces raw `<input type=checkbox>` (invoice table, organisation form). |
| `avatar` | New | Initials, deterministic tint, sizes 24/32/40. |
| `progress` | New | Determinate bar (`value`, `max`, `tone`, label) – replaces `<progress>` and powers match/allocation bars. |
| `popover` | New | Radix; base for `Combobox`, date presets, filters. |
| `command-list` | New | Minimal list with roving focus used by the palette and the combobox (no `cmdk` dependency). |
| `breadcrumb` | New | `nav aria-label="Breadcrumb"`, `aria-current="page"`. |
| `segmented-control` | New | Radix `ToggleGroup`-based single choice (status tabs, queue switch, chart/table toggle, density). Replaces `Button aria-pressed` hacks. |
| `callout` | New | Inline message block with tone/icon/title/action (`role=status` or `alert`). |
| `textarea` | New | For reasons/notes with character counter. |

## 2. Application components (`components/app`)

### `StatusChip`
`<StatusChip kind="processing|review|approval|payment|validation|job|display|duplicate|provider|confidence" value="…" variant="chip|dot" />`
Single source of tone/icon/label (doc 05 §4). Unknown values render neutral with `enumLabel(value)` so a new enum never crashes. `StatusBadge` becomes a thin wrapper (`StatusBadge status` → inferred kind) so existing imports and tests keep working during migration, then is removed. Test: every value of every generated enum in `types/enums.ts` maps to a defined tone (catches new backend enums).

### `LifecycleStepper`
Props: `{ processing, review, approval, payment }`. Pure derivation → five steps with states `done|current|upcoming|blocked(rejected/failed)`. Horizontal ≥768 px, compact dots with labels in tooltip below. Test table for all enum combinations.

### `PageHeader` (v2)
`{ title, description?, breadcrumbs?, meta?, actions?, tabs? }` – same props as today plus optional slots; `title` remains the single `h1`. Detail headers use it so `h1` styles are uniform (C3).

### `StatCard`
`{ label, value: string | string[], caption?, icon, tone?, href?, loading? }`. `value` arrays render one line per currency (as `KpiCards` does). When `href` is set the whole card is one link (`aria-label` = "label: value"). Never shows a trend unless `trend` prop supplied from real data.

### `EmptyState`
`{ icon, title, description?, primaryAction?, secondaryAction?, compact? }`. Variants: *first-use* (large, CTA), *filtered* (compact, "Clear filters"), *all-clear* (success tick, no CTA). Replaces every muted-`<p>` empty message.

### `PageSkeleton`
Variants `table(rows)`, `cards(count)`, `detail`, `form(fields)`, `dashboard`. Matches final layout to avoid shift. `LoadingState` keeps its name and `role=status aria-label` contract (tests query it) and delegates to a variant.

### `ErrorState` (extend)
Props unchanged (`error`, `onRetry`); adds optional `title`, shows `ApiError.requestId` in a copyable "Details" disclosure, and tailors copy for `NETWORK_ERROR` (offline), 403, 5xx.

### `FilterBar`
Slots: `search`, `primary` (≤3 controls), `more` (collapsible), `chips`, `onClear`. Handles responsive collapse to a "Filters (n)" `Sheet` <768 px. Controlled by caller; works with `useUrlState`.

### `DataTable`
Thin typed wrapper over `ui/table`:
```ts
DataTable<Row>({ columns: Column<Row>[], rows, rowKey, density?, sort?, onSort?, selection?, onRowClick?, rowHref?, emptyState, loading?, caption })
Column = { id, header, cell(row), align?, sortKey?, width?, truncate?, hideBelow?: 'md'|'lg', sticky?: boolean }
```
Behaviour: header `aria-sort`, keyboard (rows with `rowHref` render a real anchor stretched over the row so Enter/Tab work and middle-click opens a tab), selection column uses `Checkbox`, mobile card mode via `renderCard`, loading = skeleton rows, `caption` for screen readers. Existing tables migrate one at a time; `InvoiceTable`'s `isRetryable` selection rule stays in the page.

### `Pagination` (extend)
Same props (`page, pageSize, total, onPage`) – compatibility required (used by 8 pages); adds range text ("21–40 of 312"), first/last, optional `onPageSize`. Still hidden when everything fits.

### `FileDropZone` (generalised `DropZone`)
`{ accept, maxBytes, maxFiles?, multiple, onFiles, hint, disabled }` – used by invoice upload and bank import. Keeps the label-wrapped hidden input (keyboard + screen reader), drag-over highlight, `value=''` reset. Validation messages stay in the feature (`file-checks.ts`).

### `UploadRow` / `UploadQueue`
Presentation of `UploadItem` states from `use-upload-queue` (waiting, uploading, invalid, error, done) using `Progress`, `StatusChip`. No change to the hook.

### `Money`
`<Money value="1234.50" currency="INR" locale emphasis? />` – renders `formatMoney`, `.num`, right-aligned in tables, "—" for null, plain number when currency missing (existing rule). It never parses to float.

### `KeyValueList`
`dl` grid for summary cards (invoice summary, payment details, vendor details) with label/value/optional copy button.

### `AttentionList`
Props: `items: { id, kind: 'field'|'rule'|'duplicate'|'missing', severity, text, onGo }[]`. Built by a pure selector from `Extraction`, validation `RuleResult[]` and duplicates – tested with fixtures. Renders next/prev controls and `aria-live` count.

### `Combobox`
Popover + `command-list` + async option loader (debounced). Used by `VendorPicker` (wraps existing `useVendors` suggest) and the invoice vendor filter. Keyboard: type to filter, ↑/↓, Enter, Esc; selected value shown as chip with clear. Replaces the dashboard/list vendor `<select>` that loads *all* vendors from `/dashboard/filters`.

### `CommandPalette`
Dialog + search input + `command-list`; sections *Go to / Actions / Invoices / Vendors*; async sections via `GET /invoices?q=` and `GET /vendors/suggest`, abortable; permission-filtered with `usePermission`. Opens on `Ctrl/⌘ K`, closes on selection, restores focus.

### `Sidebar`, `Topbar`, `Breadcrumbs`, `EnvironmentStrip` (layouts/)
`Sidebar` is data-driven from `nav-items.ts` (adds `group`); collapsed state in `localStorage`; each item `NavLink` with tooltip when collapsed. `Topbar` hosts search trigger, Upload button, `NotificationBell` (kept, restyled), `UserMenu` (avatar). `EnvironmentStrip` merges the demo-data note and `AiModeBanner` content.

### `ConfirmDialog` (extend)
Same props; adds `tone="destructive"`, `children` (e.g. impact summary list), multi-line reason `Textarea` with counter (max 500 as today), pending state on the confirm button via `Button loading`, Enter submits only when focus is not in the textarea.

### `ProgressBar` usage for matching
`MatchScore` = `Progress` with `score` (string from API) parsed for display only; label shows API `score` verbatim as a number, never recomputed.

### Existing feature components to **reuse as is** (restyle only)
`DocumentViewer`, `HighlightLayer`, `FieldRow`, `FieldEditor`, `LineItemsEditor`, `ConfidencePill` (→ `StatusChip kind=confidence`, same thresholds), `CorrectionHistory`, `AllocationEditor`, `MatchCard`, `ReasonList`, `MappingForm`, `VendorPicker` (internals change), `VendorLinkControl`, `AiModeBanner`, `DuplicateBadge` (→ chip), `ReportTable`.

### Retire
`StatusScreen` is replaced by an illustrated variant (same props). Raw checkbox inputs, `<progress>`, ad-hoc `rounded-lg border p-3` panels (→ `Callout`/`Card`).

## 3. Hooks
| Hook | Purpose |
|---|---|
| `useUrlState(schema)` | Typed read/write of search params with `replace` rules from `InvoiceListPage.change` (replace while typing, push on paging); used by dashboard, vendors, users |
| `useHotkeys(map)` | Global shortcuts, ignores editable targets, exposes the list to the palette |
| `useLocalStorage(key, default)` | Sidebar collapse, table density, visible columns |
| `useDateRangePresets()` | Maps presets to `{from,to}` ISO dates in the organisation locale/time zone |
| `useInvoicePolling(rows)` | Chooses a refetch interval from visible rows' `processingStatus` |

## 4. Quality rules
- Each component: story-equivalent test cases in its `*.test.tsx` (all states, keyboard, ARIA), axe-style assertions through Testing Library roles; no snapshot tests of styling.
- Props are typed with enums from `types/enums.ts`; unknown strings fall back safely.
- No component imports a feature module; features import components.
- Money, dates and enum labels only via `utils/format.ts` helpers.

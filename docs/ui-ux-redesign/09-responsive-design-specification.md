# 09 – Responsive Design Specification

Mobile-first Tailwind. Breakpoints use Tailwind 4 defaults so no config is needed.

| Name | Min width | Typical device | Layout intent |
|---|---|---|---|
| base | 0 | phones (360–430) | single column, drawer nav, card lists |
| `sm` | 640 | large phones / small tablets portrait | 2-column stat tiles, inline filters wrap |
| `md` | 768 | tablets portrait | tables return, filters inline, form 2-col |
| `lg` | 1024 | tablets landscape / small laptops | sidebar visible (rail by default 1024–1279), side-by-side panes only when room |
| `xl` | 1280 | laptops | full sidebar, split workspace, master-detail panes |
| `2xl` | 1536 | desktops | extra padding, max content width, 3-column chart grid optional |

Primary target is desktop/laptop use by accountants (1366×768 up); phone support is for **viewing, approving and uploading**, not for bank-statement mapping or dense reconciliation.

## 1. Shell

| Width | Sidebar | Top bar | Content padding |
|---|---|---|---|
| < 1024 | Hidden; opens as left `Sheet` (256 px) from the menu button; closes on navigation | Menu, breadcrumb (last crumb only, truncated), search icon, bell, avatar. Upload button becomes an icon (+) | 16 |
| 1024–1279 | Icon rail 72 px (labels in tooltips, expand toggle) | Full | 24 |
| ≥ 1280 | Expanded 256 px (user may collapse to rail; persisted) | Full | 24 (32 at 2xl) |

Environment strip wraps to two lines on phones. Skip link visible on focus at all sizes.

## 2. Page patterns

### Lists (Invoices, Payments, Vendors, Users, Queue, Statements)
- ≥ `md`: `DataTable`; columns carry `hideBelow` so the table degrades gracefully (Invoices: at `md` hide *Added* and *Payment*; at `lg` show all; Payments: hide *Method*, *Reference* below `lg`).
- < `md`: card list via `renderCard`: line 1 identifier + stage chip, line 2 vendor, line 3 amount (right) and date, optional warning chips; entire card is one link; selection checkboxes only on retryable failed invoices.
- Filters: search + one primary filter inline; everything else in a **Filters** sheet (bottom sheet on phones) with an "Apply" button and active count badge. URL state behaves identically.
- Pagination: Prev/Next + range text; page numbers only ≥ `md`.

### Dashboard
- Needs-action cards: 1 col (<640) → 2 (`sm`) → 3–5 (`lg+`, horizontal scroll never).
- Stat tiles: 1 → 2 (`sm`) → 4 (`lg`).
- Charts: 1 column to `lg`, 2 columns from `lg`. Chart height 220 px on phones, 260 px otherwise; Y-axis labels compact; horizontal bar charts truncate long vendor names with tooltip. Tooltip tap = persistent until tap elsewhere.
- Date presets become a select on phones.

### Invoice detail
| Width | Layout |
|---|---|
| ≥ 1280 | Header band sticky; left **document** sticky (50 %), right data column scrolls. Split can be resized to 40/60 or 60/40 (persisted) |
| 768–1279 | Segmented **Document \| Data**; data view default; a "View on document" action on a field jumps to the Document segment with the highlight; the header band remains sticky; stepper compresses to dots |
| < 768 | Same segmented switch; actions: primary button full-width pinned to the bottom (safe-area aware), secondary actions in ⋯; field rows stack label above value, edit opens a bottom sheet; the line-items table becomes per-line cards |

The `DocumentViewer` already sizes to its panel width (`panelWidth * zoom`); it must be given `min-h` and not rely on side-by-side width. Pinch zoom is native on the scrollable canvas; the button zoom steps remain.

### Review decisions (Approver, phone)
Summary card, document segment, and two full-width buttons Approve / Reject. The `ConfirmDialog` becomes a bottom sheet <640 px.

### Forms (Payment, Organization, Profile, Vendor)
Single column <768; two columns ≥ 768 with the summary card moving below the form on <1024 (sticky bar with primary action pinned to the bottom edge instead). Inputs 40 px high on touch.

### Reconciliation
- ≥ `xl`: master-detail panes (table 60 % / panel 40 %).
- `md`–`xl`: table full width, panel in a right `Sheet` (480 px, 100 % <640).
- < `md`: supported for **review of suggestions** (cards with Confirm/Reject); the import wizard shows a notice "Importing statements works best on a larger screen" but is not blocked.

### Reports
Report cards 1/2/3 columns; preview table scrolls horizontally inside its container with a sticky first column; totals strip wraps.

### Auth
< 1024: logo header + form card full-bleed with 24 px padding; brand panel hidden. Form inputs 44 px on phones.

## 3. Touch and input
- Interactive targets ≥ 44×44 px on `<md` (via `min-h-11` on buttons/menu items in touch layouts); ≥ 32 px on pointer devices.
- No hover-only disclosure: row actions are always visible on touch (`@media (hover:none)`).
- Date and select fields keep the native pickers on phones (`Select` renders native on `<md` via `NativeSelect`) – this is why `NativeSelect` is kept.
- Virtual keyboard: inputs `inputMode` set (decimal for money); sticky bottom bars respect `env(safe-area-inset-bottom)`.

## 4. Typography and density
Body stays 14 px on all sizes (form inputs 16 px on phones to prevent iOS zoom). Page title 20 px on phones, 24 px from `md`. Table density defaults to *comfortable* on touch, *compact* available on `lg+`.

## 5. Content rules
- Long text (vendor names, file names, references): truncate with `title`; wrap in cards.
- Currency/number widths: use `.num` and `min-w` on money columns so values do not jump.
- Images/document: PDF pages rendered to canvas at container width; never fixed pixel widths.

## 6. Verification matrix
Playwright viewport matrix (doc 11): 390×844, 768×1024, 1024×768, 1366×768, 1920×1080. For each: shell, dashboard, invoice list, invoice detail, review queue, statement review – no horizontal page scroll (tables may scroll inside their container), primary action reachable without scrolling in the detail header/bottom bar, no overlapping fixed elements.

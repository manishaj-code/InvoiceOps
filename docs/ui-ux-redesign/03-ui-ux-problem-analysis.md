# 03 – UI/UX Problem Analysis

Severity: **H** blocks efficient work or looks unfinished · **M** causes friction or inconsistency · **L** polish. "Evidence" cites the file that shows it (doc 01). Each problem maps to a fix in docs 04–10 (column *Fix*).

## 1. Visual identity and polish

| ID | Sev | Problem | Evidence | Fix |
|---|---|---|---|---|
| V1 | H | The product has no distinctive look: white sidebar, thin borders, grey text, one blue. It reads as a default shadcn template, not a commercial finance product. | `AppLayout.tsx`, `index.css` | Doc 05 (navy sidebar, soft semantic surfaces, elevation scale) |
| V2 | H | Declared font Inter is never loaded; typography falls back to the OS font so the intended hierarchy and tabular numerals differ per machine. | G1 | Doc 05 §Typography, UI-0 |
| V3 | M | KPI cards are text-only: label, big number, grey caption. No icon, no tone, no trend, no link. | `KpiCards.tsx` | Doc 07 `StatCard`, UI-3 |
| V4 | M | All six charts use the same single hue and the same bar chart type; "Invoice status" and "Paid/Unpaid" lose meaning without status colours. | `ChartCard.tsx` (`FILL = var(--chart-1)`) | Doc 05 §Data-viz (semantic series colours, donut for composition), UI-3 |
| V5 | M | Status colours are hard-coded Tailwind palette strings (emerald-600…) on outline pills; the declared `--success/--warning` tokens are unused, so tone cannot be changed centrally. Only 4 tones; `OVERPAID`, `VOID`, `DEAD`, `WAITING`, `NOT_REVIEWED` fall back to plain grey. | `StatusBadge.tsx` | Doc 07 `StatusChip` with a single status→tone map |
| V6 | L | Auth screens are a narrow card on white; no brand presence. | `AuthShell.tsx` | UI-2 split layout |
| V7 | L | `--chart-2` navy and `--chart-5` red etc. defined but chart code ignores them. | `chart-data.ts` | Doc 05 |

## 2. Information architecture and navigation

| ID | Sev | Problem | Evidence | Fix |
|---|---|---|---|---|
| N1 | M | Flat sidebar mixes daily work (Invoices, Reviews), money (Payments, Reconciliation) and admin (Settings) with no grouping. | `nav-items.ts` | Doc 04 §Navigation groups |
| N2 | M | No global search, no quick "Upload". Finding an invoice or vendor requires going to its list first. | `AppLayout.tsx` | Doc 04 command palette, UI-1 |
| N3 | M | No breadcrumbs; detail pages rely on a text "Back to …" link. Context (which list/filter the user came from) is lost. | `DetailHeader.tsx`, `StatementPage.tsx` | Doc 07 `Breadcrumbs`; preserve list query string on back |
| N4 | M | Promised icon-rail sidebar missing; small laptops lose 240 px permanently. | G2 | UI-1 collapsible sidebar |
| N5 | M | Dashboard KPIs, charts and counts are dead ends; nothing links to the list they summarise. | `KpiCards.tsx` | Doc 06 Dashboard deep links (existing URL filters) |
| N6 | L | The "Settings" group header is a non-link label; the first child is the default. | `SidebarNav.tsx` | UI-1 |
| N7 | M | The user menu shows "Name (Role)" as text; no avatar, no org switcher need, org name sits as plain text in the header. | `UserMenu.tsx`, `AppLayout.tsx` | UI-1 |

## 3. Workflow and task efficiency

| ID | Sev | Problem | Evidence | Fix |
|---|---|---|---|---|
| W1 | H | **Invoice detail buries the work.** Processing card + summary sentence + 7 tabs; fields needing attention are not surfaced as a list; the viewer scrolls away. | `ExtractionWorkspace.tsx`, G8 | UI-5 attention list, sticky viewer, collapsing status bar |
| W2 | H | **Five status badges per list row** (Status, Processing, Review, Approval, Payment) – visual noise; the user must decode a matrix to learn "what do I do next?". | `InvoiceTable.tsx` | Doc 06: one *stage* chip + one *payment* chip; others in tooltip/detail |
| W3 | H | **Reconciliation row review is off-screen.** The transaction panel is rendered after the pagination control. Triage requires scroll-click-scroll. | G10 | UI-8 master-detail |
| W4 | M | Action buttons on invoice detail: up to Submit, Approve, Reject, Reopen, Record payment, Retry/Process in a wrapping row; reasons for disabled buttons appear as small text beneath. | `DetailHeader.tsx`, `DecisionActions.tsx` | UI-5: one primary CTA + overflow menu; disabled reason in tooltip *and* inline banner |
| W5 | M | Approver cannot decide from the queue; every decision costs a full page of detail. | `QueueTable.tsx` | UI-6 quick actions |
| W6 | M | Upload completes silently into a list of per-file lines; no batch summary, no live processing, no next step. | `UploadList.tsx`, G7 | UI-4 |
| W7 | M | Invoice list does not refresh while jobs run. | G7 | UI-4 conditional polling |
| W8 | M | Bank import is a bare file input; the 4-step process (upload, map, check, import) is a long single page with no progress indicator. | `ImportPage.tsx` | UI-8 stepper |
| W9 | M | Payment form: allocation maths exist but the user sees no persistent "allocated / remaining" figure near Submit. | `PaymentForm.tsx` | UI-7 sticky summary |
| W10 | L | Filters in different places behave differently: URL-backed (invoices, payments, reports, queue, statement) vs component state (dashboard, vendors, users). Reload loses the latter. | G9 | UI-0 `useUrlState` hook; apply during each page's phase |
| W11 | M | No org-level activity history. | G3 | Doc 10 backend dependency B1 (optional) |
| W12 | M | Reports hidden in a dropdown; nothing tells the user what reports exist. | `ReportsPage.tsx` | UI-9 report cards |

## 4. Feedback, states and validation

| ID | Sev | Problem | Evidence | Fix |
|---|---|---|---|---|
| S1 | M | Every page loads with the same two grey rectangles; layout shifts when real content arrives. | `QueryState.tsx` | Doc 07 `PageSkeleton` variants (table, cards, detail) |
| S2 | M | Empty states are one muted sentence on nearly every list page ("No invoices yet.", "No payments yet.", "No bank statements yet.", "Nothing is waiting in this queue."), with no icon, explanation or call to action. | list pages | Doc 07 `EmptyState` |
| S3 | M | Error state shows only `error.message` + "Try again"; no request id (the API returns `requestId`) and no distinction between offline, forbidden and server errors. | `ErrorState` | Doc 08 error taxonomy; show request id in a collapsible "Details" |
| S4 | L | `Pagination` has only Previous/Next; no page size, no "showing 21–40 of 312". | `Pagination.tsx` | Doc 07 `Pagination` v2 (same API contract) |
| S5 | M | Success feedback is inconsistent: toasts on some mutations (approve, settings, payment), inline `role=status` text on others (retry result, import result). | various | Doc 08 feedback matrix |
| S6 | L | Upload progress is the browser's native `<progress>` (renders differently per OS). | `UploadList.tsx` | Doc 07 `ProgressBar` |
| S7 | M | Login/sign-up show server errors as a single red line; no password reveal; password rules only in a description line. | `LoginPage.tsx`, `SignupPage.tsx` | UI-2 |
| S8 | L | The reason field in `ConfirmDialog` is a single-line input (max 500) even for rejections where a sentence or two is expected. | `ConfirmDialog.tsx` | Doc 07: textarea with counter, keep API identical |

## 5. Consistency and component quality

| ID | Sev | Problem | Evidence | Fix |
|---|---|---|---|---|
| C1 | M | Native `<select>` is used for every dropdown (invoice status, vendor, report type…), which cannot show icons, counts or search and looks different per OS. A Radix `Select` already exists but is unused (G6). | `NativeSelect`, `ui/select.tsx` | Doc 07 `Select` (Radix) for short lists, `Combobox` for vendors |
| C2 | M | Raw `<input type="checkbox">` with ad-hoc classes in the invoice table and organisation form. | grep | Doc 07 `Checkbox` |
| C3 | L | Page headers: some pages put the title in `PageHeader`, detail pages use their own `h1` classes (`text-2xl` vs `text-xl`). | `DetailHeader.tsx` vs `PageHeader.tsx` | Doc 07 `PageHeader` v2 with breadcrumbs slot |
| C4 | L | Table cells are `whitespace-nowrap` so long vendor names or file names force horizontal scroll; no truncation/tooltip. | `table.tsx` | Doc 07 `DataTable` rules (truncate + title, sticky first col) |
| C5 | L | Buttons with icons use `size-4` implicitly; icon-only buttons rely on `aria-label` but have no tooltip (viewer buttons use `title`). | `DocumentViewer.tsx` | Doc 07 `IconButton` with Tooltip |
| C6 | L | Dead styling: `dark:` classes without tokens (G11). | `ui/*.tsx` | Doc 05: either supply tokens later or leave; no work in this programme |

## 6. Responsiveness and accessibility (code-level findings)

| ID | Sev | Problem | Fix |
|---|---|---|---|
| R1 | M | 11-column invoice table and 8-column statement table rely on horizontal scroll only; no card/stack layout on phones. | Doc 09 responsive table patterns |
| R2 | M | Invoice detail uses `lg:grid-cols-2`; between 1024–1280 px the two halves are ≈ 480 px each, too narrow for the viewer *and* the field table. | Doc 09: split only ≥1280, tabbed Document/Data below |
| R3 | L | Filter bars wrap into 3–4 uneven rows on tablets. | Doc 07 `FilterBar` with a "Filters" sheet <768 px |
| A1 | M | Focus styling is the shadcn ring; keyboard shortcuts nonexistent; dialogs are correct but table rows made clickable via `onClick` on `<tr>` are not keyboard-activatable (the link inside is). | Doc 08, doc 11 |
| A2 | L | Colour-only distinctions exist in chart bars; the data table toggle mitigates this. Keep it. | Doc 05 |

## 7. Counts

Problems: 7 visual, 7 navigation, 12 workflow, 8 feedback/state, 6 consistency, 5 responsive/accessibility = **45**. High severity: V1, V2, W1, W2, W3 (5). The redesign programme addresses all 45 except C6 and W11 (W11 depends on a new endpoint and is optional, C6 intentionally left).

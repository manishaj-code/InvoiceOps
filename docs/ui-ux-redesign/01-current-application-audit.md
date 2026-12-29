# 01 – Current Application Audit

Status: analysis only. No UI code was changed. Every statement below was read from the repository (source, `docs/`, `docs/plan/`). Where something is inferred and not verified it says so.

**Method and limits.** Static audit of `apps/frontend/src` (≈190 files), the NestJS controllers (`apps/backend/src/**/*.controller.ts`), the Prisma schema path (`database/prisma/schema.prisma`) and the Python service layout. The app was **not running** during the audit (ports 5173/3000/8000 were closed and starting it needs live `.env` credentials), so there are no live screenshots. Visual observations are derived from the Tailwind classes and component structure. Phase UI-0 therefore starts with a Playwright screenshot baseline (doc 10).

---

## 1. Architecture and stack (verified)

| Layer | Implementation |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite 8, Tailwind CSS 4 (`@tailwindcss/vite`, tokens in `src/index.css`), shadcn/ui on `radix-ui`, `lucide-react` icons, `sonner` toasts, `recharts` 3 charts, `pdfjs-dist` viewer, TanStack Query 5, React Router 7 (`createBrowserRouter`, lazy route chunks), React Hook Form + Zod 4, Vitest + Testing Library (128 frontend tests per the tracker). |
| Backend | NestJS (`apps/backend/src/<domain>`), Prisma, ~85 routes under `/api`, envelope `{data, meta?}` / `{error:{code,message,details,requestId}}`. |
| AI service | FastAPI (`services/ai-document-service`): Textract extractor, Bedrock normaliser, demo adapter, field-grounding validators. The browser never calls it; NestJS does. |
| Data | Supabase PostgreSQL (Prisma), Supabase Storage for documents. |
| E2E | `e2e/demo-script.e2e.ts` (Playwright, 25-step demo script). |

Single HTTP entry point: `src/services/api.ts` (token header, envelope unwrap, `ApiError`, XHR upload with progress, `getFile`/`getBlob`, `Idempotency-Key` header). Auth token in `services/token.ts`; `AuthProvider` exposes `useAuth/useProfile/usePermission` with 22 capabilities (`types/auth.ts`).

Folder structure is feature-based and already clean:

```
src/
  components/ (ui/ = shadcn primitives, document-viewer/, ConfirmDialog, PageHeader, Pagination, QueryState, TextField, Logo, StatusScreen)
  features/ auth · dashboard · invoices(+detail,+upload) · extraction · review · approvals · vendors · payments · reconciliation · reports · settings
  layouts/  AppLayout · SidebarNav · NotificationBell · UserMenu · nav-items
  hooks/ services/ types/ utils/ routes/ pages/
```

## 2. Routes and screens (verified in `routes/routes.tsx`)

| Path | Screen | Capability | Source |
|---|---|---|---|
| `/login`, `/signup` | Sign in, create organisation + admin | public | `features/auth` |
| `/` | Dashboard | `dashboard.view` | `features/dashboard` |
| `/invoices` | Invoice list | `invoice.view` | `features/invoices/InvoiceListPage` |
| `/invoices/upload` | Upload | `invoice.upload` | `features/invoices/upload` |
| `/invoices/:invoiceId` | Invoice detail workspace | `invoice.view` | `features/invoices/detail` |
| `/reviews` | Review queue (approver / accountant queues) | `invoice.view` | `features/approvals` |
| `/vendors`, `/vendors/:vendorId` | Vendor list / detail | `vendor.view` | `features/vendors` |
| `/payments`, `/payments/new`, `/payments/:paymentId` | Payments | `payment.view` / `payment.write` | `features/payments` |
| `/reconciliation` | Statement list | `recon.manage` | `features/reconciliation` |
| `/reconciliation/import` | CSV import with mapping | `bank.import` | `ImportPage` |
| `/reconciliation/:statementId` | Statement transactions + matching | `recon.manage` | `StatementPage` |
| `/reports` | Reports catalogue, preview, CSV/XLSX | `report.view` | `features/reports` |
| `/settings/users`, `/settings/organization`, `/settings/profile` | Admin and profile | `user.manage` / `org.manage` / any | `features/settings` |
| `*`, 403, route error | `NotFoundPage`, `ForbiddenPage`, `RouteErrorPage` | – | `pages/` |

19 route paths in total. There is **no** org-wide activity/audit screen (the capability `audit.view` exists but only per-invoice activity is exposed, `GET /invoices/:id/activity`).

## 3. Shell and navigation (verified)

- `AppLayout`: fixed 15 rem white sidebar (`lg+`), mobile `Sheet` drawer, one thin top bar containing org name, `NotificationBell`, `UserMenu`. Two stacked banners above it: demo-data note and `AiModeBanner`.
- `nav-items.ts`: flat list of 7 items + a non-clickable "Settings" group with 3 children. Items filtered by capability. Only badge: review count on "Reviews".
- `NotificationBell`: dropdown of two counts (approver / accountant queue) from `GET /approvals/count` (polled). No feed, no read state.
- `UserMenu`: text button "Name (Role)", Profile, Sign out.
- Not present: breadcrumbs, global search, quick "Upload" action in the shell, collapsible sidebar (docs/19 promises an icon rail below 1024 px; code only has the drawer), user avatar.

## 4. Component inventory

**Primitives (`components/ui`)**: badge, button (8 sizes), card, dialog, dropdown-menu, form, input, label, native-select, select (Radix; **not used anywhere outside `ui/`**), sheet, skeleton, sonner, table, tabs, tooltip.

**Shared composites**: `ConfirmDialog` (optional/required reason), `PageHeader`, `Pagination` (Previous/Next + "Page x of y"), `QueryState` (`LoadingState` = two generic skeleton blocks, `ErrorState`), `StatusScreen`, `TextField` (RHF), `Logo`.

**Feature composites worth reusing**: `StatusBadge`, `DuplicateBadge`, `ConfidencePill`, `DocumentViewer` (+ `HighlightLayer`, bbox maths, pdf.js hook, zoom 50–300 %, page nav), `FieldRow`/`FieldEditor`/`LineItemsEditor`, `AllocationEditor`, `MatchCard`/`ReasonList`, `VendorPicker`, `ReportTable`, `DropZone`, `use-upload-queue`.

**Dominant patterns**
- Dropdowns are the browser `<select>` (`NativeSelect`) everywhere.
- Filters are bare label+control rows (`flex flex-wrap gap-3`).
- Status is an outline `Badge` with a hand-picked Tailwind colour map in `StatusBadge.tsx` (emerald/amber/blue/red) – the `--success/--warning` tokens in `index.css` are not used by it.
- Empty states are a single muted `<p>`; loading is the same two skeleton rectangles on every page.
- Tables: shadcn `Table` with `whitespace-nowrap` cells, `overflow-x-auto` wrapper, no sticky header, no density control, no column visibility.

## 5. Design tokens (verified, `src/index.css`)

Light theme only. `--primary #1d4ed8`, `--navy #0b1f44`, `--border #e2e8f0`, `--radius 0.5rem`, base font 14 px, five chart tokens (the dashboard only ever uses `--chart-1`). No spacing/elevation/semantic-soft tokens (e.g. success-soft). shadcn `dark:` utility classes are present inside `ui/*` but there are no dark token values, so they are dead.

**Font defect:** `--font-sans` names `'Inter'` but nothing loads it (no `@font-face`, no `<link>`, no font package; `index.html` has none). Users see the system font (Segoe UI on Windows). The documented "Inter" identity does not exist at runtime.

## 6. Screen-by-screen current behaviour

**Login / Signup.** `AuthShell`: one `max-w-sm` card centred on white, logo above. Zod validation, inline error `role=alert`, "Signing in…" label. No password reveal, no "forgot password" (no backend endpoint exists), no product context.

**Dashboard.** Header "Dashboard"; a five-control filter row (date from, to, vendor, approval, payment); up to 8 KPI cards (total invoices, total amount per currency, pending review, approved, paid, unpaid, duplicates, reconciliation exceptions – the last three conditional on capability); a currency selector shown only when >1 currency; up to 6 single-colour bar charts (monthly volume, monthly amount, paid vs unpaid, status distribution, amount by vendor, reconciliation) each with a "Table" toggle. KPI cards are plain text (no icon, delta, link). Filters are `useState`, not in the URL.

**Invoice list.** Debounced search, status/vendor selects, "More filters" panel (4 more selects, 2 dates, 2 amounts), removable filter chips, URL-backed state. 11-column table (Invoice, Vendor, Invoice date, Due date, Total, **Status, Processing, Review, Approval, Payment**, Added) – five status badges per row. Sortable headers, checkbox column only for retryable failed rows, "Retry N failed" bulk action, result panel. No polling while invoices process; no status tabs or counts.

**Upload.** `DropZone` (drag/drop + label-wrapped input) with PDF/JPG/PNG/size/count limits from `GET /invoices/upload-limits`; queue with native `<progress>` per file, "Saving…" at 100 %, per-file result (Uploaded → View invoice, duplicate warning with link, rejected, error + Try again). Page is `max-w-3xl`; no link to processing status after upload except "View invoice".

**Invoice detail.** Back link; filename `h1`; action cluster (Submit for approval, Approve/Reject/Reopen with reasons text, Record payment, Retry/Process); chips row ("Processing [badge] Review [badge] Validation [badge] Approval [badge] Payment [badge]" + duplicate + provider mode); vendor link control. Body is a 2-column grid (`lg:grid-cols-2`): left `DocumentViewer` (**not sticky**, no `sticky` class exists in the codebase); right a `ProcessingPanel` card (stage timeline, attempts, error), `ExtractionSummary`, then 7 tabs (Extracted fields, Line items, Validation, Duplicates, Payments, Activity, Confidence). Field rows have confidence pill, source pin, validation marks, inline edit with reason and correction history; clicking a viewer highlight switches tab and scrolls to the row (bidirectional linking). Polling (`pollInterval`) exists for invoice, job and extraction queries while processing.

**Review queue.** Queue switch buttons (Waiting for approval / Needs review with counts), search, plain table (Invoice link, Vendor, Date, Total, Checks badges, Submitted by/at), pagination. Each decision requires opening the invoice.

**Vendors.** List with search + Active/Inactive/All select (`useState`, not URL), table; detail page with edit dialog, history, merge dialog; picker components for payments and invoice linking.

**Payments.** List with 7 filter controls in a grid, sort select, table; create page = single form with vendor picker, header fields and an allocation editor (idempotency key, cents-exact maths in `allocation-math.ts`); detail page (246 lines) with allocations, reverse, void, activity; adjustment dialog on invoices.

**Reconciliation.** Statement list table (8 numeric columns); import page = plain `<input type=file>`, optional account label, sample table, column-mapping form, "Check rows" then "Import", result → "Find matches"; statement page = counts strip, two selects, transaction table with a "Review" button per row. **The selected transaction's `TransactionPanel` renders after the pagination control, i.e. below the table**, so choosing a row on a long page requires scrolling away from it. `MatchCard` shows score, reasons list (✓/– signals), amount-to-match input, Confirm/Reject/Reverse via `ConfirmDialog`. "Confirm all exact (N)" with confirm dialog.

**Reports.** Dropdown of report types from `GET /reports`, per-report filters, totals strip, table, CSV/Excel download (audited server-side). URL-backed.

**Settings.** Users table + create/edit dialogs; Organization: one card, 10 fields in a 2-column grid (currency, locale, scale, rounding tolerance, confidence thresholds, date tolerance, tax regime, 2 checkboxes), Save disabled until dirty; Profile: name + change-password forms.

## 7. Frontend ↔ backend communication (verified)

All calls go through `api.*`. Per feature `api.ts` defines TanStack Query hooks and key factories (`invoiceKeys`, etc.). Mutations that touch money or approvals send `Idempotency-Key` (`hooks/use-idempotency-key.ts`); invoice mutations send the invoice `version` for optimistic concurrency (`useDecision(invoice.id, invoice.version)`). Money arrives as decimal strings and is only formatted (`utils/format.ts`, `utils/money.ts` cents-exact BigInt), never computed with floats. The backend–Python call is server-side only; the browser sees AI results via `GET /invoices/:id/extraction`, `/job`, `/validation`, and provider mode via `GET /extraction/provider` (`AiModeBanner`).

Backend route families consumed: auth (4), dashboard (3), invoices (10 incl. upload, job, activity, document, process, retry, PATCH corrections), extraction (2), validation (2), duplicates (2), approvals (4 + submit/approve/reject/reopen), vendors (9 + invoice-vendor link), payments (6 + invoice payments/adjustments), reconciliation (10), reports (2), users (4), organization (2), health.

## 8. What is already strong (keep)

- Real, tested workflows end to end; every button maps to an endpoint (docs/19 rule).
- Bidirectional field ↔ document highlighting; honest "Not available" confidence; AI-mode labelling; correction history.
- Accessible foundations: labelled controls, `role=status/alert`, `aria-sort`, `aria-live` upload list, table views for charts, keyboard-reachable dialogs.
- URL-backed filters on invoices, payments, reports, review queue, statements.
- Chunked routes, query caching with `keepPreviousData`, idempotent money mutations.

## 9. Incomplete or missing (verified gaps)

| # | Gap | Evidence |
|---|---|---|
| G1 | Inter font never loaded | no font asset/`<link>`/package |
| G2 | Sidebar icon-rail promised in docs/19, not built | `AppLayout.tsx` has drawer only |
| G3 | No organisation-wide activity/audit screen | no list endpoint; `audit.view` unused in UI |
| G4 | No forgot/reset-password flow | no endpoint in `auth.controller.ts` |
| G5 | No notification feed (only two counts) | `NotificationBell.tsx`, `GET /approvals/count` |
| G6 | `components/ui/select.tsx` unused | grep: no importer outside `ui/` |
| G7 | Invoice list does not refresh while jobs run | `refetchInterval` only on detail/job/extraction/count queries |
| G8 | Document viewer not sticky while editing long field lists | no `sticky` in `src/` |
| G9 | Filter state inconsistent (URL vs `useState`) | dashboard, vendors, users use `useState` |
| G10 | Reconciliation detail panel rendered below the table | `StatementPage.tsx` order: table → Pagination → `TransactionPanel` |
| G11 | Dark tokens absent although `dark:` classes ship | `index.css` |
| G12 | Bank import uses a bare file input, not the invoice `DropZone` | `ImportPage.tsx` |

# 04 – Proposed Application Structure

Principle: **re-skin and re-arrange, do not re-route.** All 19 existing URLs, route guards and capabilities stay. New screens are additive and optional.

## 1. Shell layout

```
┌───────────────┬──────────────────────────────────────────────────────────┐
│ Sidebar (navy)│ Top bar:  ☰  Breadcrumbs ········ [Search ⌘K] [Upload] 🔔 (AV)│
│  logo         ├──────────────────────────────────────────────────────────┤
│  WORKSPACE    │ Environment strip (only if demo data / demo AI)           │
│   Dashboard   ├──────────────────────────────────────────────────────────┤
│   Invoices    │ Page header: title · description · primary/secondary acts │
│   Review queue│ ──────────────────────────────────────────────────────── │
│  MONEY        │ Page content (max-w per page type, see doc 09)            │
│   Vendors     │                                                           │
│   Payments    │                                                           │
│   Reconcile   │                                                           │
│  INSIGHTS     │                                                           │
│   Reports     │                                                           │
│  ADMIN        │                                                           │
│   Users       │                                                           │
│   Organization│                                                           │
│  ─────────    │                                                           │
│  Org · plan   │                                                           │
└───────────────┴──────────────────────────────────────────────────────────┘
```

| Part | Spec |
|---|---|
| Sidebar | 256 px expanded, 72 px icon rail (collapse toggle at the bottom, preference in `localStorage`), drawer below 1024 px. Dark navy surface (`--sidebar`), white text, active item = soft blue pill with a 3 px left accent. Group labels in 11 px uppercase. Review queue shows the waiting count badge (same `useReviewCounts`). Bottom block: organisation name + base currency. |
| Top bar | 56 px, white, bottom border. Left: menu button (<1024) and **breadcrumbs**. Right: search trigger (shows `Ctrl K`), primary **Upload invoices** button (only with `invoice.upload`), notification bell, avatar menu. |
| Environment strip | Replaces the two stacked banners with one slim, dismissible-per-session strip combining *Demo data* and the `AiModeBanner` message. It must remain visible while any demo or demo-AI state is true (docs/19 requirement; not dismissible across sessions). |
| Content | Page header component + content area; background `--surface` (very light slate) with white cards, so cards separate from the canvas. |

### Navigation groups and capabilities

| Group | Item | Route | Capability | Notes |
|---|---|---|---|---|
| Workspace | Dashboard | `/` | `dashboard.view` | |
| | Invoices | `/invoices` | `invoice.view` | Upload lives on the page and in the top bar |
| | Review queue | `/reviews` | `invoice.view` | label renamed from "Reviews"; count badge |
| Money | Vendors | `/vendors` | `vendor.view` | |
| | Payments | `/payments` | `payment.view` | |
| | Reconciliation | `/reconciliation` | `recon.manage` | |
| Insights | Reports | `/reports` | `report.view` | |
| Admin | Users | `/settings/users` | `user.manage` | |
| | Organization | `/settings/organization` | `org.manage` | |
| Account (avatar menu) | Profile | `/settings/profile` | – | with Sign out |
| Optional | Activity | `/activity` | `audit.view` | **Blocked on backend B1; not rendered until the endpoint exists** |

A group with no permitted item is hidden entirely (e.g. Approver sees Workspace, Vendors, Reports; Money shows Vendors only).

Route-label renames are cosmetic only; `NavLink` targets do not change, so deep links and tests that navigate by path are unaffected (tests that find links by accessible name need updating, listed in doc 12).

## 2. Global capabilities

1. **Command palette** (`Ctrl/⌘ K`, also the search box in the top bar). Sections: *Go to* (nav items the user may open), *Actions* (Upload invoices, Record payment, Import bank statement – permission-filtered), *Invoices* and *Vendors* results. Results come from existing endpoints only: `GET /invoices?q=` and `GET /vendors/suggest` (debounced 250 ms, min 2 chars, abortable via the query `signal`). No new backend.
2. **Breadcrumbs.** Derived from the route; detail pages show entity names (invoice number/file name, vendor name, payment number, statement file name). "Back" returns to the list **with its query string** (the list is URL-backed, so `navigate(-1)` or a stored `from` location in router state).
3. **Notifications.** Keep the two actionable counts, add icons and direct links; no fabricated feed. A true feed requires backend B2 (below) and is out of scope for the first release.
4. **Toasts** for completed mutations (sonner, bottom-right); inline banners for blocking states (doc 08).
5. **Keyboard shortcuts** (documented in the palette): `g d` dashboard, `g i` invoices, `g r` review queue, `u` upload (when permitted), `?` shortcut list. Disabled while typing in inputs.

## 3. Page templates

| Template | Used by | Structure |
|---|---|---|
| **List** | Invoices, Vendors, Payments, Users, Review queue, Statements, Reports | Header (title, count, actions) → `FilterBar` (search + 2–3 primary filters + "More filters" + chips) → optional status tabs → `DataTable` → `Pagination` |
| **Dashboard** | Dashboard | Header with date-range control → "Needs your action" row → KPI grid → chart grid → footnotes |
| **Workspace (split)** | Invoice detail, Statement review | Sticky left column (document / table), right column data; at <1280 px becomes a Document/Data segmented switch |
| **Form** | Payment create, Organization, Profile, Vendor dialog | Sectioned cards, sticky action bar, right-hand summary where maths is shown |
| **Wizard** | Bank import | Stepper (Upload → Map → Check → Import) + result |
| **Auth** | Login, Signup | Split brand panel + form |
| **Status** | 403, 404, route error | Illustrated `StatusScreen` with primary action |

## 4. Module structure (frontend)

Keep the feature folders. Add only:

```
src/
  components/
    ui/            (existing primitives + new: checkbox, avatar, progress, popover, command, breadcrumb, segmented-control)
    app/           (new: StatusChip, StatCard, EmptyState, FilterBar, DataTable, FileDropZone, PageSkeleton, StepIndicator, KeyValue, Money, AttentionList)
  layouts/         (AppLayout, Sidebar, Topbar, Breadcrumbs, CommandPalette, EnvironmentStrip)
  hooks/           (+ use-url-state.ts, use-hotkeys.ts, use-local-storage.ts)
  styles/          (optional: tokens.css split out of index.css)
```

Rules: no feature imports another feature's *internals* except through existing public pieces (`StatusBadge` → `StatusChip` re-export keeps current imports valid during migration). New shared components live in `components/app`, each ≤ 400 lines (contracts §13) with a test.

New dependencies (justified, doc 10 §Dependencies): `@fontsource-variable/inter` (self-hosted font). `cmdk` is the *only* candidate for the palette; recommendation is to **not** add it and build the palette from the existing Radix `Dialog` + a small list with arrow-key handling (about 120 lines), keeping the dependency list unchanged.

## 5. Backend integration points (new or optional)

| ID | Need | Used by | Status | Proposed integration |
|---|---|---|---|---|
| B1 | Org-wide activity list | Activity page | **Missing** | `GET /audit?entity=&action=&from=&to=&page=` returning rows already written to the audit table; capability `audit.view`; org-scoped. Optional phase UI-9b. |
| B2 | Notification feed | Bell | Missing | Not planned. Bell stays on counts. |
| B3 | Invoice counts per display status | Status tabs on the list | Partial | `GET /dashboard/trends` already returns `statusDistribution` (filterable); use it. If its filters or role scope make that unsuitable, add `GET /invoices/counts`. Decide in UI-4. |
| B4 | Recent invoices for dashboard | Dashboard "Recent" table | Available | `GET /invoices?sort=createdAt:desc&page=1`, use first 5 rows client-side. |
| B5 | Report descriptions | Report cards | Missing field | Client-side map keyed by `type` (UI-9). No backend change. |
| B6 | Forgot/reset password | Login | **Missing** | Not rendered. Document only; needs email delivery which the POC does not have. |
| B7 | Bulk approve | Review queue | Missing | Not proposed (financial control: one decision, one audit row, idempotent). Quick actions are per invoice. |

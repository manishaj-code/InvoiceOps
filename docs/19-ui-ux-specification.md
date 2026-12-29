# 19 – UI/UX Specification

## Design language (original InvoiceOps branding)
- Logo: "InvoiceOps" wordmark with an original inline-SVG mark (document + check/arrow glyph), no third-party assets.
- Palette: navy `#0B1F44` (text/sidebar accents), primary blue `#1D4ED8`/`#2563EB`, surface white, neutral grays, success green `#059669`, warning amber `#D97706`, danger red `#DC2626`. Status colours always paired with text/icon (not colour only).
- Typography: Inter (system fallback), 14px base, tabular numerals for money.
- Components: shadcn/ui (Button, Card, Table, Tabs, Badge, Dialog, Sheet, Toast, Select, Input, Form, Tooltip, Skeleton, DropdownMenu).
- Responsive: sidebar collapses to icon rail/drawer <1024px; invoice detail stacks panels <1024px.
- Accessibility: focus rings, keyboard operable tables/tabs, aria labels on viewer overlays, contrast ≥ 4.5:1.
- Global **environment banner**: "Demo data" and, when applicable, "Demo AI adapter – not live AWS".

## Navigation
Sidebar: Dashboard · Daily Operations (docs/36) · Invoices · Reviews (badge) · Vendors · Payments · Reconciliation · Reports · Settings (Users, Organization, Profile). Items hidden/disabled per role. Top bar: notifications (shows actionable counts only), user menu with role and logout. Keyboard: Ctrl/Cmd+K command palette; `g` then a letter opens a page the role may open (d, t, i, r, v, p, c, e, u, o); `?` lists the shortcuts (layouts/shortcuts.ts, use-shortcuts.ts). Accessibility is checked by axe on every route (e2e/a11y-responsive.e2e.ts, WCAG 2.2 AA tags, serious and critical violations fail the run).

## Screens (23 required)
1 Login and Sign-up · 2 Dashboard (KPI cards, 6 charts, filters) · 3 Invoice List (search, filters, sort, pagination, status chips, bulk retry) · 4 Upload (drag-drop, multi-file, per-file progress, type/size errors, duplicate-checksum warning) · 5 Processing Status (stage timeline from ProcessingJob, retry, error text, live/demo indicator) · 6 Invoice Details · 7 PDF Viewer · 8 Extracted Fields · 9 Line Items · 10 Activity · 11 Confidence Details · 12 Review Queue · 13 Vendor List · 14 Vendor Details · 15 Payment List · 16 Payment Details · 17 Bank Statement Upload (mapping step + preview) · 18 Reconciliation Dashboard · 19 Reconciliation Details · 20 Reports · 21 User Management · 22 Organization Settings · 23 Profile Settings.

## Dashboard
Filters in one row; KPI cards; a currency selector drives the three amount charts so currencies are never mixed; every chart has a table view; cards and charts the role may not see are not rendered.

## Invoice Details (reference layout)
Header: Back to invoices · filename · chips: review status, validation status, approval status, payment status, duplicate warning, provider mode (Live/Demo) · actions: **Submit for approval / Approve / Reject** (role & state aware, disabled with tooltip reason), **Record payment** (only approved & outstanding>0), ⋯ (Download, Retry processing, Re-run validation, Mark duplicate decision, Reopen).
Left: viewer. Right tabs: **Extracted fields** (groups Invoice / Vendor / Bill To / Financial / Tax; row = label, current value, original vs corrected indicator, confidence ("Not available" if null) with High/Med/Low pill per thresholds, validation icon, source-location icon; click → highlight; inline edit with Zod validation and reason), **Line items** (table with per-cell traceability), **Activity** (timeline), **Confidence** (distribution of provider scores, list of fields below threshold, explicit note: provider signal, not accuracy).
Summary strip replaces "87% confidence": "N fields need review · M without source location · Validation: Invalid (2 errors)".

## States
Loading skeletons, empty states with action, error boundaries with retry, toasts for mutations, optimistic updates only for non-financial UI state. Every button maps to an implemented endpoint; unimplemented features are not rendered.

## Frontend structure
`features/{auth,dashboard,invoices,vendors,payments,reconciliation,reports,settings}`, shared `components/ui`, `services/api.ts` (fetch wrapper with token, error mapping), TanStack Query keys per entity, Zod schemas shared with forms via React Hook Form resolvers.

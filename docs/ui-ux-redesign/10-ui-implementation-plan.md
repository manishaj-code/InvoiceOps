# 10 – UI Implementation Plan

**Status: proposal awaiting approval. No implementation has started.**

Naming: the project already uses Phases 1–9 and sessions like `4C` (CLAUDE.md). To avoid confusion this programme uses **R0–R9** ("redesign"). On approval, R-sessions are added to `docs/plan/progress-tracker.md` and a `docs/plan/phase-R-ui-redesign.md` is created so the `next` / `start` commands and the session protocol (entry check, previous-session verification, handoff, commit) apply unchanged.

## 1. Principles for execution
1. **Vertical, shippable slices.** Every phase leaves `npm run build` and `npm test` green and the app fully usable; nothing is left half-migrated across a phase boundary.
2. **Foundation first, pages second.** Tokens and shared components land before any page changes, so pages shrink instead of growing.
3. **No backend or contract change** unless listed in §5 and approved separately.
4. **Preserve behaviour** (doc 12): same routes, queries, mutations, idempotency, versioning, money handling, permissions. Tests are updated only where a visible label intentionally changes, and never weakened.
5. **One concern per commit** and ≤ 400 lines per file (contracts §13).

## 2. Dependencies

### npm
| Package | Decision | Reason |
|---|---|---|
| `@fontsource-variable/inter` | **Add** (dependency) | Self-hosts the font the design already names (G1); no network font request; ~1 file import. Alternative: keep the system font stack (zero dependency, weaker identity). **Approval item D1.** |
| `radix-ui` | Already installed | Provides Checkbox, Popover, ToggleGroup, Avatar, Progress, Select (umbrella package) – no new package |
| `cmdk`, `date-fns`, `framer-motion`, TanStack Table, a charting swap | **Do not add** | Palette built on Dialog + small list; presets use `Intl`; CSS transitions; existing `DataTable` wrapper; Recharts retained |

### Internal ordering
```
R0 tokens/primitives ─┬─▶ R1 shell ──▶ R2 auth
                      ├─▶ R3 dashboard
                      ├─▶ R4 invoices list + upload ──▶ R5 invoice detail ──▶ R6 review queue
                      ├─▶ R7 vendors + payments
                      ├─▶ R8 reconciliation
                      └─▶ R9 reports + settings (+ optional activity)
R10 hardening (all)
```
R3, R4, R7, R8, R9 can run in any order after R1; R5 needs R4's `DataTable`/`StatusChip` adoption; R6 needs R5's extracted `approvalBlockers`.

### Backend / API dependencies
| ID | Needed for | Existing? | Plan |
|---|---|---|---|
| — | All phases except below | Yes | Uses current endpoints only |
| B3 | Status-tab counts (R4) | `GET /dashboard/trends.statusDistribution` – **verify its `status` values equal list `displayStatus`** and role scope | Use it if equal; else add `GET /invoices/counts` (small, org-scoped, read-only; needs approval) or ship tabs without counts |
| B1 | Activity page (R9b) | No | Optional; separate approval, spec in doc 04 §5 |
| B5 | Report descriptions | No field | Client map, no backend change |
| B6, B2, B7 | Forgot password, notification feed, bulk approve | No | Not planned |

## 3. Phases

Effort is in **sessions** (one session = one `start` unit that fits in a normal working session with tests).

### R0 – Foundations (1 session)
**Create:** `src/styles` tokens (or extend `index.css`), font import in `main.tsx`; `components/ui/{checkbox,avatar,progress,popover,command-list,breadcrumb,segmented-control,callout,textarea}.tsx`; `components/app/{StatusChip,LifecycleStepper,StatCard,EmptyState,PageSkeleton,FilterBar,DataTable,FileDropZone,Money,KeyValueList}.tsx`; `hooks/{use-url-state,use-hotkeys,use-local-storage}.ts`; `utils/contrast` test helper.
**Modify (no visual page change except global tokens/font):** `index.css`, `ui/button.tsx` (variants + `loading`), `ui/card.tsx`, `ui/table.tsx`, `ui/badge.tsx`, `StatusBadge.tsx` (wrapper over `StatusChip`), `QueryState.tsx` (skeleton variants, `ErrorState` request id), `Pagination.tsx` (range text, same props), `ConfirmDialog.tsx` (textarea, tone), `PageHeader.tsx` (slots).
**Also:** Playwright screenshot baseline of every route (before/after evidence), error-code mapping audit from backend source, bundle-size baseline (`vite build` output).
**Acceptance:** build + all existing 128 tests pass unmodified (or with only intentional wrapper changes listed in the handoff); new components each have tests; contrast test passes for every token pair; `StatusChip` covers every enum value (generated-enum test); font loads from the bundle (no external request); baseline screenshots committed to `docs/ui-ux-redesign/baseline/` (small PNGs) or stored as test artefacts.

### R1 – App shell and navigation (1 session)
**Create:** `layouts/{Sidebar,Topbar,Breadcrumbs,CommandPalette,EnvironmentStrip}.tsx`, `layouts/breadcrumbs.ts` (route → crumb resolver).
**Modify:** `AppLayout.tsx`, `nav-items.ts` (add `group`, rename label *Reviews → Review queue*), `SidebarNav.tsx` (replaced by `Sidebar`), `NotificationBell.tsx` (restyle), `UserMenu.tsx` (avatar), `AiModeBanner.tsx` (feeds `EnvironmentStrip`), `routes.test.tsx`.
**Acceptance:** all 19 routes reachable; nav items still filtered by capability for each role (test per role); collapsed rail persists across reload; palette opens with `Ctrl+K`, finds an invoice and a vendor via the real endpoints (mocked in test), navigates, and restores focus; skip link works; demo/AI strips still render (existing `ai-mode-banner.test` passes); <1024 px drawer works; no console errors.

### R2 – Authentication screens (0.5 session)
**Modify:** `AuthShell.tsx`, `LoginPage.tsx`, `SignupPage.tsx`; **Create:** `PasswordInput` (show/hide), rule checklist.
**Acceptance:** `signup.test.tsx`, `permission.test.tsx` pass; keyboard-only sign-in works; error `role=alert` preserved; split layout at ≥1024, stacked below; no "forgot password" link rendered.
**Done 2026-12-18:** `PasswordField` (components/) and `PasswordRules` (features/auth/); rule list has two rules because the schema only enforces length and a match.

### R3 – Dashboard (1 session)
**Create:** `features/dashboard/{NeedsActionRow,RecentInvoices,DateRangeControl,FirstRunCard}.tsx`; chart components split from `ChartCard` (donut, stacked bar) in `features/dashboard/charts/`.
**Modify:** `DashboardPage.tsx`, `KpiCards.tsx` → `StatCard`s with `href`, `DashboardFilters.tsx` (popover + URL state), `ChartCard.tsx`, `chart-data.ts` (semantic series colours, click-through targets), `dashboard.test.tsx`.
**Acceptance:** every KPI/chart that links lands on a list whose URL filter reproduces the number (test on `displayStatus`, `vendorId`); currencies still never summed (existing test); per-card error isolation (test: one query rejects, others render); first-run state only when `totalInvoices===0` with no filters; chart "Table" view parity retained; filters survive reload; Approver view has no payment/recon cards (existing capability tests).

### R4 – Invoice list and upload (1.5 sessions)
**Modify:** `InvoiceListPage.tsx`, `InvoiceTable.tsx` → `DataTable` columns (doc 06 S4), `InvoiceFilters.tsx` → `FilterBar` + status tabs, `list-params.ts` (unchanged keys), `DuplicateBadge.tsx`, `UploadPage.tsx`, `UploadList.tsx` → `UploadQueue`, `DropZone.tsx` → `FileDropZone`, `api.ts` (`useInvoices` conditional `refetchInterval`), `invoice-list.test.tsx`, `upload.test.tsx`.
**Create:** `UploadSummary.tsx`, `useInvoicePolling`.
**Acceptance:** all URL params round-trip (existing tests); sort/filters/pagination/selection behaviour unchanged; polling runs only while a visible row is `QUEUED|PROCESSING` and stops (fake-timer test); bulk retry unchanged (existing test); upload progress/duplicate/rejected/error/retry paths pass; batch summary counts match results; row is keyboard-openable; <768 px card list renders.

### R5 – Invoice detail workspace (2 sessions)
Session A – structure: `DetailHeader` (stepper, single primary action, overflow menu), `ProcessingPanel` → collapsing `StatusBar`, sticky viewer column, segmented Document|Data below 1280, extract `approvalBlockers()` from `DecisionActions` into `features/approvals/blockers.ts` with tests.
Session B – attention and decision layout: `AttentionList` selector + component, tab count badges, decision layout 6b for approver-without-correct, inline validation under field rows, stale-write callout; plus carried over from A: Playwright assertion that the viewer stays in view while the data column scrolls, browser check at 1280/1366/800 px, move the Submit invalid-reason text into the callout.
*Done in R5-B:* `attention.ts` + `AttentionList`, `DetailTabs` (count badges on Validation and Duplicates), `DecisionSummary` (6b), `StaleWriteNotice`, `SubmitNotice`, sticky-viewer fix (`xl:self-stretch`), e2e layout test. Inline validation under field rows already existed (`ValidationMarks`, 5B). Left for R10: `Fields` tab count, `g`-then-letter shortcuts.
**Modify:** `DetailHeader.tsx`, `ExtractionWorkspace.tsx` (still ≤ 400 lines → split into `DetailTabs.tsx`), `ProcessingPanel.tsx`, `DocumentPanel.tsx`, `ExtractionSummary.tsx`, `FieldRow.tsx` (visual), `DecisionActions.tsx`, `SubmitButton.tsx`, `RecordPaymentButton.tsx`, `ValidationPanel.tsx`, `DuplicatePanel.tsx`.
**Acceptance:** all behaviours in `invoice-detail.test`, `invoice-money.test`, `extraction.test`, `review.test`, `approvals.test`, `document-viewer.test`, `bbox.test` pass; viewer remains in view while scrolling fields (e2e assertion on bounding box); clicking a highlight still switches tab and scrolls (existing test); primary action matches the state table in doc 06 S6 for every combination of (processing, review, approval, payment, role) – table-driven test; blocked reasons identical to current text; AttentionList contents equal the union of low-confidence fields, failed rules, pending duplicates, and missing mandatory fields on fixtures; approver sees decision layout and cannot see edit controls.

### R6 – Review queue (0.5 session)
**Modify:** `ReviewQueuePage.tsx`, `QueueTable.tsx`; **Create:** `QueueActions.tsx` (Approve/Reject using `useDecision` with `row.version`), `QueuePreviewSheet.tsx`.
*Done in R6:* `QueueActions`, `QueuePreviewSheet`, `DecisionDialog` (shared with the invoice page), Waiting column (`formatElapsed`, neutral), segmented queue switch with counts, "You're all caught up" empty state; `QueueTable` takes `canDecide` and `onPreview`.
**Acceptance:** quick approve/reject send the same requests and `Idempotency-Key` as the detail page (assert mock calls); blocked rows disabled with the same reason strings; count badge and sidebar badge update after a decision; segregation-of-duties and `INVALID` validation cannot be approved from the queue; empty state "all caught up".

### R7 – Vendors and payments (1.5 sessions)
**Modify:** `VendorListPage.tsx` (URL state, `DataTable`), `VendorDetailPage.tsx`, dialogs (copy only), `PaymentListPage.tsx` (`FilterBar`, allocation progress from `allocatedAmount/unallocatedAmount`), `PaymentsTable.tsx`, `PaymentForm.tsx` + `PaymentCreatePage.tsx` (two-column + sticky `AllocationSummary`), `PaymentDetailPage.tsx` (split into cards; it is 246 lines), `VendorPicker.tsx` (Combobox), `InvoicePaymentsPanel.tsx`.
*Done in R7-A:* vendor list with URL state, chips and empty state; payment list allocation progress, status chips and empty state. *Done in R7-B:* `AllocationSummary` (sticky, figures from `checkAllocations`) beside the payment form, `PaymentDetailPage` as cards (`PaymentAllocations` split out), `VendorDetailPage` as cards, `InvoicePaymentsPanel` with settlement progress; shared `FactList` and `SectionCard`. *Left for R10:* `VendorPicker` stays search box plus native select (no Combobox component exists; its tests depend on that shape).
**Acceptance:** `payments.test`, `allocation-math.test`, `vendors.test` pass untouched in logic; summary figures equal `allocation-math` outputs (no second implementation); overpayment confirmation path unchanged; all money via `Money`/`formatMoney`; vendor filters survive reload.

### R8 – Reconciliation (2 sessions)
Session A: `ReconciliationPage` (progress cards), `ImportPage` → wizard with `FileDropZone` and `StepIndicator` (logic and `checked/current` guard unchanged).
*Done in R8-A:* `StatementCard` overview, `StepIndicator` + `FileDropZone` import wizard.
*Done in R8-B:* `TransactionTable` (row select, Up/Down keys, suggestion cell with payment number, score as sent and amount difference), `ProgressStrip`, sticky side pane for `TransactionPanel` from 1280 px (under the table below it, scrolled into view), `MatchCard` restyle; Playwright bounding-box check not run.
Session B: `StatementPage` master-detail (`TransactionPanel` into a pane/sheet), suggestion cell (payment number, `score` from API, amount difference when `payment.unmatchedAmount` differs), progress strip, keyboard navigation, `MatchCard` restyle.
**Acceptance:** `reconciliation.test` passes; the transaction panel is visible without scrolling after selecting a row at 1366×768 (Playwright bounding-box assertion); confirm/reject/reverse/confirm-exact flows send identical payloads and idempotency keys; import cannot proceed when the shown rows do not match the current mapping (existing guard test); scores are shown exactly as returned.

### R9 – Reports and settings (1 session) + optional R9b Activity (1 session, needs B1)
**Modify:** `ReportsPage.tsx` (cards → preview), `ReportFilters.tsx`, `ReportTable.tsx` (`DataTable`), `UsersPage.tsx`, `UserDialogs.tsx` (copy), `OrganizationPage.tsx` (grouped cards, sticky save bar, helper text), `ProfilePage.tsx`, settings layout with sub-nav; `reports.test`, `settings.test`.
**Acceptance:** report downloads still call the export endpoint with the same filters; URL state; org form validation unchanged and Save disabled until dirty; unsaved-changes guard; users search/page behave as before.
*Done in R9:* `/reports` is a card landing (`ReportCards`, descriptions in `report-descriptions.ts`) and `?report=type` opens one report with an "All reports" link; totals are `StatCard`s per currency; reversed dates use a `Callout`. Settings share `SettingsLayout` (sub-navigation, filtered by capability); Users has avatar and status chips and an empty state; Organization is four `SectionCard`s with helper text, a confidence-zone legend, a sticky bar (Save and Discard disabled until dirty) and `UnsavedChangesGuard`; Profile shows email, role chip and the password rule checklist. Request payloads are unchanged. Not done: shared `DataTable`/`FilterBar` (one more use each, still not extracted), URL-held users search, browser check.
**R9b (only if approved):** `features/activity/*`, route `/activity` (`audit.view`), nav item.

### R10 – Hardening, accessibility, responsive QA (1 session)
Axe-core run through Playwright on every route (dev-only devDependency `@axe-core/playwright` – **approval item D2**; alternative: manual checklist only), viewport matrix (doc 09), keyboard walk-through (incl. deferred `g`-then-letter navigation shortcuts and the `?` shortcut list from R1), reduced-motion check, bundle-size comparison vs R0 baseline, remove dead code (`StatusBadge` wrapper, `NativeSelect` where replaced, unused `ui/select` leftovers), docs update (`docs/19-ui-ux-specification.md`, `docs/26-user-guide.md`, `docs/27-client-demo-guide.md`, README screenshots), update `e2e/demo-script.e2e.ts` selectors.
*Done in R10:* axe (WCAG 2.2 AA tags, serious and critical fail) on every signed-in route plus sign-in and sign-up, 5-viewport no-horizontal-scroll check, `g`-then-letter shortcuts and the `?` list, skip link, reduced-motion check (`e2e/a11y-responsive.e2e.ts`); defects fixed: inactive tab contrast, `Show source` and `Corrected` accessible names, 24 px targets (PDF outlines excluded: equivalent field-row button, WCAG 2.5.8); removed `StatusBadge` and `ui/select` (no importers; `NativeSelect` stays, still used). Bundle sizes recorded as the baseline (no R0 baseline existed): entry 47 kB, react 218 kB, data 132 kB, DashboardPage 462 kB, InvoiceDetailPage 570 kB (pdf.js). Not done: README screenshots, Fields tab count badge, Combobox for the vendor picker, latin-only Inter.

**Acceptance:** full `npm run verify` green; demo script (25 steps) passes on the demo adapter; zero axe *serious/critical* violations; every route usable at the five viewports.

**Total:** ≈ 12–13 sessions (R0 1, R1 1, R2 0.5, R3 1, R4 1.5, R5 2, R6 0.5, R7 1.5, R8 2, R9 1, R10 1; R9b +1 optional).

## 4. Recommended order
R0 → R1 → R3 → R4 → R5 → R6 → R8 → R7 → R2 → R9 → R10.
Rationale: the shell (R1) and dashboard (R3) change first-impression the most; invoices→detail→queue (R4–R6) is the core accountant/approver loop; reconciliation (R8) has the largest UX defect (W3); payments/vendors (R7) are already functional; auth (R2) is small and can go anywhere after R0.

## 5. Affected files summary
- **Create (~45):** 9 `ui/` primitives, ~14 `app/` components, 5 `layouts/`, 3 hooks, dashboard/queue/upload/detail feature pieces, tests for each.
- **Modify (~60):** as listed per phase.
- **Remove:** none in R0–R9; dead code removed in R10 only after grep shows no importers.
- **Untouched:** `services/api.ts`, `types/*`, all `api.ts` query/mutation modules except the polling interval in `invoices/api.ts`, `allocation-math.ts`, `utils/money.ts`, `utils/format.ts`, `components/document-viewer/{bbox,pdf,use-pdf-document}.ts`, backend, Python, Prisma.

## 6. Risks and mitigations
| ID | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| RK1 | Tests locate elements by visible text/role (e.g. "Reviews", "Upload invoices", badge text); relabelling breaks them | High / Medium | Keep accessible names where possible (label *Review queue* gets a test update in R1 only); update tests in the same commit as the UI change; never delete a test – replace assertions with equivalent ones |
| RK2 | Sticky viewer + pdf.js canvas sizing regressions (ResizeObserver, highlight misalignment) | Medium / High | Viewer internals untouched (bbox maths/tests kept); only its container changes; Playwright check that a selected highlight stays inside the viewer box after scroll and zoom |
| RK3 | Quick approve from the queue bypasses a rule the detail page enforces | Medium / **High** (financial control) | Extract `approvalBlockers` once (R5A), reuse in both; server remains authoritative (422 still surfaces); test every blocker |
| RK4 | `statusDistribution` may not equal list statuses or may be role-limited | Medium / Low | Verify in R4 against the controller; fall back to tabs without counts |
| RK5 | DataTable migration changes keyboard/selection behaviour of the bulk-retry flow | Medium / Medium | Port `invoice-list.test` first, then swap |
| RK6 | Visual redesign inadvertently hides the AI/demo labelling required by docs/19 and CLAUDE.md | Low / High | `EnvironmentStrip` test: strip present whenever `isDemo` or `providerMode==='DEMO'`; cannot be permanently dismissed |
| RK7 | Font/bundle growth hurts load time | Low / Low | Variable font subset (latin) only; compare bundle sizes in R0/R10; lazy-load charts (already chunked) |
| RK8 | Scope creep into backend (activity, counts, notifications) | Medium / Medium | Backend items are separate, optional, and need explicit approval |
| RK9 | Two visual systems coexist for several phases | Certain / Low | Tokens change globally in R0 so un-migrated pages already inherit colour/typography; page-level migration only changes layout |
| RK10 | Mobile expectations exceed what dense reconciliation can deliver | Medium / Low | Doc 09 sets scope: phone = view/approve/upload |
| RK11 | Existing uncommitted workspace changes (`.gitattributes`, deleted `docs/meeting-discussion-and-execution-plan.md`, `start.bat`) are not part of this work | – | Left untouched; R-phase commits stage only their own files |

## 7. Definition of done (every phase)
`npm run build` (typecheck + Vite) for the frontend; `npm test` for frontend; lint clean; new components have tests; no TODO/FIXME; docs/tracker/handoff updated; screenshots (before/after) attached to the handoff; the phase's acceptance list ticked with real command output (CLAUDE.md §4–5 apply: never claim a test passed unless it was run).

## 8. Approvals needed from you before R0
- **D1** add `@fontsource-variable/inter` (recommended) or keep the system font.
- **D2** add `@axe-core/playwright` as a devDependency for R10 (recommended) or rely on manual accessibility checks.
- **D3** confirm the phase order (§4) and whether R9b/B1 (org-wide activity endpoint) is wanted.
- **D4** confirm the Approver "decision layout" (doc 06 S6b) and queue quick-actions are desired (they change how approvals feel, not the rules).


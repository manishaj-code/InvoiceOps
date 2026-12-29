# Phase 16 - UI modernisation (sessions 16A-16I)

**STATUS: approved by the user 2026-12-25 ("plan all modern design phases, then start design").** Source: UI audit of the running application (2026-12-25, Demo Admin, 1440 px, spot checks at 1280/1024/390 px). Builds on the R0-R12 redesign (`docs/ui-ux-redesign/`); the design system there (doc 05) stays. This phase redesigns selected screens, not the whole application.

## Rules for all sessions
- Frontend only. No backend, API, schema or contract change. If a session needs data the API does not return, it records the item under "Gated" and builds without it. No invented data.
- No new dependency. Reuse `components/ui` and `components/app`. Files stay under 400 lines.
- Existing behaviour, permissions and accessible names are preserved; where a label changes, its test and e2e selector change in the same session.
- A deliberate change to an assertion is listed in the handoff. No test is removed to make a run pass.
- **Entry check:** `npm run typecheck`, `npm run lint`, `npx vitest run --maxWorkers=2`, `npm run build` in `apps/frontend`.
- **Verification:** the same four, plus a browser look at every changed screen at 1440, 1280 and 390 px, read-only (open and cancel; save nothing).

## Sessions
Paths are under `apps/frontend/src/`.

### 16A Visible defects
1. Payments table fits 1280 px with every column reachable: method and reference in one column, unallocated shown inside the allocation column (`features/payments/PaymentsTable.tsx`). Payment-no., vendor, amount, status and reconciliation are visible without scrolling.
2. An amount with no currency is digit-grouped and marked "(no currency)" (`components/app/Money.tsx`, `utils/format.ts`). No currency is guessed.
3. Dashboard on a phone: date-range chips do not collide with Filters; Recent invoices shows invoice, total and stage without sideways scrolling.
4. Queue preview shows who submitted, from the queue row, when the activity list has no submission entry.
5. Assistant: suggestion chips are not cut off; the panel title does not repeat the page title; the panel header does not crush on a phone.
6. Add/Edit vendor dialog: two columns on wide screens and a Cancel button.

### 16B Invoice detail: header and issues
One header with a single status, the lifecycle stepper and one primary action; secondary statuses move into a details popover. One "Issues" list replaces the processing summary line, attention strip, warning bullets and mode banner above the tabs (the processing mode stays stated once). The disabled reason sits next to the disabled action. All tabs reachable without clipping.
**Acceptance:** at 1440x900 the first extracted field is visible without scrolling.

### 16C Invoice detail: fields, failure state, navigation
Compact field rows (source and confidence on one line; "confidence not available" said once for the document when no field has it). Document viewer and actions stay in view while fields scroll. A demo seed record shows no large "not queued" processing card. Failed processing explains what happened and what to do in plain words; the error code and attempt sit under "Technical details" (the job carries no request id). Previous/next invoice using the list the user came from (existing list query and pagination; hidden when opened directly).

### 16D Statement workspace: split view
Transaction list left, selected row's comparison right, from 1280 px; a sheet below that. Compact one-line summary replaces the four large cards and the separate progress card. Filters on one row. Selected row kept in the URL.

### 16E Statement workspace: decisions
Confirm and Reject stay visible at the bottom of the comparison panel; after a decision the next row to review is selected; up/down (or j/k) move between rows, listed in the shortcuts dialog. Money in, duplicate and no-suggestion states keep their current explanations.

### 16F Invoice list and review queue
The invoice table fits 1280 px without sideways scrolling (ten columns today: 1392 px in 944). Payment chip only for approved invoices (dash otherwise, column name unchanged). Rows with the same invoice number and file name are told apart by upload time. Checkbox column explains why a row cannot be selected. Saved views stored in the browser (filters only, no counts). Queue preview sheet widens, shows the document with the existing viewer, and offers Approve/Reject through the existing decision dialog for users who may decide.

### 16G Dashboard, vendors, reports, payment detail
Dashboard: "Needs your action" first, one compact figures row, phone order checked. Vendor detail: outstanding balance first, empty fields hidden. Reports: grouped Invoices / Payments / Bank with distinct icons. Payment detail: amount and status lead; the rest secondary.

### 16H Assistant and shared polish
One upload entry point (the page drop zone and the composer attach button share one staged list and one explanation). Sticky table headers for long tables. Consistent page header spacing and "Back to" versus breadcrumb (breadcrumb only). Reason fields in dialogs are multi-line where the API allows 500 characters.

### 16I Acceptance
Every screen at 1440, 1280, 768 and 390 px as Admin, Accountant and Approver; dialogs, empty, loading and error states; axe and overflow e2e; demo script e2e; README screenshots; handoff with remaining deviations.

## Gated (needs separate approval: backend or data change)
- Invoice list column sorting (the list DTO has no sort parameter).
- Counts on invoice status tabs and saved views; duplicate grouping across pages.
- Aging / due-soon dashboard panel.
- Bulk actions beyond processing retry.
- Demo data clean-up (test uploads, duplicate rows, a vendor named after an invoice number): a data operation on the shared database.

# 02 – User Workflow Analysis

Personas come from `docs/21-role-permission-matrix.md`. Journeys are traced from the actual routes and components. "Clicks" are counted from the current UI (a click on a link/button/option, not typing).

## 1. Personas

| Persona | Role | Primary goals | Typical day |
|---|---|---|---|
| **Priya – Accounts Payable accountant** | `ACCOUNTANT` | Get invoices in, fix extraction errors, resolve duplicates, submit for approval, record payments, match bank rows | Works the "Needs review" queue and invoice detail all day; imports a bank CSV weekly |
| **Arjun – Finance approver** | `APPROVER` | Approve or reject quickly with confidence; never pay/reconcile | Opens the queue once or twice a day; wants the facts without digging |
| **Meera – Admin / finance controller** | `ADMIN` | Oversight KPIs, exceptions, users, organisation rules, overrides | Dashboard first; settings occasionally; reopens approved invoices |

Approver sees a limited dashboard, no payments or reconciliation, and invoices read-only. The shell must adapt without feeling empty.

## 2. Navigation map (current)

```
Login ─▶ Dashboard (/)
          ├─ Invoices ─▶ Upload ─▶ (View invoice) Detail ─▶ vendor link / record payment
          ├─ Reviews ─▶ Detail (approve/reject)
          ├─ Vendors ─▶ Vendor detail ─▶ invoices/payments
          ├─ Payments ─▶ New / Detail
          ├─ Reconciliation ─▶ Import ─▶ Statement ─▶ transaction panel
          ├─ Reports
          └─ Settings: Users · Organization · Profile
```

Cross-links that exist: invoice ↔ vendor ↔ payment ↔ bank transaction (MatchCard links to payment and invoices). Dashboard KPIs do **not** link anywhere. The bell links to `/reviews?queue=…`.

## 3. Journeys

### J1 – First run: sign up and organise (Admin)
`/signup` (name, org, email, password ×2) → auto sign-in → `/` dashboard with zero data.
Friction: the empty dashboard shows eight "0" cards and six "No data for these filters" panels, with no pointer to the next step (upload an invoice, add users). Settings for thresholds/tax regime are three clicks away and unexplained.
Target: guided empty dashboard ("Upload your first invoice", "Invite your team", "Review organisation rules") shown only while `totalInvoices === 0`.

### J2 – Upload and watch processing (Accountant)
Today: Sidebar Invoices (1) → Upload invoices (2) → choose/drop files (3) → wait for "Uploaded" → View invoice (4) → read `ProcessingPanel`.
- 4 clicks to start; 2 pages to see the outcome.
- After upload the list is not live; the user must open each invoice.
- Duplicate-checksum warning appears per file but the user has no batch summary.
Target: "Upload" reachable in 1 click from any screen (top bar primary button / `U` shortcut); on completion a batch summary ("5 uploaded · 1 duplicate warning · 0 rejected") with a live processing column that updates by polling the existing `/invoices` query; one click "Review first extracted invoice".

### J3 – Review extracted data (Accountant) – the core loop
Today: Reviews → Needs review queue (2) → open invoice (3) → tab *Extracted fields* → for each field with a low-confidence pill click pencil → edit + reason → save → next field … → *Validation* tab (to see failures) → *Duplicates* tab (decisions) → Submit for approval.
Pain points:
1. The user must discover which fields need attention by scanning every row; the only summary is one sentence ("N fields need review · …").
2. Validation errors live in a different tab from the fields they concern (a "Show field" link exists, but the reverse – a field showing its error – only partly).
3. The document panel scrolls away with the page; long field lists lose the visual evidence.
4. Processing card stays at the top after success and pushes the data down ~220 px.
5. Primary action (Submit for approval) sits in a row with up to four other buttons; the reason a button is disabled is text under the buttons.
Target: sticky document column; an **Attention list** (fields below the confidence threshold, failed rules, pending duplicate decisions) as the first block with "Next issue" navigation; a slim status bar replacing the processing card once `SUCCEEDED`; one contextual primary action.

### J4 – Duplicate handling (Accountant)
Upload warns (toast-like paragraph) → list shows "possible duplicate" badge → detail → Duplicates tab → side-by-side table → Confirm duplicate / Dismiss.
Friction: no way to see duplicates across the org in one place; Dashboard KPI "Possible duplicates" is not a link. Target: KPI and list filter chip deep-link `/invoices?…` (existing filter) and a prominent side-by-side comparison with differing cells highlighted.

### J5 – Approve / reject (Approver)
Today: bell (1) or Reviews (1) → queue table → click row link (2) → page with viewer + 7 tabs → find Approve (disabled with a text reason) → confirm dialog (reason optional) → toast.
Pain: Arjun needs vendor, amount, validation status, duplicate state and the document, but the detail page front-loads processing internals and field editing he cannot do. Rejecting needs a reason, approving does not.
Target: for `invoice.approve` without `invoice.correct`, the detail page opens in a **decision layout**: summary card (vendor, number, total, due date, validation/duplicate state), document, one Approve / Reject pair, fields read-only collapsed. Queue rows get an "Approve…/Reject…" quick action that opens the same `ConfirmDialog` (`QueueRow` already carries `version`, `validationStatus` and `duplicates`, so no backend change is needed; the invoice-level `blockers()` rules in `DecisionActions.tsx` must be extracted and reused so the quick action cannot approve something the detail page would block).

### J6 – Record a payment (Accountant)
From detail: "Record payment" (only approved & outstanding) → `/payments/new` prefilled → set date/method/amount → allocations → Record → payment detail. From list: Payments → Record payment → pick vendor → add invoices.
Friction: long single form, the allocation editor appears below a fieldset of optional references; no running "allocated / remaining" summary near the submit button (the maths exists in `allocation-math.ts`).
Target: two-column form with a sticky summary card (Amount, Allocated, Remaining/Overpayment, Status), same API.

### J7 – Import bank statement and reconcile (Accountant)
Today: Reconciliation (1) → Upload statement (2) → pick CSV (3) → wait → check mapping → Check rows (4) → Import (5) → Find matches (6) → statement page → per transaction: Review (7…) → panel appears under the table → Confirm / Reject / manual match.
Pain: seven clicks before the first decision; the transaction panel is off-screen; the table's Suggestion column only shows a class name (no payment number, no score, no amount delta) so the user cannot triage without opening each row; counts are chips, not a progress view.
Target: stepper (Upload → Map → Check → Import), master-detail statement view (table left / panel in a side `Sheet` or right pane ≥1280 px), suggestion cell with payment number + score bar, progress header ("34 of 52 matched"), keyboard row navigation, "Confirm all exact" retained.

### J8 – Reporting and export (Accountant/Admin)
Reports → pick type from dropdown → filters → preview → download CSV/Excel. Works, but the catalogue is hidden in a select so users cannot browse what exists. Target: report cards (title from `GET /reports`; `ReportInfo` has no description field, so the one-line descriptions come from a small client-side map keyed by `type`, see doc 06 §Reports) then the preview page; keep URL state.

### J9 – Administration (Admin)
Users: Add user dialog (name, email, role, password) / Edit (role, active). Organisation: 10 ungrouped fields. Profile: name, password.
Friction: threshold fields use jargon ("Rounding tolerance", "Date tolerance (days)") without helper text; no preview of what a confidence threshold does. Target: grouped sections with helper text taken from `docs/13`, `docs/17`.

### J10 – Oversight (Admin)
Dashboard → read KPIs → want to drill down: no click-through; want "who did what": no org-wide activity (G3). Target: KPI deep links; optional Activity page once a backend list endpoint exists (doc 10, backend dependency B1).

## 4. Role-adaptive entry points

| Role | Landing | Primary shell action | Hidden |
|---|---|---|---|
| Accountant | Dashboard with "Needs your action" panel (review queue, failed processing, duplicates) | Upload | Users, Organisation |
| Approver | Dashboard limited KPIs + "Waiting for approval" list | – (Review queue link) | Upload, Payments, Reconciliation, Vendors write |
| Admin | Dashboard + exceptions | Upload | – |

The capability model (`usePermission`) already supports this; the redesign only changes arrangement. The UI continues to hide/disable only – the backend remains the control (docs/21).

## 5. Click-reduction summary (targets)

| Task | Now | Target |
|---|---|---|
| Start an upload | 2 | 1 (top-bar button / shortcut) |
| Reach first invoice needing review | 3 | 1 (dashboard "Needs action" card or bell) |
| Approve from queue | 3 + dialog | 1 + dialog (quick action) |
| Jump to failing field from validation | 2 | 1 (already links; make inline on the row) |
| Triage a bank row | 2 (select + scroll) | 0–1 (suggestion visible in row; side panel) |
| Find any invoice/vendor by name | 3 | 1 (command palette `Ctrl+K`) |

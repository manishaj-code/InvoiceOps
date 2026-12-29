# 06 – Page-wise UI Specifications

Every screen: **purpose · layout · key information · actions · behaviour · states**. "Data" names the existing endpoint; nothing here needs a new one unless flagged **(backend)**. Component names refer to doc 07. State vocabulary (loading/empty/error/forbidden/partial) is defined in doc 08.

---

## S1. Login (`/login`)
- **Purpose:** authenticate quickly; communicate what the product is.
- **Layout:** ≥1024 px split: left 45 % navy brand panel (logo, headline "Invoices in, payments matched.", three honest value lines: *AI extraction with source highlighting · Human review before approval · Bank reconciliation with explained matches*, no invented statistics); right white panel with a 400 px form. <1024 px: brand panel collapses to a logo header.
- **Info/Actions:** Email, Password (show/hide toggle), **Sign in**, link "Create an account". Server error banner above the button (`role=alert`), password cleared on failure (existing behaviour kept). No "Forgot password" (B6, not implemented – not rendered).
- **States:** submitting (button spinner, fields disabled), 401 message from API, network error ("Cannot reach the InvoiceOps API" with Retry), already authenticated → redirect (existing).
- **Data:** `POST /auth/login`, `GET /auth/me`.

## S2. Sign up (`/signup`)
Same split layout. Sections: "Your details" (name, email) and "Your organisation" (organisation name), then password + confirm with a live rule checklist (length from `MIN_PASSWORD_LENGTH`; matches). Submit "Create account". Success → dashboard in its first-run state. Errors: 409 email in use shown under Email field, 429 rate-limit message. Data: `POST /auth/signup`.

## S3. Dashboard (`/`)
- **Purpose:** answer "what needs me now, and how is the money flow?" in one screen.
- **Layout (≥1280):**
  1. Header: title, **date range control** (presets *Last 30 days · This month · Last quarter · This year · Custom*, mapped to existing `from/to` filters, client-side only) and a "Filters" popover for vendor/approval/payment (existing `DashboardFilters` fields). Active filters appear as chips. Filter state moves to the URL.
  2. **Needs your action** card row (role-aware, from `GET /dashboard/summary` + `GET /approvals/count`): *Waiting for approval* (approver), *Needs review* (accountant), *Possible duplicates*, *Reconciliation exceptions*, *Failed processing*. Each links to the matching list with the filter applied (e.g. `/invoices?displayStatus=FAILED`). Items with 0 show a quiet "All clear" tick; a card never fabricates counts – if the API does not supply a figure the card is not rendered (as today for payments/reconciliation).
  3. **KPI grid** (`StatCard`): Total invoices, Total amount (one line per currency), Approved, Paid, Unpaid. Each card links to a filtered list; value + caption + icon tile. No trend arrows (the API has no prior-period figure; a "vs previous period" delta would need a second query with shifted dates – listed as optional enhancement E1).
  4. **Charts** (2-column grid): Monthly volume (columns), Monthly amount (area/columns, currency selector as segmented control), Invoice status (donut with centre total + legend counts), Paid vs outstanding (stacked bar, semantic colours), Amount by vendor (top bars, clickable bar → `/invoices?vendorId=`), Reconciliation by state (bars, semantic). Each chart: title, description (currency/undated note), "Chart | Table" segmented toggle (keeps current a11y feature), hover tooltip with exact formatted figure (`ChartRow.text`).
  5. **Recent invoices** table (5 rows from `GET /invoices?sort=createdAt:desc`) with "View all".
- **First-run state** (`totalInvoices === 0` and no filters): replaces sections 3–5 with a welcome card and a three-step checklist (*Upload an invoice → Review the extracted data → Approve and pay*), buttons permission-filtered; Admin also sees "Invite your team".
- **Demo note:** "These figures include demo seed records" footnote retained.
- **States:** skeleton matching the grid (4 stat tiles + 4 chart panels); stale data kept while filters reload (existing `keepPreviousData`) with a subtle "Updating…" indicator; per-card error isolation so one failing query does not blank the page (today `summary` or `trends` failing replaces everything – improvement).
- **Tablet/mobile:** stat tiles 2-up / 1-up; charts single column; date control collapses into a sheet.

## S4. Invoices list (`/invoices`)
- **Purpose:** find, triage and bulk-retry invoices.
- **Header:** "Invoices" + count; primary **Upload invoices** (`invoice.upload`); secondary "Export" link to `/reports?report=…` (invoice report) when `report.view`.
- **Status tabs** (segmented, with counts when B3 resolves): *All · Processing · Needs review · Extracted · Approved · Rejected · Failed* – bound to the existing `displayStatus` filter. Tabs replace the "Status" select.
- **FilterBar:** search (number/vendor/file), Vendor combobox, "More filters" (processing, review, approval, payment, dates, amounts – all existing params), active filter chips, "Clear". All URL-backed as today (`list-params.ts` unchanged).
- **Table columns (comfortable):** ☐ (only retryable rows) · **Invoice** (number, file name as second line, duplicate/demo chips) · **Vendor** · **Dates** (invoice date; due date as second line, danger text when overdue and unpaid) · **Total** (right) · **Stage** (`StatusChip` from `displayStatus`) · **Payment** (`StatusChip`) · **Added** (relative, full date in tooltip) · row menu (⋯: Open, Download document, Retry processing). The separate Processing/Review/Approval columns are removed from default view; a "Columns" menu lets the user re-enable them (persisted per user). Row click and Enter on the focused row open the detail (row gets `tabIndex=0`, `role=link` semantics via an inner anchor stretched over the row).
- **Behaviour:** sortable headers (same sort keys), debounced search 300 ms (kept), selection toolbar slides in with "Retry N failed" and "Clear selection"; result panel after retry becomes a dismissible banner with per-invoice failure messages. **Live refresh:** `refetchInterval` 5 s only while any visible row is `QUEUED/PROCESSING`; stops otherwise (G7).
- **States:** skeleton rows (8); empty (no invoices at all): illustration icon + "Upload your first invoice" button; empty (filtered): "No invoices match" + "Clear filters"; error: `ErrorState` with request id.
- **Responsive:** <768 px each row becomes a card (number + vendor, total, stage chip, due date).

## S5. Upload (`/invoices/upload`)
- **Layout:** two cards. Left/top: `FileDropZone` (large, dashed, icon, "Drop invoices here or browse", constraints line from `upload-limits`, paste-from-clipboard not included). Below: **Upload queue** table/list.
- **Queue row:** file icon by type, name, size, progress bar (real XHR progress) → "Saving…" → result chip: *Uploaded* (success) / *Possible duplicate* (warning, with link to the matching invoice) / *Rejected* (danger, API message) / *Failed – Try again*. A queued item can be removed before it starts. Invalid files (type/size/count) are listed immediately with the existing messages.
- **Batch summary** after the last file: "5 uploaded · 1 possible duplicate · 0 rejected" with **View in invoices** and **Open first invoice**. Newly stored invoices show a live processing chip that polls their job status (same `useInvoiceJob` poll) so the user sees *Queued → Processing → Processed* without leaving.
- **Rules kept:** concurrency and ordering in `use-upload-queue.ts`; checksum duplicate warning wording from the API; no client-side file reading beyond type/size.
- **States:** limits loading skeleton; limits error → retry; nothing uploaded yet: just the drop zone.

## S6. Invoice detail (`/invoices/:invoiceId`)
Two arrangements chosen by capability; **both use the same data hooks and components**.

### 6a. Workspace layout (default; users with `invoice.correct`)
- **Header band (sticky under the top bar):** breadcrumb (Invoices › INV-1042); title = invoice number (fallback file name); subtitle vendor · invoice date · total; **lifecycle stepper** (Uploaded → Processed → Reviewed → Approved → Paid) with the current step emphasised; right side: **one primary action** chosen by state (see table) + ⋯ menu (Download document, Retry/Process, Re-run validation, Reopen, Record payment, Adjust).
- **Status bar** (slim, replaces the processing card once `SUCCEEDED`): "Processed 14:03 · Live AI · 3 fields need review · 2 rule failures · 1 possible duplicate". Expands into the existing stage timeline and attempts (`ProcessingPanel`) when clicked, and stays expanded automatically while `QUEUED/PROCESSING/FAILED`.
- **Body ≥1280 px:** left **sticky document viewer** (height `calc(100vh − header)`, internal scroll, existing zoom/page controls, highlight layer); right scrollable data column. <1280: a segmented switch **Document | Data** (selection state preserved so clicking a field still jumps to the highlight).
- **Right column:** `AttentionList` first (see below), then the tabs *Fields · Line items · Validation · Duplicates · Payments · Activity · Confidence*, each with a count badge where meaningful (Validation = failed rules, Duplicates = pending). Fields tab keeps groups, confidence pill, source pin, inline edit with reason, correction history, validation marks.
- **AttentionSummary (changed 2026-12-23, replaces the AttentionList):** one line of counts built only from real data: failed validation rules (errors and warnings) and pending duplicate decisions, with "Open Validation" and "Open Duplicates". It never repeats an issue's text: every issue is written out once, in the Validation tab, which is the single source (readings flagged for review and missing mandatory values are reported there by rules R001 and M001-M005). Empty: "Nothing needs attention" (success tone). No synthetic scores. The Extracted fields tab shows no warnings; it has one "Mark as reviewed" button (docs/09) and, per field, who reviewed it and when.
- **Primary action by state** (all rules come from existing logic in `SubmitButton`, `DecisionActions`, `RecordPaymentButton`, `queueAction`):

| State | Primary | Secondary |
|---|---|---|
| `FAILED` (has document) | Retry processing | Download |
| `UPLOADED` | Process | – |
| Processed, not submitted, `invoice.submit` | Submit for approval | – |
| Submitted, `invoice.approve`, not blocked | Approve | Reject (destructive outline) |
| Approved, outstanding > 0, `payment.write` | Record payment | Reopen (`invoice.reopen`) |
| Approved & paid | – | Download |

  Disabled reasons: shown as an inline `Callout` above the tabs ("You submitted this invoice, so someone else must approve it") **and** as the button tooltip. Admin-override note kept.

### 6b. Decision layout (users with `invoice.approve` but not `invoice.correct`, i.e. Approver)
Summary card (vendor, number, dates, total, tax, currency, submitted by/at, validation chip, duplicate state, extraction provider) beside the document; Approve / Reject pair (same `ConfirmDialog`s, reason rules unchanged); read-only Fields and Validation tabs below; no processing internals unless failed. Same route, same API.

## S7. Review queue (`/reviews`)
- **Header:** "Review queue" + description "Longest waiting first."; queue switch as segmented control with counts (Waiting for approval · Needs review).
- **Table:** Invoice, Vendor, Total, Checks (validation chip + duplicate chip), Waiting (relative time since submit/created, red text >3 days **only if** policy is configured – otherwise neutral), Submitted by. **Row quick actions** (approver queue, when allowed): *Approve* and *Reject* open `ConfirmDialog` using `QueueRow.version`; blocked rows (invalid validation, own submission with segregation) show disabled buttons with tooltip reasons from the shared `approvalBlockers()` helper extracted from `DecisionActions`. After success: row removed, count badge decremented via query invalidation, toast with "Undo" **not** offered (approvals are audited, reopen requires `invoice.reopen`).
- **Preview:** "Preview" opens a right `Sheet` with the summary card from 6b and an "Open full invoice" link.
- **Empty:** "You're all caught up" with check icon. Search and page in URL (kept).

## S8. Vendors list (`/vendors`) and detail (`/vendors/:id`)
List: search (name/GSTIN/tax number), state segmented control (Active / Inactive / All), table (Name + email second line, GSTIN/Tax no., Currency, Invoices? **no** – counts are not in the list payload, so not shown; State chip), "Add vendor" (`vendor.write`). Filters move to the URL (G9). Detail: header with name, state chip, actions (Edit, Deactivate, Merge – existing permissions); summary card (tax ids, contacts, default currency); tabs *Invoices · Payments · History* (existing `/vendors/:id/invoices`, `/payments`, history component); merge dialog unchanged in behaviour with clearer wording of consequences.

## S9. Payments list (`/payments`)
Header + **Record payment**. FilterBar: search, vendor combobox, "More filters" (allocation, status, dates, sort moves into the table header and a "Sort" menu). Table: Payment no. (+ reference), Vendor, Date, Method, Amount (right), **Allocation** (progress bar `allocated / amount` + "unallocated" amount text), Status chip (Recorded/Void). Empty/err/loading as lists. URL-backed (kept).

## S10. Record payment (`/payments/new`)
Form template, two columns ≥1024: left sections *Payment* (vendor combobox, date, method, amount, currency) and *References* (reference, bank txn ref, notes); *Apply to invoices* (existing `AllocationEditor`). Right sticky **Summary** card: Amount, Allocated, Remaining (or Overpayment with explicit confirmation as today), invoices affected, primary "Record payment" button. Prefill from invoice (`RecordPaymentButton`) retained. Idempotency key behaviour untouched.

## S11. Payment detail (`/payments/:paymentId`)
Header: payment number, status chip, amount, vendor link, actions (Allocate more, Void with reason – permissions unchanged). Cards: *Details*, *Allocations* (table with Reverse action + reason dialog), *Bank matches* (link to statement/transaction), *Activity*. Money rendering via `formatMoney` only.

## S12. Reconciliation overview (`/reconciliation`)
Header + **Add transaction** and **Upload statement** (`bank.import`). A statement entered by hand carries a "Manual" chip and "Entered by hand since <date>". Statement cards/table: file name + account label, imported date, **progress bar** (matched / total rows), counts chips (To review, Exceptions, Money in), "Not matched yet" call-to-action "Find matches". Sorted newest first (existing). Empty: explainer + "Upload statement".

## S12a. Add bank transaction (`/reconciliation/add`, `bank.import`)
Form card "Transaction": account name, date, direction (Money out / Money in), amount, currency (organization default), description, reference, optional bank transaction id. Buttons: **Save transaction** (then a result with **Find matches**, **Add another**, **View statement**), **Save and add another** (keeps account, date, direction and currency), Cancel. A row that looks like one already recorded shows a warning with **Add as a separate transaction**. `?account=` pre-fills the account (used by the statement page's **Add transaction**). On a manual statement the row panel offers **Edit row** and **Delete row** until the row has a confirmed match.

## S13. Bank statement import (`/reconciliation/import`)
Wizard: **1 Upload** (`FileDropZone` configured for .csv ≤ 5 MB; account label) → **2 Map columns** (`MappingForm`, suggested mapping pre-filled, sample table highlights the selected column) → **3 Check rows** (parsed table, counts "N can be imported, M cannot", skipped rows with reasons) → **4 Import** → result with **Find matches**. Duplicate-file detection banner with link (existing `alreadyImportedStatementId`). Stepper shows completion; back navigation preserves state. Logic from `ImportPage` is kept (checked-key comparison guarantees the shown rows match the mapping being imported).

## S14. Statement review (`/reconciliation/:statementId`)
- **Header:** file name, account, last-run info, actions *Run matching again* and *Confirm all exact (N)* (existing confirm dialog).
- **Progress strip:** segmented bar Matched / Part matched / To review / Unmatched / Money in with counts; clicking a segment applies the `state` filter.
- **Master-detail:** table left (Date, Description + reference, Amount, State chip, **Best suggestion**: payment number · vendor · score bar · amount difference if any), right **TransactionPanel** pane (≥1280 px sticky; below that a right `Sheet`). Selected row highlighted; `↑/↓` moves selection, `Enter` focuses the first action; the panel is **no longer below the pagination**. Panel contents unchanged: matches (`MatchCard` with reasons ✓/–, amount-to-match, note, Confirm/Reject/Reverse with reasons), manual match form, record-payment-from-transaction form, history.
- **States:** no suggestions → "No suggestion" chip and manual match prominent; credit rows labelled "Money in – manual review".

## S15. Reports (`/reports`)
Landing: **report cards** (title from `GET /reports`, description from a client map keyed by `type`, "Open"). Opening a report (`?report=type`): header with back to cards, FilterBar from `report.filters`, totals strip (`StatCard`s per currency), table, **Download CSV / Excel** (`report.export`), pagination. All URL-backed. Reversed date range message retained.

## S16. Users (`/settings/users`)
Settings layout with a left sub-navigation (Users · Organization · Profile) at ≥1024. Table: avatar+name, email, role chip, status chip, last action menu (Edit, Deactivate via existing edit dialog's Active toggle). Search with page reset. "Add user" dialog (name, email, role, initial password) unchanged.

## S17. Organization (`/settings/organization`)
Same fields, grouped into cards with helper text: **Money & locale** (base currency, locale, decimal places, rounding tolerance), **Extraction & review** (confidence high/low with an inline mini legend showing High / Medium / Low zones; date tolerance), **Tax** (regime), **Controls** (segregation of duties, require line items). Sticky save bar appears when dirty ("Unsaved changes · Discard · Save settings"). Validation (Zod schema) unchanged.

## S18. Profile (`/settings/profile`)
Two cards: Profile (name, read-only email, role chip), Change password (current, new, confirm, rule checklist). Toasts on success.

## S19. Error and status screens
`ForbiddenPage` (403), `NotFoundPage` (404), `RouteErrorPage`: centred `StatusScreen` with icon, heading, one-sentence explanation, "Go to dashboard" and, for route errors, "Reload" plus request id/message in a collapsible detail. Navigation shell stays usable (existing inner error boundary kept).

## S20. Activity (proposed, `/activity`) – blocked on backend B1
Table of audit rows (time, user, action label, entity link, summary), filters (date, user, entity type, action), CSV export only if the backend exposes it. Not built unless B1 is approved.

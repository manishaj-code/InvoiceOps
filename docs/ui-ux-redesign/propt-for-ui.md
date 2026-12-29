# Google Stitch prompts for InvoiceOps

How to use: paste **Prompt 0** first to lock the design system and app shell. Then paste each screen prompt **one at a time** in the same Stitch project so screens stay consistent. If Stitch drifts on style, re-paste the token block from Prompt 0 at the top of the screen prompt.

Derived from: `06-page-wise-ui-specifications.md`, `05-design-system.md`, `04-proposed-application-structure.md`, `21-role-permission-matrix.md`, and the validation, duplicate, approval and reconciliation docs (13, 14, 16, 17).

Deliberately absent (matches the product; Stitch tends to invent these): "Forgot password", trend deltas on KPIs, bulk approve, an activity feed, vendor invoice counts.

---

## PROMPT 0: Design system and app shell (paste first)

```
Design "InvoiceOps", a desktop-first (1440px) B2B web app for accounts-payable teams: AI invoice extraction, human review, approval, payments and bank reconciliation. Style: "calm financial control" — trustworthy, dense but airy, light theme only. Think Stripe Dashboard / Linear clarity. No gradients, no illustrations beyond simple line icons, no decorative imagery.

DESIGN TOKENS
- Font: Inter. Base 14/20. Page title 24/32 semibold. Card title 16/24 semibold. Table header 12 medium muted. KPI value 28/34 semibold. All money, counts and dates use tabular numerals, right-aligned in tables.
- Colors: sidebar navy #0A1B3D (text #C9D4EA, active item = soft blue pill rgba(37,99,235,.22) with a 3px #60A5FA left accent). Canvas #F6F8FB. Cards white, 1px #E2E8F0 border, 12px radius, no heavy shadow. Primary #1D4ED8 (hover #1E40AF). Body text #0B1F44, secondary text #526077. Input border #CBD5E1, 8px radius, 36px height.
- Semantic (color is used ONLY for meaning, and every chip has icon + text, never color alone): Success #059669 on #ECFDF5; Warning #D97706 on #FFFBEB (text #B45309); Danger #DC2626 on #FEF2F2; Info/in-progress #2563EB on #EFF6FF; Neutral #64748B on #F1F5F9.
- Status chips: 24px high, pill, soft background, 14px lucide icon, 12px medium text.
- Buttons: one primary (blue) per region; secondary = white with border; destructive red reserved for Reject / Void / Reverse. Disabled buttons look 50% faded and show a tooltip stating why.
- Icons: lucide, stroke 1.75.

APP SHELL (appears on every screen except Login/Signup)
- Left sidebar 256px, collapsible to a 72px icon rail. Logo top. Groups (11px uppercase labels):
  WORKSPACE: Dashboard, Invoices, Review queue (with a numeric count badge)
  MONEY: Vendors, Payments, Reconciliation
  INSIGHTS: Reports
  ADMIN: Users, Organization
  Bottom block: organisation name + base currency, collapse toggle.
- Top bar 56px white: breadcrumbs on the left (detail pages show the entity name, e.g. Invoices › INV-1042). On the right: a search field showing the "Ctrl K" hint (opens a command palette), a primary "Upload invoices" button, a notification bell with a count badge, and an avatar menu (Profile, Sign out).
- Under the top bar, a slim amber "Environment strip" that is always visible when the data is demo or the AI is the demo adapter: "Demo data · Demo AI adapter — extracted values are simulated". It is not hidden to look better.
- Roles change what is visible. There are three: ADMIN, ACCOUNTANT, APPROVER. An Approver sees only Dashboard, Invoices, Review queue, Vendors and Reports. Hidden items are not rendered at all, and a group with no permitted items disappears.

SAMPLE DATA (use realistic, consistent data everywhere)
Vendors: Acme Industrial Supplies, Northwind Traders, Bluepeak Logistics, Sterling Office Co. Invoice numbers like INV-1042, currencies INR (₹) and USD ($) with correct grouping (₹1,24,500.00 and $12,450.00). Payment numbers PAY-0007. Dates DD MMM YYYY.

Generate only the shell with an empty content area for now, plus a collapsed-rail variant.
```

---

## PROMPT 1: Login and Sign up

```
Using the same design system, design two auth screens, "Login" and "Sign up", as a split layout.
Left 45%: navy brand panel with the InvoiceOps logo, headline "Invoices in, payments matched.", and three honest value lines with icons: "AI extraction with source highlighting", "Human review before approval", "Bank reconciliation with explained matches". Add no invented statistics. Right 55%: white panel with a centered 400px form.

LOGIN fields: Email, Password (show/hide toggle), a full-width primary "Sign in" button, and a link "Create an account". There is NO "Forgot password" link. Show these states as separate frames: default; submitting (spinner in the button, fields disabled); error (an inline red alert above the button, "Invalid email or password", password field cleared); network error ("Cannot reach the InvoiceOps API" with a Retry link).

SIGN UP has two labelled sections. "Your details": full name, email. "Your organisation": organisation name. Then password and confirm password, with a live rule checklist under the password (✓ at least N characters, ✓ passwords match). The primary button reads "Create account". The note "You become the Admin of this organisation" sits under the button. Error frames: email already in use (inline under the Email field), and too many attempts (rate limit message).
Below 1024px the brand panel collapses to a logo header.
```

---

## PROMPT 2: Dashboard

```
Design the Dashboard page inside the app shell.

HEADER: title "Dashboard". On the right a date-range control (segmented presets: Last 30 days · This month · Last quarter · This year · Custom) and a "Filters" popover button (vendor, approval status, payment status). Selected filters show as removable chips below the header.

ROW 1, "Needs your action": a row of compact clickable cards, each with an icon, a count and a label: Waiting for approval, Needs review, Possible duplicates, Reconciliation exceptions, Failed processing. A card with 0 shows a quiet green tick and "All clear". Each card is a link to a pre-filtered list. Show a card only if it is relevant to the role.

ROW 2, KPI grid of 5 stat cards (40px tinted icon tile, caption, 28px value, whole card clickable with a small arrow): Total invoices, Total amount (one line per currency: ₹ and $), Approved, Paid, Unpaid. No trend arrows or percentage deltas, because the API has no prior-period data.

ROW 3, a 2-column chart grid. Each chart card has a title, a one-line description, and a "Chart | Table" segmented toggle in the card header:
1. Monthly invoice volume (columns)
2. Monthly amount (area), with a currency selector segmented control
3. Invoice status distribution (donut with the total in the centre, legend with counts)
4. Paid vs outstanding (stacked bar: paid = green, outstanding = amber)
5. Amount by vendor (horizontal top bars, bars are clickable)
6. Reconciliation by state (bars using semantic colors)
Hover tooltips show the exact formatted figure.

ROW 4, "Recent invoices" table with 5 rows (Invoice, Vendor, Total, Stage chip, Added) and a "View all" link.
Footnote: "These figures include demo seed records."

ALSO DESIGN these state frames: (a) loading skeleton matching the grid; (b) FIRST-RUN state, with no invoices the KPI/chart/recent sections are replaced by a welcome card with a 3-step checklist (1 Upload an invoice → 2 Review the extracted data → 3 Approve and pay) and buttons, plus "Invite your team" for Admin only; (c) one chart card in an error state while the others still render; (d) the Approver variant, which shows only approval-relevant KPIs.
```

---

## PROMPT 3: Invoices list

```
Design the Invoices list page.

HEADER: "Invoices" with a count, primary "Upload invoices" button, secondary "Export" link.
STATUS TABS (segmented, with counts): All · Processing · Needs review · Extracted · Approved · Rejected · Failed.
FILTER BAR: search field (invoice number / vendor / file name), Vendor combobox, "More filters" popover (processing, review, approval and payment status, date range, amount range), removable active-filter chips and "Clear".
TABLE (52px rows): checkbox column (appears only on rows that can be retried), then:
- Invoice: number bold, file name as a second muted line, small "Possible duplicate" / "Demo" chips
- Vendor
- Dates: invoice date, with the due date on a second line (red text if overdue and unpaid)
- Total (right-aligned, tabular, currency symbol)
- Stage chip
- Payment chip
- Added (relative time)
- ⋯ row menu: Open, Download document, Retry processing
A "Columns" menu lets the user re-enable the hidden Processing / Review / Approval columns. Sortable headers with arrows. Pagination at the bottom.

BEHAVIOUR frames:
1. Selection toolbar slides in when failed rows are ticked: "2 selected · Retry 2 failed · Clear".
2. After a bulk retry, a dismissible result banner lists per-invoice failure messages.
3. A row whose stage is Queued/Processing shows a spinning info chip (the list live-refreshes every few seconds while any row is processing).
4. Empty state (no invoices at all): icon, "Upload your first invoice", button. Filtered-empty state: "No invoices match" + "Clear filters". Error state with a request ID. Skeleton loading rows.
5. Mobile (<768px): each row becomes a card (number + vendor, total, stage chip, due date).
```

---

## PROMPT 4: Upload invoices

```
Design the "Upload invoices" page (single column, max-width 900px).
Card 1: a large dashed drop zone with a file icon, "Drop invoices here or browse", and a constraints line "PDF, JPG, PNG · up to 10 MB each · up to 20 files".
Card 2: "Upload queue", one row per file with: file-type icon, name, size, a progress bar, and a result chip.
Row states to show together in one list:
- Waiting (with a remove ✕)
- Uploading 64% (progress bar)
- Saving…
- Uploaded (green), then a live processing chip that moves Queued → Processing → Processed without leaving the page
- Possible duplicate (amber: "Identical file already uploaded" + a link to the matching invoice)
- Rejected (red, with the API reason, e.g. "File type not supported")
- Failed with a "Try again" button
Invalid files are listed immediately with a clear message (wrong type / too large / too many).
After the last file, a batch summary bar: "5 uploaded · 1 possible duplicate · 1 rejected" with buttons "View in invoices" and "Open first invoice".
Also frames for: the limits still loading (skeleton), a limits load error with Retry, and the Approver role, who has no access (a 403 status screen).
```

---

## PROMPT 5: Invoice detail, accountant workspace (the most important screen)

Tip: generate the frames in order rather than all at once.

```
Design the Invoice detail page, the main working screen, in "workspace" layout for Accountant/Admin.

STICKY HEADER BAND under the top bar: breadcrumb (Invoices › INV-1042), title "INV-1042", subtitle "Acme Industrial Supplies · 12 Nov 2026 · ₹1,24,500.00". A 5-step LIFECYCLE STEPPER: Uploaded → Processed → Reviewed → Approved → Paid, with the current step emphasised. A rejected invoice shows the Approved step in red labelled "Rejected". On the right sit ONE primary action chosen by state, plus a ⋯ menu (Download document, Retry processing, Re-run validation, Reopen, Record payment, Adjust).
Primary action by state: Failed → "Retry processing"; Uploaded → "Process"; Processed and not submitted → "Submit for approval"; Submitted and viewer may approve → "Approve" + outlined red "Reject"; Approved with an outstanding balance → "Record payment"; Paid → none.

STATUS BAR (slim): "Processed 14:03 · Live AI · 3 fields need review · 2 rule failures · 1 possible duplicate". It expands into a stage timeline (Stage file → Start OCR → Poll OCR → Normalize → Save → Cleanup) with attempts, and stays expanded while Queued, Processing or Failed.

BODY, two columns:
LEFT (sticky, full height): the DOCUMENT VIEWER with a page navigator, zoom controls and yellow highlight boxes over the source of the selected field.
RIGHT (scrolls):
1. ATTENTION LIST: ordered issues (low-confidence field, failed validation rule, pending duplicate decision, missing mandatory field). Each has an icon, text and a "Go to" link that selects the field and scrolls the viewer to its highlight. Footer: "Next issue ↓". Empty state: green "Nothing needs attention".
2. Disabled-reason callout when the primary action is blocked, e.g. "You submitted this invoice, so someone else must approve it".
3. TABS with count badges: Fields · Line items · Validation (failed count) · Duplicates (pending count) · Payments · Activity · Confidence.
 - Fields: grouped (Vendor, Invoice, Amounts, Tax). Each row has a label, value, a confidence pill (High green / Medium amber / Low red / Not available grey), a small "source pin" icon that jumps to the highlight, a source badge (Textract/Bedrock/Manual), and click-to-edit that asks for a reason. A "history" link shows correction history. Validation marks appear inline.
 - Line items: editable table (description, qty, unit price, discount, line total, tax) with a totals footer.
 - Validation: list of rules with code, severity (error/warning/info/skipped), expected vs actual values, and the overall status chip (Valid/Warning/Invalid/Needs review). Invalid blocks approval and says so.
 - Duplicates: side-by-side comparison of this invoice and the matched one (key fields + document), match reasons with similarity score, and decision buttons "Not a duplicate" / "Confirm duplicate".
 - Payments: allocations to this invoice, paid / outstanding amounts, Record payment.
 - Activity: timeline of submissions, approvals, corrections and comments with actor and time.
Frames to produce: (1) normal Processed state; (2) Processing state with the timeline expanded; (3) Failed state with the error and Retry; (4) Approved and unpaid; (5) Under 1280px, a "Document | Data" segmented switch instead of two columns; (6) a stale-write conflict notice, "This invoice was changed by someone else — Reload".
```

---

## PROMPT 6: Invoice detail, approver decision layout

```
Design the Invoice detail page for the APPROVER role, who can approve or reject but cannot edit.
Layout: left, the document viewer. Right, a "Decision summary" card showing vendor, invoice number, dates, total, tax, currency, submitted by and when, a validation chip, duplicate state, and extraction provider (Live AI / Demo AI).
Below the summary: read-only Fields and Validation tabs. No processing internals unless processing failed.
Action area: an "Approve" primary button and a "Reject" destructive-outline button. Show the dialogs:
- Approve dialog "Approve INV-1042?" with an optional comment.
- Reject dialog "Reject INV-1042?" where a comment is REQUIRED and the confirm button stays disabled until it is filled.
Show the blocked variants with a callout and a tooltip: validation INVALID ("Approval is blocked until the failed rules are fixed"), pending exact-duplicate decision, and "You submitted this invoice, so someone else must approve it" (the Admin variant adds an "Override will be audited" note).
Also show a post-decision notice: "Approved by Priya S. on 18 Dec 2026".
```

---

## PROMPT 7: Review queue

```
Design the Review queue page.
Header "Review queue", description "Longest waiting first." A segmented switch with counts: "Waiting for approval (7)" · "Needs review (3)".
Table columns: Invoice, Vendor, Total, Checks (a validation chip plus a duplicate chip), Waiting (relative time), Submitted by, and a Preview button with row actions.
Approver queue rows have quick "Approve" and "Reject" buttons. Both open a confirm dialog that names the invoice, and Reject requires a comment. Rows that are blocked (invalid validation, or the viewer's own submission) show disabled buttons with a tooltip giving the reason. There is NO bulk approve, because each decision is a single audited action.
"Preview" opens a right-hand 480px sheet with the decision summary card and an "Open full invoice" link.
After a decision the row disappears and the sidebar count badge decrements. Show a success toast with no Undo.
Empty state: green check, "You're all caught up". Also a loading skeleton and an error state.
```

---

## PROMPT 8: Vendors list and detail

```
Design two screens.
VENDORS LIST: header "Vendors" + primary "Add vendor" (hidden for Approver). Search (name / GSTIN / tax number), a segmented State filter (Active / Inactive / All). Table: Name (with email on a second line), GSTIN / Tax no., Default currency, State chip. There are no invoice counts, because the list API does not provide them. Row click opens the detail. Empty and filtered-empty states.
"Add / Edit vendor" dialog (640px): name, email, GSTIN with inline validation, tax number, default currency, address, contacts.
VENDOR DETAIL: header with the name, a state chip, and actions Edit, Deactivate and Merge (Merge and Deactivate are Admin only). A summary card (tax IDs, contacts, default currency). Tabs: Invoices · Payments · History.
MERGE dialog: pick the vendor to merge into, with a plain-language warning of the consequences ("All invoices and payments of 'Acme Ind.' move to 'Acme Industrial Supplies'. The source vendor is deactivated. This is audited."), and a required confirmation.
The Deactivate confirm dialog should also appear.
```

---

## PROMPT 9: Payments (list, record, detail)

```
Design three screens.
1) PAYMENTS LIST: header + primary "Record payment". Filter bar: search, vendor combobox, "More filters" (allocation state, status, dates). Table: Payment no. (reference on a second line), Vendor, Date, Method, Amount (right-aligned), Allocation (a progress bar of allocated / amount, with the unallocated amount as text), Status chip (Recorded / Void).
2) RECORD PAYMENT (form, 2 columns): left cards "Payment" (vendor combobox, date, method [Bank transfer / Cheque / Card / Cash / Other], amount, currency) and "References" (reference, bank transaction ref, notes), then "Apply to invoices", an allocation editor listing the vendor's approved unpaid invoices, each with an outstanding amount and an editable allocate-amount field plus an "Allocate full" shortcut. Right sticky Summary card: Amount, Allocated, Remaining; if allocated is more than the invoice outstanding, show an explicit OVERPAYMENT warning needing a confirm checkbox. Primary "Record payment" button. Support the prefilled state arriving from an invoice's "Record payment" button.
3) PAYMENT DETAIL: header with the payment number, a status chip, the amount, a vendor link, and actions "Allocate more" and "Void" (Void needs a reason dialog). Cards: Details, Allocations (table with a Reverse action and reason dialog), Bank matches (linking to the statement/transaction), Activity.
Accountant can void or reverse only their own payment on the same day. Show the disabled state with a tooltip for the rest.
```

---

## PROMPT 10: Reconciliation overview and bank import wizard

```
Design two screens.
1) RECONCILIATION OVERVIEW: header + primary "Upload statement". A list of statement cards sorted newest first. Each shows file name, account label, import date, a progress bar (matched / total rows), count chips (To review, Exceptions, Money in), and a "Find matches" button if matching has not run. Empty state with an explainer and "Upload statement".
2) BANK STATEMENT IMPORT WIZARD with a 4-step stepper (Upload → Map columns → Check rows → Import):
- Step 1: CSV drop zone (CSV only, up to 5 MB, up to 10,000 rows) and an account label field. A banner if the same file was already imported, with a link to that statement.
- Step 2: column mapping form (date, description, reference, debit, credit or single amount, external transaction ID, date format, and an "amount sign meaning" choice: negative is debit / positive is debit). The suggested mapping is pre-filled and the sample table highlights the selected column.
- Step 3: parsed rows table, with counts "412 can be imported, 3 cannot", and skipped rows listed with reasons (e.g. "Unreadable date", "Duplicate of an already imported row").
- Step 4: result summary with a "Find matches" primary button.
Back navigation keeps state. Stepper shows completed steps with checks.
```

---

## PROMPT 11: Statement review (master-detail)

```
Design the Statement review screen, a master-detail workspace.
HEADER: file name, account, last matching run info; actions "Run matching again" and "Confirm all exact (N)" (opens a confirm dialog that says it confirms only exact suggested amounts, skips rows that changed, and is audited per match).
PROGRESS STRIP: a segmented bar with counts, Matched / Part matched / To review / Unmatched / Money in, where clicking a segment filters the table.
LEFT, TABLE: Date, Description (with the reference below), Amount (negative = money out, shown red-neutral with a minus sign; positive = money in), State chip (Unmatched / Suggested / Partly matched / Matched), and "Best suggestion" (payment number · vendor · small score bar · amount difference if any). The selected row is highlighted. ↑/↓ moves selection.
RIGHT, STICKY TRANSACTION PANEL (below 1280px it becomes a right sheet):
- Transaction details
- Match cards, up to 3. Each shows the class chip (Exact / Probable / Partial / Amount mismatch / Possible duplicate payment), a score, and a reasons checklist (✓ payment reference found in bank text, ✓ exact amount, – vendor name not found, ✓ date within ±3 days). Include an editable "amount to match" (for partial matches), a note field, and buttons Confirm / Reject (reason required) / Reverse (for a confirmed match, reason required).
- "Match manually" form (pick payment, amount).
- "Record payment from this transaction" form.
- History list.
Variants: a no-suggestion row ("No suggestion" chip, manual match prominent); a money-in row labelled "Money in – manual review"; a possible-duplicate-payment warning.
```

---

## PROMPT 12: Reports

```
Design the Reports section.
LANDING: a grid of 10 report cards, each with a title, a one-line description and "Open": Invoice summary, Vendor summary, Outstanding invoices, Paid invoices, Unpaid invoices, Duplicate invoices, Tax summary, Payment summary, Reconciliation summary, Unmatched transactions.
REPORT VIEW: back link to the cards, title, a filter bar built from the report's own filters (date range, vendor, status, payment status, amount), a totals strip of stat cards (one per currency), the data table, pagination, and "Download CSV" / "Download Excel" buttons. Show an inline error when the date range is reversed.
Approver variant: only the invoice, duplicate and tax reports appear, with payment amounts omitted.
Include loading, empty ("No rows match these filters") and error states.
```

---

## PROMPT 13: Settings (Users, Organization, Profile) and status screens

```
Design the Settings area with a left sub-navigation (Users · Organization · Profile), max width 768px for forms.
USERS (Admin): search, "Add user" button, table with avatar + name, email, role chip (Admin / Accountant / Approver), status chip, and a row menu (Edit, Deactivate). "Add user" dialog: name, email, role select, initial password. Edit dialog includes an Active toggle.
ORGANIZATION (Admin): grouped cards with helper text under each field.
- "Money & locale": base currency, locale, decimal places, rounding tolerance ("the largest difference treated as rounding")
- "Extraction & review": confidence high and low thresholds with a mini legend showing the High / Medium / Low zones, and a date tolerance in days
- "Tax": regime (e.g. India GST)
- "Controls": toggles for "Segregation of duties (approver ≠ submitter)" and "Require line items"
A sticky save bar appears when the form is dirty: "Unsaved changes · Discard · Save settings".
PROFILE: a card with name, read-only email and a role chip. A second card, "Change password" (current, new, confirm, live rule checklist). Success toasts.
STATUS SCREENS: 403 Forbidden, 404 Not found, and a route error page with a collapsible technical detail and a request ID. Each has a centred icon, heading, one sentence and a "Go to dashboard" button, and the sidebar stays usable.
```

---

## PROMPT 14: Global overlays (optional)

```
Design the global overlays: (1) Command palette (Ctrl K) with sections "Go to", "Actions" (Upload invoices, Record payment, Import bank statement; only the ones the role may use), and "Invoices" / "Vendors" search results, with keyboard hints, a minimum of 2 characters, and a loading state. (2) Notification bell dropdown that shows only actionable counts with links: "7 invoices waiting for approval", "3 need review". There is no invented feed. (3) Avatar menu. (4) Toast examples (success: "Payment PAY-0007 recorded"; error stays longer). (5) Keyboard shortcut help (g d, g i, g r, u, ?).
```

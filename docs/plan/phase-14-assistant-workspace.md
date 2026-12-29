# Phase 14 - AI Assistant workspace (sessions 14A-14H)

**STATUS: approved 2026-12-23; 14A to 14H implemented.** Source requirement: `Ai_assistant_prompt.md` (repo root). This phase extends the assistant of Phases 11 and 13 (`docs/33-ai-assistant.md`); it does not replace it.

## Audit (2026-12-23)
Checked: `npm run build` passes; assistant unit tests pass (backend 137 of 137, frontend 72 of 72). The requirement's 54 example questions were run through the rule-based reader (`AWS_LIVE=no`): 21 get a relevant card (some only in part), 7 get a clarification, 21 are unsupported and 5 get a misleading answer. Not run in this audit: integration tests, Playwright, a browser walkthrough, live Bedrock. In live mode the model chooses from the same intent list, so the missing capabilities are missing there too.

### Already implemented (reuse)
- Upload of invoices and one CSV statement through the normal pipeline, in both AWS modes, with the mode stated on screen.
- Cards: upload status, invoices, why review, duplicates, statement summary, bank rows, five KPI figures, definitions, clarification.
- Confirmed actions: submit, approve, run matching, confirm, confirm all exact, reject, record payment, allocate. Signed token, stale-state check, role and segregation checks, audit rows.
- Excel export, document preview for the current upload, per-tab history.

### Misleading answers (fix first)
| Question | What happens now |
|---|---|
| "How many invoices are rejected / approved / pending approval?" (3) | Total count of invoices; the status is ignored |
| "Show all invoices from Acme ..." | Current upload; the vendor is ignored |
| "Show invoices uploaded this month" | Current upload; the period is ignored |

Also: "Show outstanding invoices in INR only" ignores the currency (figures stay per currency, so no wrong total).

### Partial or missing
| Requirement section | Partial | Missing |
|---|---|---|
| 3 Upload | Results as status and invoice cards; full fields only in a preview sheet | Full extraction card in the chat; adding files to a started conversation |
| 4 Invoice questions | Named invoice number gives a summary card | Single-fact answers (amount, tax, vendor, due date, payment, approver); search by vendor, status, amount, date; detail and document for any stored invoice |
| 5 Bank and payments | Statement summary, first 10 open rows | Transaction table with paging and filters; matches for an invoice; outgoing total; partially paid; same reference; reconciliation history |
| 6 KPIs | Match rate, overdue, outstanding, top vendors, invoice totals | Counts by status, paid total, pending reconciliation amount, monthly volume and trends, spend by vendor, period comparison, currency filter, supporting records on every figure |
| 7 Approval | Complete | Pending-approval list as a question |
| 8 Reconciliation | Suggested match confirm and reject, record, allocate | Side-by-side comparison, manual match, unmatch, split across invoices, overpayment handling in chat |
| 9 Context | KPI follow-ups only | "it", "this invoice", "that payment", "same vendor" |
| 10 UI | Two panels, drop zone, cards | Full-height workspace, multi-line input with attach button, context panel, copy, retry |

## Rules for all sessions
No schema change, no new dependency, no change to authorization or financial rules; stop and ask if one appears necessary. Existing services only for writes. The model chooses an intent and parameters; it never writes amounts or answers. History stays in the browser. CSV statements only. Contracts (`00-conventions-and-contracts.md` section 15) are updated in the session that changes them. Every session: tests for both modes, build, docs/33, tracker.

A filter or qualifier the reader recognises but cannot apply must produce a clarification, never an answer without it.

## Business definitions (confirmed by the user, 2026-12-23, in 14D)
- Expenses: invoice totals by invoice date, rejected excluded, approved and unapproved shown apart.
- Paid: recorded, non-void payment allocations by payment date.
- Pending reconciliation: unmatched amount of outgoing bank rows.
- Percentage reconciled: the existing match rate (docs/33); the card says it counts bank debits, not invoices.

## Sessions
Paths are under `apps/backend/src/assistant/` and `apps/frontend/src/features/assistant/`.

### 14A Invoice search, status filters and conversation context
New `search/` (query over the existing invoice list filters), intents `find_invoices` and status, vendor, amount, date and currency parameters; `chat/intents.ts`, `interpreter/*`, `dto/chat.dto.ts` (selected invoice, transaction and vendor ids, validated against the organization); paged list card. Fixes the misleading answers first. Acceptance: the five misleading questions answer correctly or ask; "it" follows the last invoice; two matches ask which one.

As built (contracts 15e): context takes `selectedInvoiceIds` and `search`; no vendor id is needed ("the same vendor" is resolved on the server from the last search or selected invoice). The selected bank transaction id moved to 14C, its first user.

### 14B Invoice detail card
Intent `invoice_detail` with an `aspect` parameter; card with all extracted fields, lines, confidence, validation, duplicates, approval history, payments, allocations, outstanding, reconciliation and document preview for any stored invoice.

As built (contracts 15f): one card with the answering sentence first and collapsible sections; payments and bank matches follow the capabilities of their own screens; the document opens in the existing preview sheet.

Also: the ship-to address is not extracted today (only Bill To details and the shipping charge). Add it in both pipelines, with the field key added to contracts section 8, and show it only when the document has it.

### 14C Bank and payment questions
Add the selected transaction id to the chat context (moved from 14A), so "that payment" resolves; filters on bank rows currently get a clarification. Intents and cards for transaction search (filters, paging), outgoing total, matches for an invoice, unmatched rows, partially paid invoices, payment references and reconciliation history.

As built (contracts 15g): the context takes a list, `selectedTransactionIds`, so several candidates ask which one, like invoices. Partially paid invoices were already answered by the 14A search. Code in `assistant/bank/`.

### 14D KPIs
Extend `kpi/`: the missing figures, period comparison, monthly series, currency filter, supporting records. All deterministic, per currency; zero, unavailable and no records kept distinct.

As built (contracts 15h): counts by status stay with the 14A search. A comparison covers expenses or payments, not balances.

### 14E Reconciliation actions
Extend `recon/` and `actions/`: comparison card, manual match, unmatch (existing reverse service), allocation across several invoices, overpayment warning. Each behind a confirmation token.

As built (contracts 15i): the chat proposes every amount; typed amounts get a question. Overpayments are warned about and left unallocated (no overpayment credit from the chat). Code in `assistant/recon/`.

### 14F Upload inside the conversation
Attach or drop files at any time; progress and extraction result appear as turns; duplicate and failed imports explained.

As built (contracts 15): adding files calls the same run route and the browser merges the result; the one server change is that a statement may come alone. The run messages moved from the Documents panel into the conversation. The attach button listed under 14G is done here.

### 14G Workspace UI
Full-height layout, multi-line input (Enter sends, Shift+Enter new line), attach button, context panel for the selected record, copy answer, retry, responsive and keyboard support.

As built (docs/33 "Workspace"): frontend only, no contract change. Full height applies from 1024 x 640 px; the context panel sits above Documents and is built from the cards already in the chat.

### 14H Acceptance
Requirement section 15 (A-H) mapped to tests; all 54 questions as a fixture test; full integration and e2e in both modes; lint and type check; docs/33, docs/23, README; demo script.

As built: the fixture holds every example question of the requirement (sections 4 to 9, more than 54) and runs in both modes; bare follow-ups were fixed (contracts 15e). Section 15 is mapped in docs/23, the demo script is in docs/27. README already described the features and was not changed.

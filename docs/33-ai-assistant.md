# 33 - AI Assistant (upload, extract, propose reconciliation, download Excel)

Status: implemented in Phase 11 (sessions 11A backend, 11B frontend, 11C hardening and documentation). Plan and decisions: `docs/plan/phase-11-ai-assistant.md`. Exact API contract: `docs/plan/00-conventions-and-contracts.md` section 15.

## Purpose
One screen (`/assistant`, sidebar "AI Assistant") where a user drops invoices (PDF, JPG, PNG) and optionally one bank statement CSV. The assistant stores and extracts the invoices through the normal pipeline, proposes which bank debit paid which invoice, and offers one Excel file with every extracted detail. It is a guided workflow, not a free-text chat: it answers only with what the pipeline produced.

Decisions made by the user (2026-12-22):
- Statements: CSV only for now. PDF, image and Excel statements are refused with a clear message.
- Reconciliation is **propose only**. The assistant never confirms a match, records a payment or changes an invoice status. People confirm in Reconciliation.
- Without a statement it says "Bank statement file missing, so you need to do reconciliation manually at your end." and still gives the Excel file of extracted details.

## Data flow
1. `POST /api/assistant/runs` (multipart `files[]` + optional `statement`). Invoices go through `InvoiceUploadService` (same validation, storage, duplicate flag, job queue and audit rows as `/invoices/upload`); one bad file never blocks the others. The statement goes through `StatementImportService`: the suggested column mapping is used only when it is complete and every row reads without error; otherwise nothing is imported (`NEEDS_MAPPING`, use the Reconciliation import wizard). A file already imported is reused (`ALREADY_IMPORTED`). Audit `assistant.run`.
2. The existing worker extracts each invoice (AWS or local pipeline; the assistant does not care which).
3. `GET /api/assistant/results?invoiceIds=..&statementId=..` is polled every 3 seconds until every invoice has succeeded or failed. It returns the extracted details and the proposal, computed on each call from the stored data.
4. `GET /api/assistant/export?...` returns the workbook. Audit `assistant.export`.
The server keeps no run record and there is no new table: the browser keeps the invoice and statement ids (session storage, so a refresh keeps the run) and sends them back. Every id is checked against the organization in the token; an id of another organization answers 404. The saved run is stored under a key made from the organization and user ids (`invoiceops.assistant.run.<organizationId>.<userId>`), so a different user or organization signing in on the same tab never sees it. A run saved by the first version, under one shared key, is deleted on load.

## Proposal rules (`apps/backend/src/assistant/proposal/propose.ts`)
Reuses the scoring of the reconciliation engine (docs/16) with the invoice standing in for a payment. Only outgoing bank rows not already fully matched are candidates; currencies must be equal.
- **Exact match:** exact amount and the invoice number appears in the bank text.
- **Probable:** exact amount and the vendor name appears, or the date is within the organization's tolerance, or the score is at least 60.
- **Partial / amount differs:** the invoice number appears but the amount does not equal the invoice total (debit smaller / otherwise).
- **No match:** anything else, including an invoice without a total or currency (the reason is shown).
**Already matched:** an invoice with a confirmed bank match is shown as "Already matched" with that debit and its date (`proposal.confirmed`), never "No match found". A fully paid one takes no other debit; a partly paid one can still be proposed an open debit. The Excel file counts these separately, and the Bank debits sheet names every invoice of a combined debit.

Each debit goes to one invoice. When another pair ties on class and score, both are flagged ambiguous and an exact match is lowered to probable. The date compared is whichever of invoice date and due date is closer to the debit.

## The Excel file
Sheets: Summary, Invoices, All fields (every extracted field with its value, text on the document, confidence, review flag, source and page), Line items, Validation issues, Reconciliation (the missing-statement message when there is no statement) and, with a statement, Bank debits. Money is written as a decimal string like the reports; text that could be read as a formula is neutralised. Failed invoices appear in Invoices with the reason.

## Roles
Upload and limits: `invoice.upload` (Admin, Accountant). A statement needs `bank.import`, and reading statement data needs `recon.manage` (same roles). Export: `report.export`. The Approver cannot start a run and sees no menu entry.

## Configuration and limits
| Setting | Default | Where |
|---|---|---|
| `ASSISTANT_MAX_INVOICES` | 20 (1-50) | `.env`; invoices per upload, enforced by the API with a clear message |
| `MAX_UPLOAD_MB` | 10 | existing; size of each invoice |
| statement size | 5 MB | fixed, shared with the Reconciliation import |
Hard ceiling 50 invoices in code (`ASSISTANT_HARD_MAX_INVOICES`). A chat holds at most that many invoices over all its uploads (`maxChatInvoices`); the screen refuses more before sending. The screen reads all limits from `GET /api/assistant/limits`, so it never repeats a number. Uploads share the per-user rate limit of invoice upload (20 requests a minute).

## Errors
Per file: the same codes and messages as invoice upload. Statement: `NOT_PROVIDED`, `IMPORTED`, `ALREADY_IMPORTED`, `NEEDS_MAPPING`, `REJECTED` (with a message). More invoices than the limit: 400 `VALIDATION_FAILED` before anything is stored. Role or organization problems: 403 / 404 in the standard envelope. A failed extraction shows the job's user-facing message.

## Workspace (Phase 14G)
- **Full height:** on a window at least 1024 px wide and 640 px high the page does not scroll; the left column and the conversation history scroll inside themselves and the message box stays in view. Smaller windows stack the panels and scroll the page. The page asks for this with `data-workspace`; `AppLayout` and the `workspace:` CSS variant (`index.css`) do the rest.
- **Message box:** several lines; Enter sends, Shift+Enter adds a line, Enter used by an input method does not send. Line breaks stay visible in the chat and are sent to the server as spaces.
- **Selected in this chat:** a collapsed line above the quick questions with the invoices and bank rows the next "it" or "that payment" would mean, at most three listed, with links, and the bank statement of the chat.
- **Copy:** each answer can be copied as plain text, with amounts as currency code and decimal value and links to the records.
- **Try again:** a question that failed for a passing reason (network, timeout, rate limit, server error) is replaced by the new attempt; a refusal (other 4xx) offers no retry. If the progress of an upload cannot be loaded, **Load progress again** reloads it.

## Invoice workflow panel
**Start Run** opens a side panel to choose the files. The current run and chat are replaced only after the new upload succeeds; earlier invoices stay in InvoiceOps. Below it, five steps follow **the current run** (not the whole organization). The first unfinished step reads "In progress", later ones "Pending".

| Step | Figure | View details |
|---|---|---|
| Upload Invoice | invoices uploaded | the files of the run (status, Preview, Remove from chat) |
| Extraction | extracted and errors, or progress while reading | the run's invoices, or its failed ones |
| Review & Approval | waiting for review, rejected | the run's invoices needing review |
| Record Payment | approved and not fully paid | the run's unpaid invoices |
| Reconciliation | bank rows of the run's statement still to match | the statement summary |

Figures come from `GET /api/assistant/results` and `GET /api/reconciliation/:id` (no new endpoint). Rejecting is done on the invoice page (**Review** in the table).

## Chat and documents (Phase 13A)
The screen has two panels. On the left, the **invoice workflow** (below); upload and the files of the run open in a side panel. On the right, the conversation: the results of the upload, questions and answers as cards, quick questions, and **Clear chat**. Listed invoices are a table (number, vendor, amount, invoice date, status and payment, Review, and Submit or Approve where the server allows).

- **Questions it answers today:** the status of the uploaded files, the Excel download, the invoice cards, why an invoice needs review, possible duplicates, submit and approve (below), and fixed definitions (paid versus reconciled, match rate, overdue, proposed versus confirmed), and the figures below. Anything else is answered with the list of what it can do. It never invents an answer. Bank statement rows, their actions and the figures are described below.
- **Invoice search, context and paging** (Phase 14A) are described below.
- **Both AWS modes.** With `AWS_LIVE=yes` a language model reads the question and chooses one of the offered intents; with `AWS_LIVE=no` (and in demo mode) a built-in rule-based reader does, with no AWS call and no credentials. The screen states which one is in use. Answers, cards, permissions and definitions are identical: the model only chooses an intent, it never writes an answer, an amount or an explanation, and it never writes to the database. If the model cannot be reached, the rules answer and the screen says so.
- **What the model is sent:** the question, the last six turns, scope labels such as "2 invoices in the current upload", and the list of intents. Never file names, ids, document text, bank text or amounts.
- **Difference between the modes:** the rules understand a fixed list of phrasings (the suggested questions and close variants); the model also handles free wording. Extraction quality differs as described in docs/31 and docs/32.
- **Chat history** lives in the browser tab only (`sessionStorage`, one key per organization and user), at most 40 turns. Clear chat removes it. It never deletes an invoice, a payment or an audit record. **Remove from chat** takes a file out of what this tab shows and sends; the record stays in InvoiceOps.
- **Adding files to a chat (14F):** attach (paperclip) or drop files on the conversation at any time, check the list, then **Add to chat**. They go through the same `POST /assistant/runs`; the browser adds the returned ids to the chat. A chat holds one bank statement: a second one is refused with the reason until the first is removed from the chat, and a statement that was not imported can be replaced.
- **Uploads are turns (14F):** every upload appears in the conversation with its progress, then per invoice the values, why it needs checking, all extracted fields with confidence, lines, **View document** and, when a duplicate is open, **Compare duplicates**. A file identical to one uploaded before is stored again, said to be a duplicate and flagged; a statement that could not be imported says why and, for unclear columns, links to Reconciliation. Progress and results are read live, so the tab stores only what was sent. After Clear chat the files of the chat are still shown at the top. Download Excel and the reconciliation buttons appear once, on the newest upload with invoices, and cover the whole chat.

## Figures (Phase 13D)
- Ask for the **match rate**, **overdue** invoices, the **outstanding** balance, **top vendors** or **invoice totals**. Narrow by period ("this month", "March 2026", "last 90 days"), by vendor ("for Acme"; not for the match rate or top vendors) or to the files of this chat ("on these invoices").
- Follow-ups such as "and last month?" or "what about Globex?" build on the last figure. The bar above the conversation shows its period and scope.
- Every card states the scope, period, what the period applies to, the definition, when the records were read and where to check them. Amounts are per currency and never converted or added across currencies.
- Read-only: the figures are computed by the server with the same settlement rules as the reports (contracts 15d). The language model only picks the figure and its filters.
- **Limits:** dates are UTC days; a balance is always today's (no historical "as of last month"); bank fees cannot be told apart from payments, so they stay in the match rate; weeks, date ranges and financial years are not supported; the rule-based reader takes a vendor name after words such as "for", "from" or "owe".

## More figures (Phase 14D)
- Ask for the **total paid**, the **amount pending reconciliation**, **expenses by vendor**, **monthly invoice volume**, **monthly payment trends**, or a **comparison** of two periods ("this month with last month", "November and December"; expenses, or payments when you say so). "What percentage is reconciled?" gives the match rate, which counts bank rows, not invoices.
- Every figure can be narrowed by **currency** ("in INR"); "and in USD?" continues the last figure.
- **Meanings:** expenses are invoice totals by invoice date, rejected and void left out, approved shown apart from not yet approved. Paid is recorded payments applied to invoices, by payment date. Pending reconciliation is the unmatched part of money-out bank rows.
- Every card lists the first 10 records behind it (invoices, payments or bank rows) with links. A real zero is shown as 0.00; "no records" and "no bank statement imported" are said as such.
- **Limits:** a monthly view without a period covers the last 12 months; a comparison lists the records of the later period only; percentages are of each currency's total; balances cannot be compared between periods; a figure that would read more rows than a report allows asks you to narrow it (contracts 15h).

## Invoice search and context (Phase 14A)
- Ask for invoices by **state** (pending approval, approved, rejected, needs review, failed, processing), **payment** (paid, partly paid, unpaid, overdue), **vendor**, **amount** ("greater than ₹50,000", "between 500 and 1,000"), **currency**, or **date** ("uploaded this month", "dated December 2026", "due this month"). Searches cover the whole organization unless you say "these invoices".
- The card shows the number of matches, the value per currency of all of them, the filters applied, and 10 per page with **Next page** (or type "next page"). "Only the approved ones" or "and in INR" narrows the last search.
- **It / this invoice** means the invoice the last answer named; if it named several, the assistant asks which. **The same vendor** means the vendor of the last search or selected invoice. A number that matches several invoices lists them and asks.
- A filter that cannot be applied gets a question back, never an answer that ignores it (contracts 15e).
- Figures can be narrowed by currency (below); filtering a figure by amount or state gets a question back.

## One invoice (Phase 14B)
- Ask about any invoice of your organization by number or file name, or about "it": amount, tax, vendor, due date, state, payment, approver, outstanding amount, bank match, line items or ship-to address. "Show invoice INV-1" gives the whole card.
- The card starts with a one-sentence answer, then the invoice with its actions, **View document**, the main figures and sections for extracted fields (with confidence), line items, validation issues, possible duplicates, approval history, payments and adjustments, and bank matches. The section you asked about is open.
- Payments and bank matches are shown only to roles that may see them on their own screens. A value that was not read is reported as not read.
- **Limits:** the question is read by fixed English wording; one thing per question picks the sentence (the card still shows everything); the ship-to address needs its own label on the document and is not filled for invoices extracted earlier.

## Bank transactions and payments (Phase 14C)
- Ask to list, count or total bank rows: by matching state (unmatched, suggested, partly matched, matched), direction (money out or in), amount, currency, transaction date, reference, or words in the description ("transactions to Acme"). Searches cover every statement unless you say "the uploaded statement". "Next page", "only incoming" or "and last month?" continue the last search.
- The card shows the number of rows, totals of money out and money in per currency (never netted or added together), the filters applied and, on each row, the payments confirmed against it. **Show** opens one row with the actions of the statement cards.
- **That payment** means the bank row the last answer showed; if it showed several, the assistant asks which. After an answer about an invoice it means that invoice's payment. **Same reference** finds rows with the reference of that row, or of the invoice's payments.
- **Reconciliation history:** the newest 20 confirmed, rejected and reversed matches, with who, when and the reversal reason.
- "Which bank transactions match INV-1?" opens the invoice card: its confirmed and suggested matches, and separately any bank rows that quote its number without being matched. A bank row alone never means an invoice is paid.
- **Limits:** read by fixed English wording; "how many transactions are unmatched" without further filters gives the match rate card; a manually added row is searched like an imported one.

## Bank rows and confirmed reconciliation actions (Phase 13C)
- Ask "Show my bank statement" or press **Handle bank rows**: a summary of the statement, then up to 10 rows that are not fully matched. With no statement in the chat, the one imported last is used and the card says so.
- **Find matches** runs the matching of docs/16. A statement added through the assistant has no stored suggestions until this runs.
- **Confirm** links a row to a payment already recorded; **Reject** needs a reason. **Record payment** is offered for an approved, unpaid invoice that fits the row: the payment takes the row's date and unmatched amount, up to what is owed is allocated to the invoice, and no money moves. **Allocate** applies unallocated money of a matched payment to an invoice of the same vendor.
- **Confirm all exact matches** (statement card, shown when there are exact suggestions) lists the pairs and confirms exactly those; a row that changed meanwhile stays open and is reported.
- **Audit:** besides the row each service writes, every confirmation from the chat writes one `assistant.action` row, once however often it is repeated.
- **Left to a person**, with the reason on the row: money received, possible duplicate payments and invoices that are not approved.
- Every action shows a confirmation card first; the server rebuilds the row, refuses if it changed, and calls the Reconciliation and Payments services, which write the audit rows.

## Reconciling in the conversation (Phase 14E)
- Show a bank row, then ask **"Reconcile this transaction with INV-1"** or **"Find the matching invoice for this payment"**. The card puts the row beside each invoice: invoice amount, already allocated, outstanding, difference, proposed allocation, existing allocations and what agrees or differs (currency, reference, invoice number, amount, vendor, date). Several possible invoices are listed and none is chosen.
- **Match by hand** links the row to a payment already recorded (part of a row or payment is allowed). **Unmatch** ("unmatch this", "reverse the match for INV-1", or the button on a matched row) needs a reason; it keeps the payment and its allocations, so the invoice stays as paid. Void the payment in Payments to undo that.
- **Split:** "Split this payment between INV-1 and INV-2" fills the invoices in that order, each up to what it owes. With unallocated money on a matched payment it allocates; otherwise it records one payment from the row. Same vendor and currency, at most five invoices, and every invoice must receive something.
- **Overpayment:** when the bank row is larger than what is owed, the confirmation says so and the surplus stays unallocated.
- **Limits:** read by fixed English wording; amounts cannot be typed (the chat asks); no overpayment credit and no voiding from the chat; Admin and Accountant only.

## Invoice cards and confirmed actions (Phase 13B)
- **Invoice cards** (the results of the upload and chat answers, one component): status, number, vendor, total, due date, the reconciliation proposal (results area), why the invoice needs a person, the actions open to you, otherwise why none is, and Open review. Invoices can be named by number or file name; a number that is not in the current upload is looked up in your organization and the card says so.
- **Why review** is read from the record: missing mandatory fields, failed validation rules, fields and lines read with low certainty, duplicates. Every successfully extracted invoice is marked "Needs review" until it is approved, so an invoice can carry that status with no problem listed.
- **Duplicates:** the invoice and its match side by side with the reasons. Deciding stays on the invoice page.
- **Actions:** Submit for approval (Admin, Accountant) and Approve (Admin). A button or a question such as "submit INV-1" only shows a confirmation card with the values; nothing changes until Confirm. The server then checks your role, that the invoice is still exactly as shown, validation, duplicates and segregation of duties, and calls the same service as the invoice screens, which writes the decision and the audit row. Confirming twice changes nothing the second time. A card expires after `ASSISTANT_ACTION_TTL_SECONDS` (default 600).
- **Stricter than the invoice screen:** where the organization separates submitting from approving, the assistant never lets an Admin approve their own submission (the screen allows an Admin override).
## Cards after leaving the page, shared numbers, figure scope (2026-12-25)
- **A confirmed or cancelled card stays that way** after another page, a refresh or reopening it from the history in the same tab (`action-outcomes.ts`, stored per card token). While a confirmation is running the card's buttons stay disabled. In a new tab the card asks again and the server refuses a repeat.
- **One number, several invoices** (reconcile and reverse): the one the request can apply to is used (approved and payable; for reversing, one with a confirmed match), and the answer says which and why. The invoice just shown wins when it applies. If that does not settle it, the answer links each invoice with its vendor, amount, date and states.
- **A figure narrowed by vendor or currency** names it in the card heading, not only under "How this is calculated".
- **Monthly payments** count payments, as "Total paid" does; a payment split over several invoices counts once.
- Tests: `assistant-card-state.test.tsx`, `recon/reconcile-lookup.service.spec.ts`, `assistant-results.service.spec.ts`, `export/workbook.spec.ts`, `kpi/kpi-payment-count.spec.ts`.

## Example questions (Phase 14H)
All the example questions of `Ai_assistant_prompt.md` are a fixture (`apps/backend/test/fixtures/assistant-questions.ts`) asked against real records in both modes. A question that names no invoice ("What is the GST amount?", "Who is the vendor?", "What is the invoice due date?", "What is the payment status?") is about the selected invoice, or the only invoice of the current upload. "How much is outstanding?", "Show the matching bank transaction" and "Show me the invoice document" mean one invoice only while one is selected. These are matched on the whole message, so "What is the total outstanding amount?" stays a figure. With AWS on, the tests use a fake model that returns the correct reading: they do not show that Bedrock or Groq reads every question that way.
## Accuracy (2026-12-24)
`apps/backend/test/assistant-accuracy.int-spec.ts` asks 45 questions of a known ledger (totals, one invoice, vendors, payments, reconciliation, comparisons, follow-ups, unavailable information, other organization and role). Each expected figure is summed from the database rows by the test itself, not read from the assistant. It runs in local mode on purpose: the rule-based reader has no model to hide a misread. It found and fixed these faults:
- **A vendor named in other words was dropped, so the organization-wide total answered a question about one vendor** ("total spend with Globex", "How many invoices does Globex have?"). The vendor is now also found by matching the question against this organization's own vendor names (`vendorNamedIn`, longest full name wins), and "with" and "does X have" are read as vendor wording. A vendor that does not exist still answers "I found no vendor matching ...".
- "Compare expenses in 2025 with 2024" was not understood (a bare year after "with" is now a period). A year or month is never read as a vendor name.
- "How many bank transactions are unmatched?" answered with the match rate (1 of 3 matched). It now lists the unmatched money-out rows with their count and total. "How many are matched" keeps the match rate.
- "What is the weather in Paris?" answered "Which term should I explain?". Only a request to define or explain gives that list; anything else says what the assistant can answer from, and that it will not guess.
- "How much did we pay in 2025-02?" was not understood. "Which of them are overdue?" after a vendor figure lost the vendor and showed no invoices; it now keeps the vendor, period, currency and scope and lists the invoices.
Definitions the suite pins (they are stated on the cards): expenses and invoice totals leave out rejected and void invoices and show approved apart from not yet approved; outstanding and overdue count approved invoices only; money in is never matched, so "unmatched" means money-out rows; a void payment is not money paid. Run: `npx jest --config ./test/jest-integration.json test/assistant-accuracy`; `ACCURACY_TRANSCRIPT=<file>` keeps every question with the cards that answered it.

## Testing
Backend: `proposal/propose.spec.ts` (11), `test/assistant.int-spec.ts` (8: no statement, import and reuse, refused and unclear statements, exact proposal with nothing written, failed invoice, roles and isolation, limits, id validation), route table in the security suite. Frontend: `assistant-logic.test.ts`, `assistant-page.test.tsx` (17). Adding files (14F): `assistant-upload.test.tsx`, the statement-only case in `test/assistant.int-spec.ts`, and a scenario in `e2e/assistant.e2e.ts`. Browser: `e2e/assistant.e2e.ts` and the axe route list. Run: `E2E_PIPELINE=local npm run test:e2e -- e2e/assistant.e2e.ts`. Cases: docs/23 (TC-AST).

Invoice search (14A): `search/search-reading.spec.ts` (the filter rules), `test/assistant-search.int-spec.ts` (both modes), `assistant-search.test.tsx`.

Invoice detail (14B): `detail/detail-answer.spec.ts`, `test/assistant-detail.int-spec.ts` (both modes), `assistant-detail.test.tsx`; ship-to in `test_local_fields.py` and `test_textract_mapper.py`.

Bank questions (14C): `bank/bank-reading.spec.ts`, `test/assistant-bank.int-spec.ts` (both modes), `assistant-bank.test.tsx`.

KPI figures (13D, 14D): `kpi/kpi-analytics.spec.ts`, `kpi/period.spec.ts`, `kpi/kpi-rules.spec.ts`, `test/assistant-kpi.int-spec.ts` (both modes, against records written to the database), `assistant-kpi.test.tsx`.

Reconciliation actions (14E): `recon/recon-reading.spec.ts`, `recon/comparison.spec.ts`, `test/assistant-reconcile.int-spec.ts` (both modes), `assistant-reconcile.test.tsx`.

Money actions in a browser (13E): `e2e/money-actions.e2e.ts`. Live mode in a browser: `E2E_PIPELINE=fake-live` puts `scripts/fake-live-ai.mjs` in front of the demo adapter; it reports mode `live` and answers the interpret route from a table, so it proves the screens, not Bedrock.

## Limitations
- CSV statements only; no PDF, image or Excel statement. Unclear columns send the user to the import wizard.
- One debit paying several invoices is not proposed. A debit pairs with at most one invoice.
- Proposals are advisory and not stored; they are recomputed on every poll and export.
- Questions are limited to the ones in the help card; anything else gets that list, never an invented answer. Actions are confirmed one at a time, except confirming all exact matches.
- The invoices are real records: they appear in the Invoices list and review queue like any upload, and there is no delete.
- Extraction quality is that of the active pipeline (docs/32 for local mode). Every extracted invoice arrives as "Needs review" in both modes: the pipeline marks each one as waiting for a person (`job-runner.service.ts`).
- Checked by hand only with seven fictional demo invoices in local mode (2 minutes, 1366 and 768 px); not with real-world invoices.

## Groq (from 2026-12-23)
When the AWS pipeline is off and `GROQ_API_KEY` is set, typed questions are read by Groq instead of the built-in rules, and the screen says so. Where this document says Bedrock reads a question, the same applies to Groq. Data sent, failure behaviour and the next sessions (invoice files, bank statements): `docs/34-groq-language-model.md`.

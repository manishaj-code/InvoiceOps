# Phase 11 - AI Assistant: upload, extract, reconcile, download Excel (sessions 11A-11D)

**STATUS: complete 2026-12-22 (11A backend, 11B frontend, 11C documentation and limits). TOP PRIORITY (requested and scoped by the user 2026-12-22).**

## Goal
One chat-style screen ("AI Assistant") where the user drops invoice PDFs/images and optionally a bank statement. The assistant starts extraction, proposes a reconciliation, and offers a downloadable Excel file with every extracted detail.

## Decisions made by the user (2026-12-22)
1. **Statement formats:** CSV only for now. PDF, image and Excel statements get a clear "not supported yet, upload CSV" message. PDF/image/Excel statement support is a later, separately approved item (Excel statement import is still out of scope per the tracker).
2. **Reconcile mode: propose only.** The assistant never confirms a match, records a payment or changes an invoice status by itself. People confirm in the existing Reconciliation screen.
3. **No statement uploaded:** the assistant says "Bank statement file missing, so you need to do reconciliation manually at your end", skips reconciliation, and still gives the Excel file of extracted details.

## What already exists and is reused (verified by reading code, 2026-12-22)
- Invoice upload + validation + storage: `invoices/upload/invoice-upload.service.ts`; extraction pipeline and job worker: `extraction/`; AWS and local (non-AWS) provider modes.
- Statement CSV preview/import with column mapping and de-duplication by file hash: `reconciliation/statement-import.service.ts`.
- ExcelJS workbook writer with formula-injection guard and per-currency totals: `reports/report-output.ts`.
- Capabilities (`bank.import`, `recon.manage`, upload, report export), audit service, org-scoped Prisma, `Money`.

## Gaps that need new work
- **No invoice-to-bank-transaction matching exists.** The current engine (`reconciliation/matching/`) matches bank debits to **recorded payments**, not to invoices. A new read-only "proposal" service must score invoice vs bank debit (amount, date window, vendor name, invoice number in the description) and write nothing. Reuse `matching.config.ts` weights and `Money`.
- No assistant API, no conversation/session state, no workbook for the whole batch, no chat UI.
- Statement import needs a mapping without a human step: use the existing suggested mapping when it is complete and confident, otherwise stop and say a column mapping is needed (link to the Reconciliation import wizard). Never guess a mapping.

## Session 11A - Backend: assistant run + proposal engine + workbook
**Deliverables**
1. `apps/backend/src/assistant/` module (controller, service, DTOs). Contracts added to `00-conventions-and-contracts.md` first (routes, response types, error codes).
2. `POST /api/assistant/runs` (multipart: `files[]` + optional `statement` CSV) -> creates the invoices through `InvoiceUploadService` (same limits, same errors, audit rows) and optionally imports the statement through the existing import path. Returns a run id and per-file results.
3. **Design change (stateless, no new table):** there is no run id. `POST` returns `invoiceIds` and `statementId`; the client sends them to `GET /api/assistant/results?invoiceIds=..&statementId=..` -> per-invoice processing status, statement status, reconciliation proposal when ready, and the missing-statement message when no statement was sent. Org-scoped; derives state from existing invoice/job rows (no new table unless a gap audit shows one is unavoidable; if so, an additive migration is shown to the user first).
4. Read-only proposal service (invoice vs bank debit): classes exact / suggested / unmatched, with reasons. Pure and deterministic like `matching/suggest.ts`; unit tests for exact, near-date, same-amount duplicates, currency mismatch, missing fields.
5. `GET /api/assistant/export?invoiceIds=..&statementId=..` -> `.xlsx` with sheets: Summary, Invoices (all extracted header fields with confidence and review flags), Line items, Validation issues, Reconciliation proposal (omitted, with an explanatory note sheet row, when no statement). Money as decimal strings/number formats via `Money`; reuse `neutralise`. Only invoices that finished extraction are included; failed ones are listed with the reason.
6. Tests: unit (proposal, workbook builder), integration (run with statement, run without statement, unsupported statement type, another org cannot read the run, failed invoice file).
**Verification:** `npm run build -w apps/backend`, backend unit + integration tests.

## Session 11B - Frontend: AI Assistant screen
**Deliverables**
1. Route `/assistant` and sidebar entry, `features/assistant/` (page, message list, drop zone reusing `FileDropZone`, hooks, `services/assistant.ts` API client, types).
2. Chat flow: user drops files -> assistant messages show each step (uploaded, extracting, extracted, statement imported, reconciliation proposal) polling `GET /runs/:id`.
3. Page refresh loses the chat but not the data (the invoices exist in the app); keep the ids in memory or session storage and say so. Missing-statement message exactly: "Bank statement file missing, so you need to do reconciliation manually at your end." followed by the download button for the extracted-details Excel.
4. Download button calls the export endpoint with the user's token; per-invoice links to the invoice detail screen; link to the Reconciliation screen for confirming proposed matches.
5. States: empty, uploading, partial failure, all failed, unsupported statement type, permission denied (403). Keyboard accessible; works at 768 px.
6. Component tests; add the screen to the a11y e2e and an e2e happy path (with and without statement).
**Verification:** `npm run build -w apps/frontend`, frontend tests, `npm run test:e2e` (dev stack stopped).

## Session 11C - Docs, hardening, live check
**Deliverables:** feature doc (purpose, data flow, API contracts, env vars, limits, error handling, testing); README and Swagger updated; max files per run and size limits configurable via env (no hardcoded values); manual browser check at 1366 and 768 px with real files in the current provider mode (state which mode); known limitations recorded.

## Later, separately approved (not part of 11A-11C)
- PDF / image / Excel bank statements (needs a statement extractor and a doc update first).
- Optional "confirm exact matches" mode (writes payments and audit rows; needs approval of the rules).
- Natural-language Q&A over the data (the 11A-11C assistant is a guided workflow, not a free-text LLM chat).

## Standing constraints
- AWS live and non-AWS modes both keep working; no change to existing extraction behaviour.
- Every mutation writes an audit row; every query is org-scoped from the JWT; money only via `Money`.
- No fabricated values: if extraction produced no value, the cell is empty and flagged, never filled.

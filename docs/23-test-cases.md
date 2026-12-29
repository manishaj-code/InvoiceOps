# 23 – Test Cases

Status column is updated from actual runs (initial: Not run).

## Financial validation
| ID | Case | Expected | Status |
|---|---|---|---|
| TC-VAL-01 | Qty 40 × 125.00 = 5000.00; total reconcile | VALID | Passed (5A, unit) |
| TC-VAL-02 | Line total off by 0.01 (tolerance 0.01) | passes | Passed (5A, unit) |
| TC-VAL-03 | Subtotal off by 0.05 | F002 ERROR, INVALID | Passed (5A, unit) |
| TC-VAL-04 | CGST 9% + SGST 9% on 1000.00 = 180.00, total 1180.00 | VALID | Passed (5A, unit) |
| TC-VAL-05 | IGST together with CGST | T002 WARNING | Passed (5A, unit) |
| TC-VAL-06 | GSTIN bad checksum / wrong length | T003 WARNING | Passed (5A, unit) |
| TC-VAL-07 | Currency USD field vs INR symbol | F007 ERROR | Passed (5A, unit) |
| TC-VAL-08 | Missing invoice number | M001 ERROR, approval blocked | Passed (5A, unit) |
| TC-VAL-09 | Null subtotal | F002 SKIPPED not zero | Passed (5A, unit) |
| TC-VAL-10 | 0.1+0.2 style decimals | exact decimal result | Passed (5A, unit) |

## Duplicates
TC-DUP-01 same sha256 → EXACT_DOCUMENT at upload · 02 same vendor+number → EXACT_INVOICE · 03 same number different amount → POTENTIAL with reason · 04 "Acme Pvt Ltd" vs "ACME Private Limited" → vendor similarity · 05 monthly invoices same amount different numbers → not flagged · 06 dismissed pair not re-raised · 07 confirmed duplicate blocks approval.

Status: 01 passed (3A, integration); 02-05 passed (5A, unit); 06-07 passed (5A, integration; 07 through the gate helper, the approve route arrives in 8A).

## Processing / jobs
TC-JOB-01 job claimed once under two workers · 02 restart mid-poll resumes with persisted JobId · 03 NextToken pagination collects 3 pages (stubbed) · 04 timeout → FAILED · 05 retry creates new attempt · 06 invalid Bedrock JSON → normalizeState FAILED, Textract fields intact · 07 injection text not obeyed / ungrounded value dropped · 08 demo adapter unknown file → DEMO_NO_FIXTURE.

## Approval
TC-APP-01 approve valid reviewed invoice · 02 approve INVALID → 422 · 03 repeat approve → 200 idempotent single row · 04 reject without comment → 400 · 05 accountant approve → 403 · 06 self-approval blocked · 07 approval leaves paymentStatus UNPAID · 08 rejected invoice cannot be paid.

## Payments
TC-PAY-01 full payment → PAID · 02 partial 400 of 1000 → PARTIALLY_PAID, outstanding 600 · 03 two payments settle one invoice · 04 one payment split over two invoices · 05 allocation > outstanding → 422 · 06 explicit overpayment → OVERPAID · 07 unallocated payment listed · 08 currency mismatch blocked · 09 concurrent allocations never exceed amounts · 10 reversal recalculates.

## Reconciliation
TC-REC-01 exact reference+amount → EXACT_MATCH (suggested, not final) · 02 amount equal, no reference, date within tolerance → PROBABLE · 03 txn smaller than payment → PARTIAL · 04 no candidate → UNMATCHED · 05 reference hit, different amount → AMOUNT_MISMATCH · 06 same txn pattern twice → POSSIBLE_DUPLICATE_PAYMENT · 07 manual match · 08 rejected suggestion not re-suggested · 09 reverse confirmed match audited · 10 re-import same file → 409; overlapping file skips existing rows · 11 credit row never suggested against invoice · 12 debit/credit columns → signed amount · 13 currency mismatch blocked. All passed in 7A (`reconciliation-*.int-spec`, `suggest.spec`, `rows.spec`).

## Security / isolation
TC-SEC-01 no token → 401 · 02 tampered/expired JWT → 401 · 03 org A token reads org B invoice/vendor/payment/bank txn/report/document → 404 · 04 body `organizationId` ignored · 05 approver calls payment endpoint → 403 · 06 EXE renamed .pdf rejected · 07 oversize file 413 · 08 direct storage path unauthenticated → denied · 09 internal AI endpoint without secret → 401 · 10 CSV export neutralises `=cmd`.

## OCR (AI service)
TC-OCR-01 digital PDF mapping · 02 scanned PDF · 03 image · 04 multipage · 05 missing fields → null · 06 low confidence flagged · 07 AWS error mapping · 08 field without geometry → null bbox.

## Where each case is automated (session 9A)
Backend paths are under `apps/backend`, AI tests under `services/ai-document-service/tests`.

| Cases | Test |
|---|---|
| VAL-01..10 | `src/validation/engine.spec.ts` |
| DUP-01 | `test/invoices.int-spec.ts` (identical file warning) |
| DUP-02..05 | `src/duplicates/scoring.spec.ts` |
| DUP-06, 07 | `test/review.int-spec.ts`; 07 on the approve route in `test/approvals.int-spec.ts` |
| JOB-01, 04 | `test/worker.int-spec.ts` (two claimers; passed deadline) |
| JOB-02, 06 | `test/pipeline.int-spec.ts` (stored job id; model failure keeps the Textract result) |
| JOB-03, 08 | `test_textract_live.py` (three pages, stubbed); `test_textract_routes.py` (unknown document) |
| JOB-05 | `test/invoices.int-spec.ts` (retry is attempt 2) |
| JOB-07 | `test_normalizer.py` (injected text, ungrounded values) |
| APP-01..08 | `test/approvals.int-spec.ts` |
| PAY-01..08, 10 | `test/payments.int-spec.ts` |
| PAY-09 | `test/payment-concurrency.int-spec.ts` |
| REC-01..13 | `test/reconciliation-*.int-spec.ts`, `matching/suggest.spec.ts`, `csv/rows.spec.ts` |
| SEC-01, 05 | `test/security.int-spec.ts` (every route, every role) |
| SEC-02, 04 | `test/auth.int-spec.ts` (tampered, expired); `test/tenancy.int-spec.ts` |
| SEC-03 | `test/security.int-spec.ts` (every record route; lists and reports) |
| SEC-06, 07 | `src/invoices/upload/file-validation.spec.ts`, `test/invoices.int-spec.ts` |
| SEC-08 | live only: `node scripts/storage-check.mjs <objectKey>` (tests use in-memory storage) |
| SEC-09 | `test_auth.py` |
| SEC-10 | `src/reports/report-output.spec.ts`, `test/reports.int-spec.ts` |
| OCR-01, 05..08 | `test_textract_mapper.py`, `test_textract_routes.py`, `test_textract_live.py` (stubbed) |
| OCR-02..04 | `test_textract_routes.py` (faded scan, two pages; demo fixtures), `test_textract_live.py` (image, stubbed) |
| E2E-01 | `e2e/demo-script.e2e.ts` (Playwright, `npm run test:e2e`, test schema, demo adapter): 11 tests covering the 25 steps; 11/11 passed on 2026-12-18 |
| E2E-02 | not automated: the 25 steps were not repeated against live AWS. The pipeline itself was run live on 7 PDFs (`npm run live:accuracy`, docs/04) |

All AWS responses in these tests are stubbed or demo fixtures; none is a live result.

## Non-AWS mode (docs/31; statuses from the 10C runs)
| ID | Case | Expected | Status |
|---|---|---|---|
| TC-LOC-01 | `AWS_LIVE` unset / yes / no / invalid x `AI_MODE` | unset keeps today's behaviour; invalid fails at boot | Passed (10C: `tests/test_config_mode.py`, `env.spec.ts`; real `uvicorn` runs for unset, yes, no, invalid) |
| TC-LOC-02 | `no` mode: create_client, boto3 credential lookup, network | never called | Passed (10C: boot test patches the credential lookup to fail; `create_client` forbidden; no AWS client created) |
| TC-LOC-03 | 1 MB and 9 MB PDF and image extraction | no write-mode open, no tempfile event, no socket (audit hook) | Passed for a 2 MB+ body and a real extraction in the child (10C, audit hook in parent and child); a 9 MB body was checked only against the raw-body route in the spike |
| TC-LOC-04 | 11-page PDF with limit 10 | 422 `LOCAL_TOO_MANY_PAGES`, job FAILED, original kept | Passed (10C, Python route test with a 1-page limit and a 2-page PDF; backend failure path with the fake service) |
| TC-LOC-05 | child process that hangs past the limit | killed, 422 `LOCAL_BUDGET_EXCEEDED`, job FAILED not SUCCEEDED | Passed (10C: a hung child is killed at the limit and no process remains) |
| TC-LOC-06 | client disconnects mid-extraction | child killed, no result stored | Passed at the runner level (10C); not exercised through a real dropped HTTP connection |
| TC-LOC-07 | same `jobToken` twice concurrently | second gets `LOCAL_IN_PROGRESS`; one row set | Passed (10C: `LOCAL_IN_PROGRESS` and `LOCAL_BUSY`, then a free place afterwards); backend defers without using a try |
| TC-LOC-08 | synchronous result | polling skipped, job goes to NORMALIZE, normalizeState UNAVAILABLE | Passed (10C integration `local-mode.int-spec.ts`) |
| TC-LOC-09 | lease lost after save, then reclaimed | no second extraction, no duplicate fields or lines | Passed (10C integration: one extraction call, one result row) |
| TC-LOC-10 | Python or NestJS restart mid-call | retried within `JOB_MAX_ATTEMPTS`, then DEAD; never SUCCEEDED early | Partly: a dying extraction process and the bounded retry to DEAD passed; real restarts of the Python or Node process were not simulated |
| TC-LOC-11 | blank, corrupt, encrypted, rotated, huge-dimension file | clear non-retryable error, no fabricated field | Partly (10C-10F): header-only, random, encrypted, sideways (90/270) pages, a blank scan, a blank image and an over-pixel-cap image passed; a 180-degree page gives no fields plus a warning; a true decompression bomb through the route is not tested |
| TC-LOC-12 | digital PDF vs scanned page | confidence null vs OCR score; never Textract wording | Passed for what is testable here (10C-10E): digital PDF confidence is null with origin TEXT_LAYER and no R001 noise; a rendered scan, a scanned PDF page and a mixed document carry the engine's own score (0-100) with origin OCR; no Textract wording; OCR-read amounts, dates and identifiers are flagged for review. Real scans/photographs not tested |
| TC-LOC-13 | ambiguous total or date | fieldKey null or warning, flagged for review | Partly (10D): several different totals are all kept and reported, wrong-shaped values are not mapped, prose gets no invented fields, document instructions have no effect; the backend review flag for the disagreement is the existing rule (not re-tested here) |
| TC-LOC-14 | manual retry after a permanent failure | new attempt, original re-read from Supabase, no re-upload | Partly (10C): a new attempt re-reads the stored original with no upload (integration); the HTTP retry endpoint was not driven in local mode |
| TC-LOC-15 | AWS mode regression | all existing AWS-mode tests pass unmodified | See handoff 10C: full suites re-run after the change |
## Non-AWS mode, browser end to end (Playwright, `e2e/local-mode.e2e.ts`)
Run with `E2E_PIPELINE=local npm run test:e2e -- e2e/local-mode.e2e.ts` (own stack, test schema only; see docs/32 for the port options). 10 tests, all passed on 2026-12-22 in Chrome (4.8 minutes): (1) the server reports `LOCAL` and no demo banner; (2) a digital PDF with the document endpoint protected, "Local processing (no AWS)", values, "PDF text (local)", no Textract/Bedrock/Live AI text, the extraction panel, line items, source highlight, validation; (3) a duplicate re-scan with reasons; (4) the wrong total caught, corrected by a person, submitted; (5) the Approver approves, payment stays Unpaid; (6) a partial payment and the outstanding amount; (7) a scanned PDF read by OCR, "Local OCR", fields marked for review, the OCR warning, the line item; (8) a PNG upload read by OCR; (9) a blank image fails with the "clearer copy" message, the original is still served, and Retry makes attempt 2; (10) a 12-page PDF is refused with the page-limit message and no extraction is saved. After the run the test database held 5 extractions, all `LOCAL` / `LOCAL_EXTRACT`, no Textract or Bedrock field source and no S3 staging key. **Against a running stack on a populated database:** set `E2E_BASE_URL`, `E2E_API` and `E2E_SKIP_WORKFLOW=1` and run Playwright directly (`node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts e2e/local-mode.e2e.ts --headed --grep "<tests>"`). When the database already holds invoices with the same numbers, the app lists them as possible duplicates and (correctly) refuses to submit for approval until a person decides each pair, so test 4 decides every pair listed on the new invoice's own Duplicates tab ("Not a duplicate"); `E2E_VOID_TEST_PAYMENT=1` makes test 6 reverse and void its 200.00 payment afterwards; `E2E_SKIP_WORKFLOW=1` skips tests 4-6 altogether. On the user's own stack (2026-12-22, local mode, production database): tests 1, 7, 8, 9, 10 passed (5 of 5) and then tests 1, 4, 5, 6 passed (4 of 4: duplicates decided, total corrected, submitted, approved by the Approver, 200.00 payment recorded then reversed and voided). Total left behind: 9 invoices, 1 approved test invoice, 16 dismissed duplicate pairs, 1 voided payment, no vendor, no AWS-sourced row. Bank import and reports are not repeated here (they do not depend on how a document was read; the demo-adapter run covers them). Fixtures: `e2e/fixtures` (fictional).

## AI Assistant (Phase 11, sessions 11A-11B)
| ID | Case | Automated in |
|---|---|---|
| TC-REV-01 | Mark as reviewed clears only R001 of the confirmed fields; M004/T003 and other rules stay; who/when stored; audit row; stale version 409; approved 422; approver 403; other org 404 | `apps/backend/test/field-review.int-spec.ts`; `engine.spec.ts` (R001 and reviewed fields) |
| TC-REV-02 | Extracted Fields tab shows no warnings, one Mark as reviewed button counted from validation, reviewer and time per field; Needs attention shows counts only | `review.test.tsx` (marking extracted fields as reviewed, attention summary); `attention.test.ts` |
| TC-AST-01 | run without a statement: message "Bank statement file missing, so you need to do reconciliation manually at your end.", Excel still downloads | `apps/backend/test/assistant.int-spec.ts`; `e2e/assistant.e2e.ts` test 1; `assistant-page.test.tsx` |
| TC-AST-02 | CSV statement with recognised columns is imported; the same file again reuses the import | `assistant.int-spec.ts` |
| TC-AST-03 | PDF statement refused with a "CSV only" message; unclear columns are never guessed (`NEEDS_MAPPING`) | `assistant.int-spec.ts`; `assistant-logic.test.ts` |
| TC-AST-04 | exact amount and invoice number give an exact proposal; nothing is confirmed, paid or stored as a match | `assistant.int-spec.ts`; `propose.spec.ts` (11 cases); `e2e/assistant.e2e.ts` test 2 |
| TC-AST-05 | failed invoice listed with its reason; other files still processed | `assistant.int-spec.ts`; `conversation` tests |
| TC-AST-06 | Approver cannot start a run or read bank data; another organization gets 404 for invoices and statements | `assistant.int-spec.ts`; `security.int-spec.ts` route table; `e2e/assistant.e2e.ts` test 4 |
| TC-AST-07 | screen: Excel statement refused before sending, file removal, API error shown, refresh keeps the run, download off until finished | `assistant-page.test.tsx`; `assistant-logic.test.ts` |
| TC-AST-08 | axe finds no serious violation on `/assistant`; no sideways page scroll at 390 and 768 px | `e2e/a11y-responsive.e2e.ts`; `e2e/assistant.e2e.ts` test 3 |
| TC-AST-09 | chat in both modes: with `AWS_LIVE=yes` the model is asked once and only an offered intent runs; with `AWS_LIVE=no` the model and every AWS-facing route are never called; same cards in both | `test/assistant-chat.int-spec.ts` (runs every scenario twice, with the fake AI service reporting live and local) |
| TC-AST-10 | the model receives only the question, turns, scope counts and intents (no file name, no id); an unusable or unreachable model falls back to the rules with a notice; an intent it was not offered never runs and writes nothing | `test/assistant-chat.int-spec.ts` (AWS_LIVE=yes block); `bedrock-interpreter.spec.ts`; `interpreter.service.spec.ts`; Python `tests/test_interpret.py` |
| TC-AST-11 | chat roles and isolation: Approver and anonymous refused; another organization's invoice or statement id answers 404; bad input answers 400 | `test/assistant-chat.int-spec.ts`; `security.int-spec.ts` route table |
| TC-AST-12 | rule interpreter and intents: every suggested question is understood; requests for data or actions are not read as definitions or actions | `rule-interpreter.spec.ts`; `intents.spec.ts`; `chat.service.spec.ts` |
| TC-LLM-01 | Groq chosen only with a key and AWS off; `LLM_PROVIDER=none` disables it; refusals are classified without repeating the key or provider text; no test calls Groq | Python `tests/test_groq.py`; `interpreter.service.spec.ts` |
| TC-AST-13 | screen: answer cards, upload context and history sent, one question at a time, clear chat keeps the files, remove from chat keeps the record, preview, chat kept per organization and user, how questions are read; browser run with AWS off, axe clean | `assistant-chat.test.tsx`; `assistant-chat-logic.test.ts`; `e2e/assistant.e2e.ts` tests 3 and 4 |
| TC-AST-14 | invoice cards and "why review": only what the server allows is offered, with the reason otherwise; reasons come from the record | `invoice-workflow.spec.ts`; `assistant-actions.test.tsx`; `test/assistant-actions.int-spec.ts` (both modes) |
| TC-AST-15 | submit and approve: proposing writes nothing; confirming twice or at the same time gives one decision row and one audit row; a changed invoice is refused | `test/assistant-actions.int-spec.ts`; `action-token.spec.ts`; `e2e/assistant.e2e.ts` test 1 (submit) |
| TC-AST-16 | permissions on actions: Accountant cannot approve, Approver has no assistant, Admin never approves their own submission, another user's or organization's token is refused | `test/assistant-actions.int-spec.ts`; `security.int-spec.ts` route table |
| TC-AST-17 | blocking validation or duplicate prevents both actions | `invoice-workflow.spec.ts`; `test/assistant-actions.int-spec.ts` |
| TC-AST-19 | statement and bank row cards: what each row offers, and why a person is needed otherwise; no second payment while one is waiting to be matched | `transaction-options.spec.ts`; `assistant-recon.test.tsx`; `test/assistant-recon.int-spec.ts` (both modes) |
| TC-AST-20 | find, confirm, reject, record payment, allocate: proposing writes nothing; repeats change nothing; a changed record is refused; other roles and organizations are refused | `test/assistant-recon.int-spec.ts`; `e2e/assistant.e2e.ts` test 2 (find matches only) |
| TC-AST-21 | match rate, overdue, outstanding, top vendors, invoice totals equal the database per currency; N/A at a zero denominator; rejected excluded | `test/assistant-kpi.int-spec.ts` (both modes) |
| TC-AST-22 | periods, vendor clarification, follow-ups, current-upload scope, foreign ids 404, Approver 403, nothing written | `kpi/*.spec.ts`; `test/assistant-kpi.int-spec.ts`; `assistant-kpi.test.tsx`; `e2e/assistant.e2e.ts` test 4 (one figure and a follow-up) |
| TC-AST-18 | duplicate comparison card: both invoices side by side with the reasons | `test/assistant-actions.int-spec.ts`; `assistant-actions.test.tsx`; `e2e/assistant.e2e.ts` test 4 |
| TC-AST-23 | confirm all exact matches confirms the shown pairs once, also when sent twice at once; each confirmation leaves one `assistant.action` row; refused ones leave none | `test/assistant-recon.int-spec.ts`, `test/assistant-actions.int-spec.ts`, `assistant-recon.test.tsx` |
| TC-AST-24 | find, confirm all, reject, record payment and allocate in a real browser; accessibility and 390/768 px | `e2e/money-actions.e2e.ts` |
| TC-AST-25 | live mode in a browser (stand-in): questions read by the language model, unknown request gets the help card | `e2e/assistant.e2e.ts` with `E2E_PIPELINE=fake-live` |
| TC-AST-26 | the five formerly misleading questions answer with the filter applied or ask; state, payment, vendor, amount, currency and date filters; totals per currency; paging; nothing written; other organizations and Approver refused | `search/search-reading.spec.ts`, `test/assistant-search.int-spec.ts` (both modes), `assistant-search.test.tsx` |
| TC-AST-27 | "it" and "the same vendor" follow the last answer; two candidates or two invoices with one number ask which; a filter a card cannot apply gets a question | `test/assistant-search.int-spec.ts`, `search/search-reading.spec.ts` |
| TC-AST-28 | a question about one invoice gets the detail card with the matching sentence, all stored records, payments and bank matches by role, nothing written, other organizations refused; ship-to only when labelled | `detail/detail-answer.spec.ts`, `test/assistant-detail.int-spec.ts` (both modes), `assistant-detail.test.tsx`, `test_local_fields.py`, `test_textract_mapper.py` |
| TC-AST-29 | bank row questions: filtered and paged search with money out and in totalled apart per currency, stated filters applied or asked about, rows quoting an invoice listed without calling it paid, nothing written, other organizations and approvers refused | `bank/bank-reading.spec.ts`, `test/assistant-bank.int-spec.ts` (both modes), `assistant-bank.test.tsx` |
| TC-AST-30 | "that payment" follows the last bank row (several or none ask), same reference, reconciliation history with who and when | `test/assistant-bank.int-spec.ts`, `assistant-bank.test.tsx` |
| TC-AST-31 | paid, pending reconciliation, expenses by vendor, monthly series and period comparison, per currency, void and reversed excluded, no percentage from zero, supporting records | `kpi/kpi-analytics.spec.ts`, `test/assistant-kpi.int-spec.ts` (both modes), `assistant-kpi.test.tsx` |
| TC-AST-32 | a currency stated in the question is applied to a figure; zero, no records and unavailable stay distinct | `search/search-reading.spec.ts`, `test/assistant-kpi.int-spec.ts` |
| TC-AST-33 | a bank row compared with an invoice; unapproved, other currency and money received are refused; nothing written before confirmation; unmatch needs a reason and leaves the invoice as paid; manual match once, no second payment | `recon/comparison.spec.ts`, `recon/recon-reading.spec.ts`, `test/assistant-reconcile.int-spec.ts` (both modes), `assistant-reconcile.test.tsx` |
| TC-AST-35 | files attached or dropped into a started chat appear as a turn with progress and extracted details; duplicate and failed statement explained; a second statement and more than 50 invoices refused; a statement alone is imported and compared with earlier invoices | `assistant-upload.test.tsx`, `test/assistant.int-spec.ts`, `e2e/assistant.e2e.ts` |
| TC-AST-36 | workspace: no page scroll at 1366x800 and the message box in view; Enter sends and Shift+Enter does not; the selected records match what the next question means; an answer is copied with its links; a failed question can be asked again, a refused one cannot | `assistant-workspace.test.tsx`, `e2e/assistant.e2e.ts` |
| TC-AST-34 | one payment split across invoices in the order named; overpayment warned and left unallocated; repeat confirmation changes nothing; approver and other organization kept out | same files |

Browser run: `E2E_PIPELINE=local npm run test:e2e -- e2e/assistant.e2e.ts` (own stack, test schema only). The demo-adapter pipeline needs `AWS_LIVE` unset in `.env`; with `AWS_LIVE=no` use the local pipeline.
| TC-AST-37 | every example question of the requirement (sections 4 to 9) answers from stored records with the expected card, in both modes, and writes nothing; a question that names no invoice ("Who is the vendor?") means the selected one, and one about all records never does | `test/assistant-questions.int-spec.ts` with `test/fixtures/assistant-questions.ts`; `search/references.spec.ts` |
| TC-AST-38 | 45 questions against a known ledger give figures equal to the sums of the database rows: totals, one invoice, vendors, payments, reconciliation, comparisons, follow-ups; a vendor named in any wording narrows the figure; an unknown vendor, invoice or period, an unrelated question and a prediction are reported as unavailable, never guessed; another organization's records and ids are never shown | `test/assistant-accuracy.int-spec.ts`; `kpi/kpi-rules.spec.ts`; `chat/interpreter/rule-interpreter.spec.ts`; `bank/bank-reading.spec.ts` |
| TC-AST-39 | a cancelled or confirmed card stays so after leaving the page; a shared invoice number resolves to the only invoice the request applies to, else links each; a paid and matched invoice reads "Already matched" on screen and in Excel; monthly payments count payments; an item called Freight stays a line item; a vendor figure names the vendor | `assistant-card-state.test.tsx`, `reconcile-lookup.service.spec.ts`, `assistant-results.service.spec.ts`, `export/workbook.spec.ts`, `kpi-payment-count.spec.ts`, `test_local_item_named_like_a_charge.py` |

### Requirement section 15 (`Ai_assistant_prompt.md`) to tests
`int` = `apps/backend/test/`, `web` = `apps/frontend/src/features/assistant/`.

| Area | Covered by |
|---|---|
| A Invoice upload: valid, extracted details, incomplete, failed, exact and possible duplicates | `int/assistant.int-spec.ts`, `int/assistant-actions.int-spec.ts`, `detail/detail-answer.spec.ts` (value not read), `web/assistant-upload.test.tsx`, `e2e/assistant.e2e.ts` |
| B Invoice questions: find, details, amount and tax, approval, payment, outstanding, not found, ambiguous | `int/assistant-questions.int-spec.ts`, `int/assistant-detail.int-spec.ts`, `int/assistant-search.int-spec.ts`, `int/assistant-actions.int-spec.ts` |
| C Bank statements: upload, rows, unmatched, matches, invalid and duplicate imports | `int/assistant.int-spec.ts`, `int/assistant-bank.int-spec.ts`, `int/assistant-recon.int-spec.ts` |
| D KPIs: count and total, outstanding, paid, overdue, reconciliation, date and currency filters, currencies apart | `int/assistant-kpi.int-spec.ts`, `kpi/*.spec.ts`, `web/assistant-kpi.test.tsx` |
| E Approval: pending list, confirm, cancel, unauthorized, segregation of duties, audit | `int/assistant-actions.int-spec.ts`, `web/assistant-actions.test.tsx` (cancel sends nothing) |
| F Reconciliation: suggestion, confirm, cancel, partial, ambiguous, invalid or repeated allocation, audit and balances | `int/assistant-recon.int-spec.ts`, `int/assistant-reconcile.int-spec.ts`, `recon/comparison.spec.ts`, `web/assistant-recon.test.tsx`, `web/assistant-reconcile.test.tsx` |
| G Conversation: follow-ups, context switching, ambiguous references, failures explained | `int/assistant-questions.int-spec.ts`, `int/assistant-search.int-spec.ts`, `int/assistant-chat.int-spec.ts` (model fallback), `web/assistant-bank.test.tsx` |
| H UI: upload, cards, confirmations, tables and buttons, loading, error, empty, success, responsive, keyboard | `web/*.test.tsx`, `e2e/assistant.e2e.ts` (axe, 390/768/1366 px), `e2e/money-actions.e2e.ts` |

Integration tests ignore `AWS_LIVE` in `.env`; a suite about one mode sets it itself.
## End-to-end
TC-E2E-01 full 25-step demo (demo adapter) · TC-E2E-02 same with live AWS (only when credentials available).

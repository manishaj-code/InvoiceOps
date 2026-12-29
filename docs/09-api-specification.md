# 09 – API Specification

Base path `/api`, JSON, JWT bearer (`Authorization: Bearer …`) except login. Swagger at `/api/docs`. Org is taken from the token; never from the request.

## Envelope
Success: `{ "data": …, "meta": { "page", "pageSize", "total" } }` (request id is in the `X-Request-Id` header)`
Error: `{ "error": { "code": "VALIDATION_FAILED", "message": "…", "details": […], "requestId": "…" } }`
Money is serialized as strings. Pagination: `?page=1&pageSize=25&sort=createdAt:desc&q=…`.
Status codes: 400 validation, 401 unauthenticated, 403 role, 404 not found **or cross-org**, 409 state/concurrency conflict, 413/415 upload, 422 business-rule failure, 429 throttled.

## Endpoints (R = roles: A admin, C accountant, P approver)
### Auth
| Method | Path | R | Notes |
|---|---|---|---|
| POST | /auth/login | public | 5/min; `{email,password}` → `{accessToken,tokenType,user,organization,role,capabilities[]}`; every failure is the same 401 |
| POST | /auth/signup | public | 5/min; `{name,email,password,organizationName}` → 201, same body as login. Creates the organization (default settings) with the caller as ADMIN; used email → 409 `CONFLICT`; audit `auth.signup` |
| POST | /auth/logout | any | audit |
| GET | /auth/me | any | the login response without the token; `organization.requireSegregation` lets the UI explain a blocked self-approval |

### Dashboard (A,C,P)
GET /dashboard/summary · GET /dashboard/trends — filters `from,to,vendorId,approvalStatus,paymentStatus` (`from`/`to` apply to the invoice date).
GET /dashboard/filters → `{vendors:[{id,name}]}` for the vendor filter.

Definitions: money is grouped per currency and never summed across currencies. *Pending review* = display status NEEDS_REVIEW. *Paid / unpaid* cover approved invoices only: paid amount = active allocations, unpaid = total − allocated − adjustments. *Duplicates* = invoices with a detection that is not dismissed. *Reconciliation exceptions* = outgoing bank rows not MATCHED (only the date filter applies, to the transaction date). `payments` is null without `payment.view`; `reconciliationExceptions`/`reconciliation` are null without `recon.manage` (the Approver has neither). Invoices without an invoice date are excluded from the monthly series and counted in `undatedInvoices`. The vendor series keeps the largest 8 rows per currency, folding the rest into "Other vendors".

### Invoices
| Method | Path | R |
|---|---|---|
| POST | /invoices/upload (multipart `files[]`) | A,C |
| GET | /invoices/upload-limits → `{maxUploadMb,maxFiles}` | A,C |
| GET | /invoices | all |
| GET | /invoices/:id | all |
| PATCH | /invoices/:id `{version, fields?, lineItems?}` (see Corrections and submission) | A,C |
| POST | /invoices/:id/process | A,C |
| POST | /invoices/:id/retry | A,C |
| GET | /invoices/:id/extraction | all |
| GET | /invoices/:id/validation | all |
| POST | /invoices/:id/validate | A,C |
| POST | /invoices/:id/fields/review | A,C |
| GET | /invoices/:id/activity | all |
| GET | /invoices/:id/job | all |
| GET | /invoices/:id/document (stream) · /document/signed-url | all |
| POST | /invoices/:id/submit | A,C (sets reviewStatus=REVIEWED, approval PENDING) |
| GET | /invoices/:id/duplicates | all |
| POST | /duplicates/:id/decision `{decision:CONFIRMED_DUPLICATE\|DISMISSED}` | A,C |

**Upload** returns 200 with one result per file, in order: `{fileName, status:'STORED'|'REJECTED', invoiceId, warnings:[{code:'DUPLICATE_UPLOAD', message, matchedInvoiceId}], error?:{code,message}}`. Up to 20 files; a bad or oversize file is rejected alone. A file over 5× `MAX_UPLOAD_MB` aborts the request (413). PDF, JPG, JPEG, PNG; extension, declared type and magic bytes must agree; encrypted or JavaScript PDFs are refused.

**List** parameters: `q` (number, vendor, file name), `displayStatus`, `processingStatus`, `reviewStatus`, `approvalStatus`, `paymentStatus`, `vendorId`, `from`/`to` (invoice date), `amountMin`/`amountMax`, `page`, `pageSize`, `sort` (`createdAt|invoiceDate|dueDate|totalAmount|invoiceNumber|vendorName`).

Every invoice summary carries `reconciliationStatus`, derived from confirmed bank matches on the invoice's recorded payments: `RECONCILED` (invoice paid and every payment matched in full), `PARTIALLY_RECONCILED` (some money matched), otherwise `NOT_RECONCILED`.

**Job** → `{processingStatus, latest, attempts[]}`, newest first; each job is `{id, attempt, status, stage, providerMode, lastError, startedAt, nextRunAt, createdAt, updatedAt}`; `latest` is null if never queued.

**Document**: `/document` streams inline (`?download=1` for attachment); `/document/signed-url` → `{url, expiresIn:60}`. Both are audited. **Process/retry** → `{invoiceId, processingStatus, jobId, attempt, alreadyQueued}`; retry needs a FAILED invoice. Demo seed records have no document: document routes return 404, process/retry 409.

`GET /health` also reports `storage: ok|public|missing|unconfigured|unknown` (boot-time bucket check).

### Vendors (A full; C create/edit; P read)
GET/POST /vendors · GET /vendors/suggest · GET/PATCH /vendors/:id · POST /vendors/:id/deactivate · POST /vendors/:id/merge `{intoId, confirm:true}` · GET /vendors/:id/invoices, /payments · POST /invoices/:id/vendor `{vendorId}` (A,C)

- **List** `q` (name, GSTIN, tax no.), `state=ACTIVE|INACTIVE|ALL` (default ACTIVE), `page`, `pageSize`, `sort` (`name|createdAt`). Body of create/edit: `{name, address?, email?, phone?, gstin?, taxRegNo?, currency?}`; `null` or `""` clears an optional value. A GSTIN that is entered or changed must be well formed; one in use is 409.
- **Detail** adds `invoiceCount` and `totals:[{currency, invoiced, paid, outstanding}]`. `invoiced` covers invoices not rejected; `paid` and `outstanding` cover approved ones only. Currencies are never added together.
- **Suggest** `?name=&gstin=` → `{exact: vendor|null, similar: vendor[]}` over active vendors; nothing is linked by it.
- **Merge** (A) moves invoices and payments to `intoId`, marks the source merged and inactive, re-runs checks on unapproved processed invoices → `{mergedId, intoId, movedInvoices, movedPayments, checksRefreshed}`. It cannot be undone.
- **Link** → `{invoiceId, vendorId, checksRefreshed}`. 422 `INVOICE_LOCKED` once approved; 409 unless processed and the vendor is active. A submitted invoice returns to `NEEDS_REVIEW`.

### Approvals
| Method | Path | R | Notes |
|---|---|---|---|
| GET | /approvals `?queue=approver\|accountant&q&page&pageSize` | all | approver queue (A,P): submitted and pending; accountant queue (A,C): `NEEDS_REVIEW`. Default is approver when allowed, else accountant; the other role's queue is 403. Longest waiting first |
| GET | /approvals/count | all | `{approver, accountant, total}`; a queue the user does not work is null |
| POST | /invoices/:id/approve `{comment?, version?}` | A,P | |
| POST | /invoices/:id/reject `{comment, version?}` | A,P | comment required; invoice returns to `NEEDS_REVIEW` |
| POST | /invoices/:id/reopen `{comment, version?}` | A | approved invoices with no active allocation |

- Queue rows are invoice list rows plus `queue, version, validationStatus, submittedBy, submittedAt`.
- The three POSTs answer `{invoiceId, reviewStatus, approvalStatus, version, decision:{id, action, userId, userName, comment, createdAt}}` and honor `Idempotency-Key`.
- Repeating the decision in force returns it with 200 and adds no row; the opposite decision is 409. `version` (from `GET /invoices/:id`) older than the invoice is 409 `CONFLICT`.
- 422 `SEGREGATION_OF_DUTIES` when the submitter approves and the organization requires segregation; an administrator may, and the audit row records `segregationOverride`. 422 `VALIDATION_BLOCKS_APPROVAL` / `DUPLICATE_BLOCKS_APPROVAL` as for submit.
- `GET /invoices/:id` also returns `submittedById`.

### Payments (A,C)
GET/POST /payments · GET /payments/:id · POST /payments/:id/allocations `{allocations:[{invoiceId,amount}], allowOverpayment?, reason?}` · POST /payments/:id/allocations/:aid/reverse `{reason}` · POST /payments/:id/void `{reason}` · GET /invoices/:id/payments · POST /invoices/:id/adjustments `{amount, reason}` (A)

- **Create** `{vendorId, paymentDate, amount, currency, reference?, method?, bankTxnRef?, notes?, allocations?[], allowOverpayment?, reason?}`; the payment and its allocations are saved together or not at all. Amounts are unsigned decimal strings with at most 2 decimals.
- **List** `vendorId`, `status=RECORDED|VOID`, `allocation=UNALLOCATED|ALLOCATED`, `from`/`to` (payment date), `q` (number, reference, vendor), `page`, `pageSize`, `sort` (`paymentDate|paymentNumber|amount|createdAt`). Rows carry `allocatedAmount` and `unallocatedAmount`.
- **Detail** (also the answer of every payment POST) adds `notes, createdBy, allocations[] (with invoice), matches[], activity[]`.
- **Invoice payments** → `{invoiceId, currency, vendorId, total, allocated, adjusted, outstanding, paymentStatus, payable, notPayableReason, allocations[], adjustments[]}`.
- `Idempotency-Key` on create and allocate: the same request returns the first result, a different one with that key is 409.
- Errors: 422 `INVOICE_NOT_PAYABLE` (also an invoice of another vendor), `CURRENCY_MISMATCH`, `ALLOCATION_EXCEEDS_PAYMENT`, `ALLOCATION_EXCEEDS_OUTSTANDING`; 403 when an accountant undoes another person's entry or one from an earlier day (UTC).

### Reconciliation (A,C)
GET /reconciliation · GET /reconciliation/:id · POST /reconciliation/preview, /upload · DELETE /reconciliation/:id (`bank.import`; 409 `CONFLICT` while any bank row has a confirmed match, otherwise removes the statement, its rows, suggestions and stored file) · POST /reconciliation/:id/run, /match, /confirm-exact, /reject-match · POST /reconciliation/matches/:matchId/reverse `{reason}` · POST /reconciliation/transactions/:id/record-payment · POST /reconciliation/transactions, PATCH /reconciliation/transactions/:id, DELETE /reconciliation/transactions/:id (`bank.import`; hand-entered rows, below)

- **Preview / upload** are multipart: `file` (CSV, UTF-8, ≤5 MB, ≤10,000 rows), `columnMapping` (JSON; optional for preview), `accountLabel?`. Mapping: `{date, description?, reference?, externalTxnId?, currency?, amount? | debit?+credit?, dateFormat: YYYY-MM-DD|DD/MM/YYYY|MM/DD/YYYY|DD-MM-YYYY|DD-MMM-YYYY, amountSignMeaning (with amount): negative_is_debit|positive_is_debit, defaultCurrency?}`; values are header names. A missing currency falls back to `defaultCurrency`, then the organization's base currency.
  - Preview → `{fileName, headers, rowCount, suggestedMapping, sample, parsed, validRows, errorCount, errors[{rowNumber,reason}], alreadyImportedStatementId}`.
  - Upload (201) → statement plus `skipped[{rowNumber,reason}]` (unreadable or already imported). The same file again is 409 `IMPORT_DUPLICATE_FILE` with `details.statementId`; no readable row is 400.
- **Hand-entered rows** (`bank.import`) are the alternative to a CSV file; they are matched, confirmed and reversed exactly like imported rows.
  - `POST /reconciliation/transactions` body `{accountLabel, txnDate (YYYY-MM-DD), direction DEBIT|CREDIT, amount (positive, ≤2 decimals), currency? (default: organization base currency), description?, reference?, externalTxnId?, allowDuplicate?}` → 201 `{statementId, transaction}`. The row joins the one `source: MANUAL` statement of that account, which is created on first use (`fileName` "Manual entries · <account>"). Statements and their list entries carry `source: CSV|MANUAL`.
  - Duplicates: a row with the same date, signed amount, currency, description, reference and account as one already held is 409 `CONFLICT` with `details.reason: POSSIBLE_DUPLICATE` and `details.transactionId`; repeating the request with `allowDuplicate: true` adds it as a separate transaction. A repeated `externalTxnId` is 409 `CONFLICT` with `details.reason: DUPLICATE_EXTERNAL_ID` and cannot be overridden. Invalid date, zero or malformed amount, or currency is 400 `VALIDATION_FAILED`.
  - `PATCH /reconciliation/transactions/:id` (same body without `accountLabel`) → the updated row; open suggestions of the row are removed. `DELETE /reconciliation/transactions/:id` → `{transactionId, statementId}`. Both are 409 `CONFLICT` for a row of a CSV statement and for a row with a confirmed match (reverse the match first); other organizations' rows are 404.
  - Audit: `bank.transaction_added`, `bank.transaction_updated`, `bank.transaction_deleted`.
- **List** (paged) → statements with `lastRunAt` and `summary {transactions, outgoing, creditsForReview, byState, byClass}`.
- **Detail** `state`, `matchClass` (class of the strongest open suggestion), `page`, `pageSize` → one statement object (`importErrors, lastRun, summary, transactions[]`), `meta` pages the transactions. Each transaction has `unmatchedAmount`, `creditForReview` and `matches[]` of every status with `reasons[]` and the payment (with its invoices).
- **Summaries** also carry `byCategory` (the finding codes of docs/16) and `amounts[{currency, outgoing, matched, unmatched}]`.
- **Detail** also takes `category`, `q` (description, reference, payment number, vendor, invoice number or exact amount) and `sort=date|amount:asc|desc` (default `date:asc`; `amount:desc` puts the largest money out first). Each transaction carries `finding {code, title, reason, action, difference, dayGap}`; each match `stale`, `decidedBy`, `reversedBy`, `reversedAt`, and its payment's invoices `{id, invoiceNumber, invoiceDate, dueDate, totalAmount, allocatedAmount}`. Reasons carry `max`, the most the signal can earn.
- **Overview** `GET /reconciliation/overview` (`recon.manage`) → the summary of every bank row of the organization plus `statements`.
- **Candidates** `GET /reconciliation/transactions/:id/candidates?q=` (`recon.manage`) → up to 20 open recorded payments in the row's currency, closest first, with `unmatchedAmount`, `difference` (bank less payment), `matchable`, `dayGap`, `score`, `reasons[]`, `rejected`. Read-only; 400 for money in.
- **Run** → `{reconciliationId, suggestions, summary}`; replaces open suggestions only.
- **Match** `{bankTransactionId, paymentId, amount?, notes?}` → `{matchId}`; `amount` defaults to the smaller unmatched side. 422 `MATCH_EXCEEDS_AMOUNT` / `CURRENCY_MISMATCH`, 409 for a pair already confirmed or a void payment, 400 for a credit. Honors `Idempotency-Key`.
- **Confirm exact** `{confirm:true}` → `{confirmed[], skipped[{bankTransactionId,reason}]}`, one audit row per match.
- **Reject** `{matchId | bankTransactionId+paymentId, reason}` → `{matchId}`.
- **Record payment** `{vendorId, method?, reference?, notes?, allocations?[], allowOverpayment?, reason?}` → `{paymentId, matchId}`. Date, currency and amount (the unmatched part) come from the bank row; payment, allocations and match are one transaction. Honors `Idempotency-Key`.

### Reports
GET /reports → the reports the user may open: `[{type, title, dateLabel, filters[], statuses[], paymentStatuses[]}]`.
GET /reports/:type `?format=json|csv|xlsx&from&to&vendorId&status&paymentStatus&page&pageSize`

| Type | R | Rows | Filters besides `from`,`to` |
|---|---|---|---|
| invoices | A,C,P | one per invoice (`Paid` column hidden from P) | vendorId, status (display status), paymentStatus |
| duplicates | A,C,P | one per detection | vendorId, status (decision) |
| tax | A,C,P | currency + tax kind + rate; rejected invoices and confirmed duplicates excluded | vendorId, status, paymentStatus |
| vendors | A,C | vendor + currency; `invoiced` = not rejected, `paid`/`outstanding` = approved | vendorId |
| outstanding | A,C | approved, unpaid or partly paid | vendorId, paymentStatus |
| paid | A,C | approved, paid or overpaid | vendorId, paymentStatus |
| unpaid | A,C | approved, nothing paid yet | vendorId |
| payments | A,C | one per payment; void only with `status=VOID` | vendorId, status |
| reconciliation | A,C | statement + currency, transaction counts | – |
| unmatched | A,C | outgoing bank rows not fully matched | status (reconciliation state) |

- `from`/`to` apply to the invoice date, the payment date (payments) or the transaction date (reconciliation, unmatched). A filter a report does not have is 400.
- JSON is `{data:{type, title, columns[{key,label,type}], rows[], totals[{currency, values}]}, meta:{page,pageSize,total}}`. Totals cover every row, per currency. Money is a decimal string; rows carry an `id` for links.
- CSV (UTF-8 with BOM) and XLSX (`Totals` sheet) hold all rows; text starting `= + - @`, tab or return is prefixed `'`; XLSX amounts are text cells so they stay exact. Each export is audited as `report.export`.
- A report reading more than 10,000 records is refused (400) until the filters are narrowed.

### Settings / users (A)
GET/PATCH /organization · GET/POST /users · PATCH /users/:id `{name?,role?,isActive?}` (not own role/active state) · PATCH /users/me `{name?,currentPassword?,newPassword?}` (any role)

The invoice summary (list, detail, queue) carries `duplicates: {pending, confirmed, copies}`: `pending` counts open matches on either side, `confirmed` means this invoice is the newer copy, `copies` counts newer invoices confirmed as copies of it.

### Email intake (contracts 18)
These routes exist only with `ALLOW_EMAIL_INTAKE=yes`; otherwise they answer 404. Login, signup and `/auth/me` report `features.emailIntake`.

| Method | Path | R |
|---|---|---|
| GET / PUT / DELETE | /organization/email-intake (PUT: `{host, port, security, emailAddress, password?, folder, intervalMinutes, allowedSenders[]}`) | A |
| POST | /organization/email-intake/test | A |
| POST | /organization/email-intake/enabled `{enabled}` | A |
| POST | /organization/email-intake/check → settings view + `result {imported, held, ignored, failed, pending}` | A |
| GET | /email-intake/messages `?status=&page=&pageSize=` | A,C |
| POST | /email-intake/messages/:id/release · /reject · /retry | A,C |

The settings view is `{available, status: NOT_SET_UP|READY_OFF|ON|ERROR, enabled, tested, testedAt, lastCheckAt, lastSuccessAt, lastError, settings|null}`; the password is never returned (`hasPassword`). A failed connection test is 200 with `status: ERROR`. Connecting routes are limited to 10 requests a minute. The invoice summary and detail carry `source` and `email: {sender, subject, receivedAt} | null`.

## Internal AI service (not public; header `X-Internal-Secret`)
| Method | Path | Request | Response |
|---|---|---|---|
| POST | /internal/textract/expense-jobs | multipart: `file`, `jobToken` (idempotency token), `mimeType`, optional `jobTag` | `{providerJobId, operation, status, providerMode, stagingKey}` (`stagingKey` null in demo) |
| GET | /internal/textract/expense-jobs/{id} | – | `{status: IN_PROGRESS\|SUCCEEDED\|FAILED\|PARTIAL_SUCCESS, providerMode, pagesRetrieved, complete, statusMessage, warnings, mapped: ExpenseResult\|null}` (raw responses are `mapped.rawPages`) |
| DELETE | /internal/textract/expense-jobs/{id}/staging | query `key` = the `stagingKey` from start | `{deleted}` |
| POST | /internal/local/extractions *(implemented in 10C, docs/31; AWS_LIVE=no only)* | query `jobToken`, `mimeType`; **raw request body** = document bytes (not multipart: Starlette spools uploads above ~1 MB to disk) | `{providerMode:"LOCAL", engine, complete:true, pageCount, warnings, mapped: ExpenseResult}`; errors `LOCAL_TOO_MANY_PAGES`, `LOCAL_BUDGET_EXCEEDED`, `LOCAL_UNREADABLE_DOCUMENT`, `LOCAL_OCR_UNAVAILABLE`, `LOCAL_UNSUPPORTED_LAYOUT`, `LOCAL_NO_TEXT` (422), `LOCAL_NOT_INSTALLED` (503), `LOCAL_INVALID_RESULT` (500) (not retryable), `LOCAL_BUSY` (503), `LOCAL_IN_PROGRESS` (409), `LOCAL_WORKER_FAILED` (503) (retryable), `LOCAL_NOT_ENABLED`, `AWS_DISABLED` (409, not retryable); `/health` adds `mode: "local"` and `awsLive` |
| POST | /internal/bedrock/normalize | `{result: ExpenseResult, context: {defaultCurrency, locale, dateFormatHint}}` (`rawPages` may be empty) | `{providerMode, normalization: NormalizationResult}` (see 12) |
| POST | /internal/bedrock/interpret *(13A; Bedrock, or Groq when AWS is off, docs/34)* | `{question (<=500), history[<=6], entities[<=10], intents[{name, description, params}]}` | `{providerMode, interpretation: {intent\|null, params, clarification\|null, meta}}`; the model may only choose an offered intent; errors `INTERPRETATION_FAILED` (422), `BEDROCK_NOT_CONFIGURED` (503), `AWS_DISABLED` (409, local mode without Groq), `INTERPRETER_UNAVAILABLE` (409, demo mode without Groq), `GROQ_RATE_LIMITED` (429), `GROQ_UNAVAILABLE` / `GROQ_AUTH_FAILED` (503), `GROQ_REQUEST_REJECTED` / `GROQ_BAD_RESPONSE` (502) |
| GET | /health | – | liveness + `awsConfigured`, `mode` |

`ExpenseResult`/`NormalizationResult` are Pydantic models mirrored as Zod/TS types in `apps/backend/src/extraction/contracts`.

## Extraction (session 4C)
`GET /invoices/:id/extraction[?raw=1]` returns the newest attempt:
`{providerMode, operation, jobId, pagesComplete, pageCount, warnings[], normalize:{state, modelId, region, promptVersion, meta}, fields[], lineItems[], taxes[], summary:{totalFields, fieldsNeedingReview, fieldsWithoutLocation}}`.
A field is `{id, fieldKey, group, rawText, extractedValue, normalizedValue, currentValue, source, confidence, page, bbox, polygon, evidence, transformation, reviewRequired, correctedAt, correctedBy}`. Money, rates, quantities and unit prices are decimal strings; `confidence` is the provider's score (0–100) or null; there is no invoice-wide accuracy figure. An invoice without an extraction (not yet processed, or a demo seed record) returns 200 with `providerMode: null`; seed records still list their stored fields. `raw=1` adds the provider response as `raw`, for administrators only (403 otherwise).

## Validation and duplicates (session 5A)
`GET /invoices/:id/validation` → `{latest, history[]}`. `latest` is `{id, status, results[], runAt}` or null; a result is `{code, severity: ERROR|WARNING|INFO, status: PASSED|FAILED|SKIPPED, message, fieldKey?, expected?, actual?}`; `history` holds the last 20 runs as `{id, status, runAt, failed}`. `POST /invoices/:id/validate` (A,C) runs the rules again and returns the new run; 409 unless the invoice was processed. Line rules use `fieldKey` `lineItems.<lineNo>.lineTotal`.

`GET /invoices/:id/duplicates` (all roles) → `[{id, kind, score, reasons:[{signal,detail,weight}], decision, decidedAt, isNewer, matched}]`, where `matched` is the list summary of the other invoice. `POST /duplicates/:id/decision` (A,C) → `{id, invoiceId, matchedInvoiceId, decision}`; the decision applies to every match recorded for that pair.

## Corrections and submission (session 5B)
`PATCH /invoices/:id` (A,C) takes `{version, fields?:[{fieldKey, value, reason?}], lineItems?:[{id?, description, quantity, unit, unitPrice, discount, taxRate, taxAmount, lineTotal}]}` and returns `{invoiceId, changedFields[], lineItemsChanged, checksRefreshed}`.
`POST /invoices/:id/fields/review` (A,C) takes `{version, fieldKeys?: string[]}` and returns `{invoiceId, reviewedFieldKeys[], checksRefreshed}`. It is "Mark as reviewed": the person confirms readings that are flagged for review (rule R001: low confidence, no confidence for a mandatory value, or a reading flag). Without `fieldKeys` every flagged field is confirmed; with them only those that are flagged. Each confirmed field records `reviewedById`/`reviewedAt` and `reviewRequired` becomes false; its value, source and confidence are unchanged. Validation then runs again, so R001 no longer reports these fields; every other rule on the same field (for example T003 or M004) is unaffected. The invoice `version` increases by one (an older `version` is 409 `CONFLICT`, an approved invoice is 422 `INVOICE_LOCKED`). Nothing flagged: 200 with `reviewedFieldKeys: []`, no change and no audit row. Audit `invoice.fields_reviewed` with the field keys and the person. `GET /invoices/:id/extraction` fields carry `reviewedAt` and `reviewedBy` (name).
- `version` is the invoice's from `GET /invoices/:id`; an older one is 409 `CONFLICT`.
- Values are canonical strings, never read by locale: plain decimals with a dot (no separators), dates `YYYY-MM-DD`, three-letter currency codes. `null` clears a field. A field the reader did not find is created.
- `lineItems` is the complete list in order: lines are renumbered 1..n, omitted ones are removed, entries without `id` are added.
- Only `currentValue` changes; the extracted value, geometry and confidence are kept, and each change is stored with user, time and reason. Correcting `vendor.name`/`vendor.gstin` (or the customer's) relinks the record by exact match, or unlinks it.
- Duplicate detection and validation run again afterwards; `checksRefreshed: false` means the change was saved but they failed, and Revalidate is needed. A submitted invoice returns to `NEEDS_REVIEW`.
- 422 `INVOICE_LOCKED` once approved; 409 `INVALID_STATE_TRANSITION` unless processing succeeded.

`POST /invoices/:id/submit` (A,C) runs the checks again, then applies the docs/17 preconditions and returns `{invoiceId, reviewStatus:'REVIEWED', approvalStatus:'PENDING'}`. It is also how a rejected invoice is resubmitted. 422 `VALIDATION_BLOCKS_APPROVAL` / `DUPLICATE_BLOCKS_APPROVAL`; 409 if already submitted or approved.

Each field of `GET /invoices/:id/extraction` also carries `corrections: [{id, previousValue, newValue, reason, userName, createdAt}]`, newest first.

## Contract for source geometry
`bbox: {left, top, width, height}` normalised 0–1 relative to page, as returned by Textract `BoundingBox`; `page` 1-based; `null` when absent. Frontend scales by rendered page size.

## AI provider status (session 4B)
`GET /api/extraction/provider` – any signed-in user. `{data: {mode: "LIVE"|"DEMO"|"UNKNOWN"}}`, read from the AI service `/health` and cached 30 s; `UNKNOWN` when the service cannot be reached. The web app shows the demo-adapter banner for `DEMO`.

## AI Assistant (Phase 11, session 11A)
Three routes under /api/assistant: POST /runs (multipart iles[] + optional statement CSV), GET /results?invoiceIds=&statementId= and GET /export?invoiceIds=&statementId= (Excel). Stateless: the client keeps the ids. Since 14F `POST /runs` also accepts a statement without invoices, and `GET /limits` returns `maxChatInvoices`. Proposals are read-only. Full contract, roles and statement outcomes: docs/plan/00-conventions-and-contracts.md section 15; screen: /assistant (capability invoice.upload). Phase 13A adds `GET /api/assistant/suggestions` and `POST /api/assistant/chat` (conversation with result cards; both `invoice.upload`, so Admin and Accountant only): docs/plan/00-conventions-and-contracts.md section 15a. Phase 13B adds `POST /api/assistant/actions/propose` and `POST /api/assistant/actions/confirm` (confirmed submit and approve): contracts section 15b. Phase 13C uses the same two routes for matching, recording a payment and allocating: contracts section 15c. Phase 13D adds read-only KPI cards to `POST /api/assistant/chat` (and `context.kpi` for follow-ups): contracts section 15d. Phase 14A adds the invoice search card and `context.selectedInvoiceIds` / `context.search`: contracts section 15e. Phase 14B adds the `invoice_detail` card to the same route: contracts section 15f. Phase 14C adds bank transaction search, "that payment", same reference and reconciliation history, with `context.selectedTransactionIds` / `context.bankSearch`: contracts section 15g. Phase 14D adds paid, pending reconciliation, expenses by vendor, monthly and comparison figures, a currency filter and a new `kpi` card shape: contracts section 15h. Phase 14E adds the `comparison` card, `manual_match` and `unmatch` actions and `invoiceIds` for split payments on the actions routes: contracts section 15i. `GET /api/assistant/history` returns the caller's saved questions and answers in pages, and `DELETE /api/assistant/history` deletes them (contracts section 15a).

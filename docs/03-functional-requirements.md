# 03 – Functional Requirements

IDs are traced in `29-requirements-traceability-matrix.md`. Priority in brackets.

## FR-AUTH (Module 1)
- FR-AUTH-1 [P0] Login with email/password; bcrypt/argon2 hashing; JWT access token (short-lived, `JWT_EXPIRES_IN`).
- FR-AUTH-2 [P0] Logout (client discards token; server records audit event and supports token `jti` denylist table-less via short expiry – documented limitation).
- FR-AUTH-3 [P0] `GET /auth/me` returns user, org, role.
- FR-AUTH-4 [P0] RBAC for ADMIN / ACCOUNTANT / APPROVER (see 21).
- FR-AUTH-5 [P0] Organization isolation: organizationId derived from JWT membership only; never from request body/query.
- FR-AUTH-6 [P1] Admin manages users (create, role, deactivate); profile settings; org settings (currency, locale, tolerance, thresholds, date tolerance).

## FR-DASH (Module 2) [P1]
KPIs: total invoices, total amount, pending review, approved, paid, unpaid, duplicates, reconciliation exceptions. Charts: monthly volume, monthly amount, paid vs unpaid, status distribution, vendor-wise amount, reconciliation summary. Filters: date range, vendor, status, payment status. All values from SQL aggregates; demo data flagged (`isDemo`).

## FR-INV (Module 3)
- FR-INV-1 [P0] Upload PDF/JPG/JPEG/PNG; size and magic-byte content validation; multi-file; progress.
- FR-INV-2 [P0] Store in private Supabase bucket under `org/{orgId}/invoices/{invoiceId}/{checksum}`; SHA-256 checksum.
- FR-INV-3 [P0] Create Invoice + InvoiceDocument + ProcessingJob in one transaction.
- FR-INV-4 [P0] List with search, filters, sort, pagination; status derived chips.
- FR-INV-5 [P0] Retry failed processing (idempotent).
- FR-INV-6 [P0] Preview and download via authorized streaming endpoint / short-lived signed URL.
- FR-INV-7 [P0] Activity history per invoice.

## FR-OCR (Module 4)
- FR-OCR-1 [P0] Textract AnalyzeExpense: async Start/Get for PDFs and multipage; sync only for small single-page images if enabled.
- FR-OCR-2 [P0] S3 staging for async; JobId persisted before polling; paginated retrieval with NextToken; raw JSON retained.
- FR-OCR-3 [P0] Map summary fields and line items into normalized schema; preserve raw text, page, geometry, confidence where returned; null for missing.
- FR-OCR-4 [P0] Handle multi-page, failures, AWS errors (throttling, limits, unsupported doc).
Fields: invoice no., date, due date, currency, PO, terms, type; vendor name/address/email/phone/GSTIN/tax reg; customer name/billing/GSTIN/tax ID/contact; subtotal, discount, taxable, CGST/SGST/IGST/VAT/other, shipping, total tax, total, paid, balance due; line items (description, qty, unit, unit price, discount, tax rate, tax amount, line total).

## FR-AI (Module 5)
- FR-AI-1 [P0] Bedrock normalisation via configurable model ID; fixed instruction; document text treated as data.
- FR-AI-2 [P0] Output: per field `extractedValue`, `normalizedValue`, `sourceEvidence` (Textract field/block refs), `transformation`, `reviewRequired`.
- FR-AI-3 [P0] Pydantic validation; retries with bounded backoff on throttling/timeouts; invalid output → failure state surfaced, Textract data still usable.
- FR-AI-4 [P0] Store model ID, region, prompt version, latency, token usage.
- FR-AI-5 [P0] If not configured → UI shows "Bedrock normalization unavailable/demo".

## FR-TRACE (Module 6) [P0]
Split view; click field → page navigation + bbox overlay (normalised 0–1 Textract geometry scaled to rendered page); fields without geometry show "Source location unavailable"; corrected fields show original value and history.

## FR-CONF (Module 7) [P0]
Show Textract confidence only when provided; thresholds configurable (default High ≥90, Medium 70–<90, Low <70); no Bedrock confidence; no invoice-wide accuracy %.

## FR-VAL (Module 8) [P0]
Mandatory checks + financial checks with Decimal, tolerance, GSTIN syntax; statuses VALID/WARNING/INVALID/NEEDS_REVIEW; results persisted with timestamps; rerun after correction.

## FR-DUP (Module 9) [P0 exact / P1 fuzzy]
Exact document (checksum), exact invoice (vendor+number [+amount/date]), potential (similarity). UI shows both, reasons, decision confirm/dismiss.

## FR-VEN (Module 10) [P1]
CRUD, deactivate, GSTIN/tax reg, history, totals, outstanding, payments; AI vendor → existing vendor suggestion; human-confirmed merge.

## FR-PAY (Module 11) [P0]
Payments, allocations (many-to-many), partial/multiple/unallocated/overpayment, currency consistency, derived invoice paymentStatus & outstanding.

## FR-REC (Module 12) [P0]
CSV upload with column mapping; signed amount; dedupe; weighted matching with reasons; confirm/reject/manual/split/unmatch with notes; reversal audited.

## FR-APP (Module 13) [P0]
Edit fields, submit, approve/reject with comment, idempotent, guard on validation/state, history.

## FR-REP (Module 14) [P1]
Ten reports with filters; CSV and XLSX export; DB-backed.

## FR-AUD [P0]
Append-only AuditLog for auth, uploads, processing events, corrections, approvals, payments, allocations, imports, matches, reversals, settings.

## Acceptance criteria pattern
Each FR has Given/When/Then cases in `23-test-cases.md`; the P0 end-to-end scenario in master prompt §18 is the release gate.

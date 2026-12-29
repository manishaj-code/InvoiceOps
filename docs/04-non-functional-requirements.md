# 04 – Non-Functional Requirements

| ID | Area | Requirement | Verification |
|---|---|---|---|
| NFR-1 | Security | JWT auth, hashed passwords, RBAC, org scoping in every query, private buckets, no secrets in frontend/logs | Security tests (22/23) |
| NFR-2 | Correctness | All money in PostgreSQL NUMERIC + Decimal libs (`decimal.js` in Node, `Decimal` in Python); no float math | Unit tests, lint rule banning `Number()` math on money fields |
| NFR-3 | Durability | Job state in PostgreSQL; worker resumes after restart; lease/heartbeat prevents double-processing | Restart integration test |
| NFR-4 | Idempotency | Upload by checksum, job per invoice+operation, approval, allocation, CSV row fingerprint | Tests |
| NFR-5 | Performance (POC) | Invoice list <1 s for 10k rows (indexed); dashboard <2 s; single-invoice processing end-to-end target <2 min typical (Textract-dependent) | Manual measure, documented |
| NFR-6 | Scalability (POC) | Single NestJS worker, configurable concurrency (default 2); `SELECT … FOR UPDATE SKIP LOCKED` job claiming allows more workers | Doc |
| NFR-7 | Reliability | Bounded exponential backoff with jitter; max Textract timeout (default 10 min); dead-letter status after N attempts | Tests |
| NFR-8 | Observability | Structured JSON logs with request/job IDs; `/health` on all services; no signed URLs or PII-heavy payloads in logs | Review |
| NFR-9 | Auditability | Append-only audit log with actor, action, entity, before/after, timestamp, correlation ID | Tests |
| NFR-10 | Usability | Responsive, keyboard-accessible, WCAG 2.1 AA contrast intent, clear error messages | Manual review |
| NFR-11 | Portability | Docker Compose runs frontend, backend, AI service; Supabase remote (optional local Postgres for isolated tests only) | Deployment guide |
| NFR-12 | Maintainability | Strict TS, Python type hints, files <400 lines target, module boundaries | Lint/CI |
| NFR-13 | Honesty | Every feature labelled with status; no fabricated AWS results | Traceability matrix |
| NFR-14 | Data protection | Document retention documented; S3 staging cleanup; data processed by AWS in configured region only | Security design |
| NFR-15 | Rate limiting | Throttler on auth (5/min/IP default) and upload endpoints | Tests |
| NFR-16 | Upload limits | 10 MB/file (configurable), allowed types PDF/JPG/PNG verified by magic bytes; Textract limits (PDF/TIFF ≤500 MB async, JPG/PNG ≤10 MB; verify in current AWS docs) | Tests |
| NFR-17 | Internationalisation | Currency, locale, date format, rounding precision explicit per org/invoice | Tests |
| NFR-18 | Browser support | Latest Chrome, Edge, Firefox, Safari | Manual |

## Accuracy reporting
Extraction quality will be reported (when live AWS available) as per-field exact-match rate against a labelled test set, stating set size and limitations. Until measured: **no accuracy figure is claimed**.

### First live measurement (session 9B, 2026-12-18)
`npm run live:accuracy` (`scripts/live-accuracy.mjs`) uploaded the 7 generated demo PDFs to a backend wired to the live AI service (Textract AnalyzeExpense in `us-east-1`, Bedrock `us.amazon.nova-2-lite-v1:0`) and compared the stored `currentValue` of each field with `demo/invoices/labels.json`. The labels are the text printed on each PDF, written by the PDF generator (`scripts/gen-demo-assets.ts`), never taken from an extraction. Every result was `providerMode: LIVE`; no document failed.

| Field | Exact | Of |
|---|---|---|
| vendor.name, invoice.number, invoice.date, invoice.currency, customer.name, amount.subtotal, amount.total, line item count | 7 each | 7 |
| invoice.dueDate (one document prints none) | 6 | 6 |
| vendor.gstin (only the two GST invoices) | 2 | 2 |
| **All labelled values** | **64** | **64** |

Limitations: 7 documents, 10 field types, all clean digital PDFs from one generator and one layout, two of them the same invoice (original and re-scan) and one "faded scan" that is only a grey-tinted text PDF. This shows the pipeline works end to end against the real services; it is **not** an accuracy estimate for real supplier invoices (scans, photos, rotated pages, other layouts, languages, handwriting, many line items). Amounts compare as decimal text, dates as ISO text, names exactly. Rotated pages and scans were not run.

### Request times (session 9B, local run against the remote Supabase database)
No deployed setup exists, so these are from the development machine (backend and database in different regions). Median of 5 calls: `GET /invoices` (25 rows) 3.1 s, `GET /invoices/:id` 4.2 s, `GET /invoices/:id/extraction` 4.0 s, `GET /dashboard/summary` 2.1 s; upload of a 2 KB PDF 4.7-5.6 s (3 runs). Each query to the database costs about 0.8 s of network time from this machine, so the times follow the number of queries per request. Re-measure with the backend in the same region as the database before judging performance. Processing one demo PDF end to end took about 30-45 s in the E2E runs against the demo adapter (upload to "Needs review"); the live pipeline's duration was not timed. In the live smoke run, one Bedrock normalization call took 5.3 s.

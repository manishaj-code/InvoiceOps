# InvoiceOps POC – Final Verification Report (session 9C, 2026-12-18)

This report states what was built, what was tested and what was not. It does **not** claim production readiness. It is a proof of concept: not security-audited, not load-tested, not deployed.

Status vocabulary (docs/29): **IT** Implemented & Tested · **INV** Implemented but Not Live-Verified · **DEMO** Demo-Only · **PL** Planned · **NI** Not Implemented.
"Live" means a real call to AWS Textract/Bedrock or to the real Supabase project succeeded.

## 1. Priority table (master prompt §18)

### P0
| Item | Status | Evidence |
|---|---|---|
| Authentication, RBAC, organisation isolation | IT | `auth|signup|tenancy|security.int-spec`; every route × role and every record route from another organisation |
| Invoice upload and private storage | IT | `invoices.int-spec`, `file-validation.spec` (in-memory storage); live: `scripts/storage-check.mjs` (bucket private, unauthenticated read refused, 3A and 9A) |
| Textract extraction | IT; live-verified on 7 generated PDFs only | stubbed tests `test_textract_*`; live `live_smoke.py` and `npm run live:accuracy` (docs/04) |
| Extraction review and corrections | IT | `corrections.int-spec`, `review.test`, `extraction.test` |
| Source traceability (box on the document) | IT | `bbox.test`, `extraction.test`, manual check on demo PDFs (4D). Rotated pages and scans not checked |
| Deterministic validation | IT | `engine.spec` (TC-VAL-01..10), `review.int-spec` |
| Approval workflow | IT | `approvals.int-spec` (TC-APP-01..08), `approvals.test`, E2E |
| Payment record and allocation | IT | `payments.int-spec`, `payment-concurrency.int-spec`, `allocation-rules.spec` |
| CSV reconciliation | IT | `reconciliation-*.int-spec`, `suggest.spec`, `rows.spec` (TC-REC-01..13); live CSV import walked through in the browser (7A signup retest) |
| Audit trail | IT | audit assertions in the integration specs; `db-constraints.int-spec` (append-only trigger) |
| Durable processing job | IT | `worker.int-spec` (claim once, deadline), `pipeline.int-spec` (stored Textract job id resumes) |
| Bedrock normalisation (schema-validated, grounded) | IT; live-verified on 7 generated PDFs only | `test_normalizer.py`, `pipeline.int-spec`; live with `us.amazon.nova-2-lite-v1:0` |

### P1
| Item | Status | Evidence |
|---|---|---|
| Vendor management | IT (API); UI component-tested and walked through | `vendors.int-spec`, `vendors.test` |
| Dashboard and charts | IT | `dashboard.int-spec`, `aggregate.spec`, `dashboard.test`; KPIs checked against direct SQL (2C) |
| Reports and CSV/XLSX export | IT | `reports.int-spec`, `report-output.spec`, `reports.test`; XLSX/CSV downloaded in the browser (8B) |
| Duplicate detection with reasons | IT | `scoring.spec`, `review.int-spec`, `approvals.int-spec` (TC-DUP-01..07) |
| Richer filters | IT | list/payment/reconciliation filters held in the URL, component tests |

### P2
| Item | Status |
|---|---|
| Multi-step approval policies | NI (single-step only) |
| More bank CSV formats | NI (column mapping for one tabular shape) |
| Advanced analytics and integrations | NI |
| Advanced tax configuration | NI (generic components plus India GST demonstration; GSTIN check is syntactic) |

### Other
| Item | Status |
|---|---|
| Docker (`docker compose up --build`) | **Not verified.** The compose file validates (`docker compose config`); no image was built or started (no Docker daemon on the development machine) |
| Demo adapter | DEMO, labelled in the UI on every affected invoice |
| Open sign-up | Implemented and tested; the client has not decided whether to keep it (docs/20, docs/30 item 14) |

## 2. Acceptance criteria (master §18)

| # | Criterion | Result | Evidence / gap |
|---|---|---|---|
| 1 | Authorised user logs in | Met | `auth.int-spec`; E2E steps 1-2 |
| 2 | Upload PDF, stored in a private bucket | Met | `invoices.int-spec` uses in-memory storage; the live private bucket was checked by `storage-check.mjs` and a real upload and download in the 3A and 3C walkthroughs |
| 3 | NestJS creates a durable job | Met | `worker.int-spec`, `pipeline.int-spec` |
| 4 | Python starts Textract with the correct API and S3 staging | Met in code; live-verified on 7 PDFs | the client uses `StartExpenseAnalysis` / `GetExpenseAnalysis` with S3 staging (`textract_client.py`); live runs completed on 7 generated PDFs. Behaviour with large or multi-page real documents is not tested live |
| 5 | Job status survives a NestJS or Python restart | Met by test, not by a live restart | `pipeline.int-spec` (persisted job id resumes); nobody killed and restarted the real processes during a live job |
| 6 | All Textract pages retrieved and raw evidence kept | Met by test | `test_textract_live.py` (three pages via NextToken, stubbed); raw responses stored in the database. Multi-page behaviour against live Textract was not separately checked |
| 7 | Bedrock only when configured, schema-validated; otherwise a visible demo/unavailable state | Met | `test_normalizer.py`; `BEDROCK_NOT_CONFIGURED` path; demo banner (`GET /extraction/provider`, component test and E2E) |
| 8 | Each field shows evidence and geometry when available | Met | `extraction.test`, `bbox.test`; "Source location unavailable" shown when there is no box; checked in the browser on demo PDFs |
| 9 | Deterministic validation with decimals and documented rounding | Met | TC-VAL-01..10, docs/13 |
| 10 | Duplicate detection explains its signals, no silent rejection | Met | TC-DUP-01..07; reasons shown in the Duplicates tab |
| 11 | Reviewer corrects, approves or rejects; audited | Met | `corrections.int-spec`, `approvals.int-spec`; browser walkthrough 8B |
| 12 | Accountant records and allocates a payment | Met | `payments.int-spec`; browser walkthrough 6B |
| 13 | Import bank CSV, inspect rows, see suggestions, confirm | Met | reconciliation specs; live import in the browser (7A retest) |
| 14 | Payment status and outstanding recalculated from allocations | Met | TC-PAY-01..10 |
| 15 | Isolation across invoice, vendor, payment, document, bank transaction and report endpoints | Met | `security.int-spec` (every record route and report from another organisation returns 404) |
| 16 | Automated tests cover core calculations and state transitions | Met | section 3 |
| 17 | Demo guide identifies live, demo, assumptions and limits | Met | docs/27 honesty panel, docs/30; updated in 9B and again here |

## 3. Test totals

Final `npm run verify` of this session (entry check, `FAKE_AI_PORT=18766`): **exit 0**.

| Suite | Result |
|---|---|
| Backend unit | 26 suites, 230 passed |
| Backend HTTP e2e | 1 suite, 7 passed |
| Backend integration (real Supabase, schema `invoiceops_test`) | 20 suites, 180 passed |
| Frontend (Vitest) | 129 passed |
| AI service (pytest) | 90 passed, 1 warning |
| Lint, typecheck, enum sync, both builds | clean |

Playwright E2E of the 25-step demo (`npm run test:e2e`, demo adapter, test schema): last run in 9B, 11 of 11 passed (about 4 minutes). It was **not re-run in 9C** and is not part of `verify`. TC-E2E-02 (25 steps against live AWS) was not run.

All AWS responses in the automated suites are stubbed or demo fixtures. The only live AWS evidence is the 9B smoke and accuracy runs.

## 4. Coverage (measured in 9A, `npm run test:coverage`; not re-measured in 9C)
- Backend: lines 96.35 %, statements 95.45 %, branches 81.81 %, functions 95.77 %.
- Frontend: lines 83.88 %, statements 82.25 %, branches 74.61 %, functions 75.72 %.
- AI service: 95 %.
The suite sizes have grown slightly since (frontend 128 to 129, AI 89 to 90), so treat these as 9A figures.

## 5. Security findings (docs/20)
- Route × role matrix and cross-organisation access are tested for every route; no isolation or access defect was found in 9A.
- `scripts/secret-scan.mjs` found no `.env` secret values in the bundle, tracked files or test logs (9A).
- `pip-audit`: clean. `npm audit`: 6 high, 24 moderate, all needing major upgrades (Prisma 6 tooling, `exceljs`/`unzipper`, dev tooling); none applied. Re-check before any public deployment.
- Isolation is application-layer only; RLS is enabled without policies (docs/30 item 10).
- Open sign-up (see above). No refresh tokens, MFA or token revocation.
- Not done: penetration test, independent review, dependency upgrades.

## 6. Performance observations (9B, development machine, remote database)
Median of 5: list 3.1 s, invoice detail 4.2 s, extraction 4.0 s, dashboard 2.1 s, upload 4.7-5.6 s. About 0.8 s per database query from this machine. No deployed environment exists, so these are not production figures. A demo-adapter run from upload to "Needs review" took about 30-45 s; the live pipeline duration was not timed (one Bedrock call: 5.3 s).

## 7. Extraction accuracy
Measured once, live, on **7 generated, clean, digital PDFs** with 10 field types: 64 of 64 labelled values exact (docs/04). This shows the pipeline works end to end. It is **not** an accuracy estimate for real supplier invoices; scans, photos, rotated pages, other layouts, languages and handwriting were not measured.

## 8. Known limitations
See docs/30 (14 items). Items from the 9B carry-over list that remain open:
1. `docker compose up --build` never run: images, container health and nginx serving of `.mjs` and `/pdfjs/` assets are unverified.
2. Live run covered the 7 generated PDFs only. Rotated-page and scan highlight checks (4D) and TC-E2E-02 not done.
3. No deployed environment, so request times are indicative only.
4. Open sign-up: client decision pending.
5. `npm run seed` was not re-run on `public`, so vendors there carry the old demo GSTINs until it is.
6. The `public` demo organisation holds walkthrough leftovers (7 live-accuracy uploads, 3 NFC-2261 copies, payments, matches, approvals and a "Walkthrough Org"). `npm run seed:reset` removes the demo organisation's data; it was not run because it deletes data on the shared database and needs the user's approval.
7. `exceljs` and Prisma 6 audit findings unresolved.

## 9. Deviations from the master prompt
- NestJS 11 and TypeScript 5.9 rather than the newest majors (docs/06); React Router 7.
- Integration tests use a Supabase schema (`invoiceops_test`) instead of Docker Postgres because no Docker daemon was available (contracts §4).
- Approver has no `payment.view`, and sees invoice, duplicate and tax reports without payment amounts (docs/21; the old docs/09 differed). Confirm with the client.
- Bedrock model ID is the `us.` inference profile in `us-east-1`.
- Full list: handoff "Deviations" lines in `docs/plan/progress-tracker.md`.

## 10. Requirements audit
Every row of the progress tracker's coverage table (M1-M14, audit, security, demo data, Docker/env, tests, docs) was checked against docs/29. All rows are IT or carry an explicit note, except Docker/env (compose validates; not built or run). Gap fixed in this session: docs/11, docs/12 and the technology compliance report still said "not live-verified" after the 9B live run; they now state the real result. No missing feature was found.

## 11. Demo readiness checklist
- [x] `npm run verify` green (this session)
- [x] 25-step demo scripted and automated on the demo adapter (9B, 11/11)
- [x] Demo adapter labelled in the UI; honesty panel in docs/27
- [x] Live AWS verified on 7 generated PDFs (state this limit when presenting)
- [x] Demo users and data via `npm run seed` (documented in docs/27)
- [ ] `docker compose up --build` verified
- [ ] Deployed environment and timing
- [ ] Decision on open sign-up
- [ ] `seed` re-run on `public` after approving the reset of walkthrough data

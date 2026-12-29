# 29 – Requirements Traceability Matrix

Status values: IT = Implemented & Tested · INV = Implemented but Not Live-Verified · DEMO = Demo-Only · PL = Planned · NI = Not Implemented. Rows are updated as their phase completes; 9C audited the whole table on 2026-12-18 (see `final-verification-report.md`).

| Req (master prompt) | Priority | Spec doc | Planned module | Tests | Phase | Status |
|---|---|---|---|---|---|---|
| Auth, JWT, RBAC, org isolation (M1) | P0 | 20, 21 | backend/auth, users, organizations; frontend/features/auth, settings | auth/signup/tenancy int-specs, signup.test, settings.test | 2 | IT |
| Dashboard (M2) | P1 | 03, 09, 19 | backend/dashboard, frontend/features/dashboard | dashboard.int-spec, aggregate.spec, dashboard.test | 2 | IT |
| Upload & storage (M3) | P0 | 03, 20 | backend/invoices, storage | TC-SEC-06, 07 (file-validation.spec, invoices.int-spec); 08 live storage check | 3/9 | IT |
| Textract OCR (M4) | P0 | 10, 11 | ai-service/extractors | TC-OCR-*, TC-JOB-*, extraction.int-spec; live: `live_smoke.py`, `npm run live:accuracy` (9B) | 4/9 | IT; live-verified on 7 generated demo PDFs only (clean digital documents, not real invoices; rotated pages and scans not tried) |
| Bedrock normalisation (M5) | P0 | 12 | ai-service/normalizers | TC-JOB-06..07; live: `live_smoke.py`, `npm run live:accuracy` (9B) | 4/9 | IT; live-verified with `us.amazon.nova-2-lite-v1:0` on the same 7 PDFs (the bare model ID is rejected in us-east-1) |
| Source traceability (M6) | P0 | 18 | frontend/features/extraction, document viewer | bbox.test, extraction.test | 4 | IT |
| Confidence & review (M7) | P0 | 03, 19 | frontend, validation | extraction.test (confidence views, 4D); review.test, corrections.int-spec, correction-values.spec | 4/5 | IT |
| Deterministic validation (M8) | P0 | 13 | backend/validation | TC-VAL-*, review.int-spec, review.test | 5 | IT |
| Duplicate detection (M9) | P0/P1 | 14 | backend/duplicates | TC-DUP-*, review.int-spec, review.test | 5 | IT |
| Vendor management (M10) | P1 | 03 | backend/vendors | vendors.int-spec, vendors.test, invoice-money.test | 6 | API IT; UI component-tested and walked through |
| Payments & allocations (M11) | P0 | 15 | backend/payments | TC-PAY-* (payments.int-spec), allocation-rules.spec, payments.test, allocation-math.test | 6 | API IT; UI component-tested and walked through |
| Reconciliation (M12) | P0 | 16 | backend/reconciliation, frontend/features/reconciliation | TC-REC-* (reconciliation int-specs, suggest.spec, rows.spec), reconciliation.test | 7 | IT |
| Approval workflow (M13) | P0 | 17 | backend/approvals | TC-APP-* (approvals.int-spec), approvals.test.tsx | 8 | API IT, UI component tests, browser check on demo data |
| Reports & exports (M14) | P1 | 03, 09 | backend/reports | reports.int-spec, report-output.spec, reports.test.tsx | 8 | API IT, UI component tests, browser check on demo data |
| Audit trail | P0 | 07, 20 | backend/audit | audit assertions in the int-specs, db-constraints.int-spec (append-only) | 2+ | IT |
| Durable processing job (§2.8B) | P0 | 05, 10 | backend/extraction worker | TC-JOB-01..02 | 3/4 | IT |
| Separate state dimensions (§2.8E) | P0 | 17 | backend/invoices | TC-APP-07..08 (approvals.int-spec) | 3/8 | IT |
| Tax jurisdiction awareness (§2.8H) | P0/P2 | 13 | validation | TC-VAL-04..06 (engine.spec) | 5 | IT |
| Demo data & CSV (§12) | P0 | 27 | database/seed | seed.int-spec, reconciliation-import.int-spec (demo CSV) | 2/9 | IT |
| Docker/env (§11) | P0 | 24, 25 | infrastructure | – | 1/9 | Compose file validates; images not built and `docker compose up` not run (no Docker daemon on the development machine) |
| Security & isolation (criterion 15) | P0 | 20, 21 | backend/common | security.int-spec (route × role, cross-organization), TC-SEC-* (docs/23) | 9 | IT |
| Multi-step approval policies | P2 | – | – | – | – | NI (deferred) |
| More bank CSV formats | P2 | 16 | – | – | – | NI (deferred) |
| Advanced analytics / integrations | P2 | – | – | – | – | NI (deferred) |

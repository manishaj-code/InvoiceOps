# 22 – Testing Strategy

Principle: **no test is reported as passed unless executed**; stubbed AWS tests are labelled "stubbed", never "live".

## Layers
| Layer | Tools | Scope |
|---|---|---|
| Unit – backend | Jest | validation rules, Decimal math, state machines, duplicate scoring, matching engine, CSV parsing/fingerprint, GSTIN, allocation rules |
| Integration – backend | Jest + supertest, dedicated test database/schema (see below) with real Prisma migrations | DB transactions, constraints, concurrency (parallel allocations/approvals), worker resume after simulated restart, org isolation |
| API/security | supertest | RBAC matrix, invalid/expired JWT, cross-org access on invoices/vendors/payments/documents/bank txns/reports, upload validation, private document access |
| Unit – AI service | pytest | Textract mapper with recorded sample responses, pagination via botocore Stubber, error mapping, Bedrock output validation, grounding checks, prompt-injection fixture (invoice text saying "ignore previous instructions") |
| Frontend | Vitest + Testing Library | coordinate conversion, field list, forms (Zod), role-based UI, viewer navigation |
| E2E | Playwright | demo scenario (steps 1–25) against demo adapter; live variant when AWS credentials supplied |
| Live AWS smoke | script `scripts/live_smoke.py` | separate, opt-in, records outcome in verification report |

`npm run test:coverage` measures the three applications (the backend in one run over unit, HTTP and integration tests).

## Test database (decided in session 1A)
The Docker daemon was not available, so integration tests use the Supabase database in the dedicated `invoiceops_test` schema (`DATABASE_URL_TEST`), never `public`. `scripts/test-db-url.cjs` refuses any other target, because the tests truncate tables. `npm run test:integration -w apps/backend` applies pending migrations to that schema first. A local `docker-compose.test.yml` database can replace it later (port 54329).

## Non-AWS mode (implemented; cases TC-LOC-* in docs/23; accuracy in docs/32)
Two modes are tested. Existing AWS-mode and demo-mode suites run unmodified after every Phase 10 session. New tests: Python (config matrix, no AWS client or credential lookup in `no` mode, hard time limit with a hung child, client-disconnect kill, page limit, concurrency, no-disk audit-hook test, extractor cases, geometry and confidence rules), NestJS (synchronous result skips polling, idempotent save, lease lost, restart, failure transaction, retry without re-upload, `LOCAL_OCR` source) and frontend labels. The no-disk and no-network assertions are automated, not manual. Accuracy is measured per mode on the labelled set and reported with set size and limitations (never claimed as 100 percent).
## Coverage targets
Core financial modules (validation, allocation, reconciliation, state transitions) ≥ 90% line coverage; overall backend ≥ 70%. Targets are goals; actual coverage reported from tool output.

`npm run test:coverage` measures the three applications (the backend in one run over unit, HTTP and integration tests).

## Test data
Deterministic fixtures in `database/seed` and `services/ai-document-service/tests/fixtures` (fictional vendors/GSTINs, recorded Textract-shaped JSON marked as synthetic).

## Extraction accuracy evaluation
When live credentials exist: run labelled fixtures, report per-field exact-match, set size, limitations. Until then: "not measured".

## CI gate (local script `scripts/verify.ps1`)
enum sync check → lint → typecheck → unit → integration → AI-service tests → frontend tests → build. Results pasted into the final verification report.

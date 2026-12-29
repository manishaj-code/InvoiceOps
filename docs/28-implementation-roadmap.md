# 28 – Implementation Roadmap

Priority principle (master §2.8 I): get the **P0 happy path** working end-to-end first, then breadth. App stays runnable after each phase.

| Phase | Scope | Exit criteria |
|---|---|---|
| 0 | Specs, compliance report, review | Docs reviewed; gaps resolved (this phase) |
| 1 | Monorepo, Vite+Tailwind+shadcn app shell, NestJS skeleton + Swagger + health, FastAPI skeleton + auth + health, Prisma schema + first migration, env, Docker Compose, git init | `docker compose up` serves 3 healthy services; migration applies to the DB (requires Supabase creds, else local test Postgres labelled) |
| 2 | Auth (JWT, RBAC, org scoping, TenantPrisma, audit), org/users, seed, dashboard APIs + UI | Login by 3 roles; isolation tests pass |
| 3 | Upload + storage + checksum, Invoice list/detail shell, viewer, ProcessingJob table + worker skeleton | Upload persists doc; job visible |
| 4 | Textract client (async+pagination, staging), mapper, Bedrock normaliser, demo adapter, persistence, traceability UI | Extraction visible with highlights (stub/demo/live labelled) |
| 5 | Validation engine, duplicates, corrections + audit | Validation & duplicate tests pass |
| 6 | Vendors, payments, allocations, balances | Allocation tests (incl. concurrency) pass |
| 7 | CSV import, matching engine, manual reconciliation, reversals | Reconciliation tests pass |
| 8 | Approvals, review queue, reports + CSV/XLSX | Approval tests pass |
| 9 | Full test suite, security review, E2E demo, docs update, final verification & limitations reports | Demo script runs on demo adapter; live AWS result recorded honestly |

## Ordering within phases
Backend domain + tests first for financial logic (validation, allocation, matching), then API, then UI.

## Blocking inputs needed from the user (only when reached)
Supabase project credentials (Phase 1 DB migration, Phase 3 storage), AWS credentials + Bedrock model choice + S3 bucket (Phase 4 live verification), client jurisdiction/currency confirmation (assumptions A1–A2), confirmation of A9 (Accountant payment recording).

## Development checklist
Maintained in `docs/development-checklist.md` (created in Phase 1).

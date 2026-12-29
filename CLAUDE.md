# InvoiceOps – project instructions

AI invoice processing & payment reconciliation POC. Requirements: `Requirement/InvoiceOps_Master_Prompt_Revised_v2.md` (§2.8 is authoritative on conflicts). UI reference: the screenshot in `Requirement/`.

## How the user starts work
The user types short commands. Interpret them like this:
- `start phase-N` (e.g. "start phase-1", "start phase 3") → run the **next unfinished session** of phase N from `docs/plan/progress-tracker.md`. If every session of that phase is done, say so and name the next phase.
- `start 1A` / `start session 4C` → run that exact session.
- `next` / `Next` / `continue` → run the next unfinished session overall (first `[ ]` or `[~]` entry in the tracker's Sessions list). This is the user's normal way to work: never ask "which session?" – pick it yourself and state it in one line.
- `status` → summarise the tracker (done / in progress / next) in a few lines; do not build anything.
- `start phase-0` → Phase 0 (specs) is already complete; say so and point to the next session.

## Mandatory protocol for every session
Follow `docs/plan/README.md` "Session protocol" exactly:
1. Read `docs/plan/00-conventions-and-contracts.md`, the latest entries of `docs/plan/progress-tracker.md`, and the matching `docs/plan/phase-N-*.md` session section. Read only the spec docs that session lists. Do not re-read the whole master prompt.
2. **Start-of-session gap audit:** run the session's entry check AND re-run the previous session's verification commands (`npm run build`, tests). Compare the previous session's deliverables list in its phase file against what actually exists in the repo (files, routes in Swagger, tables, UI pages). Fix any missing/broken item first and log it in the handoff as "gap fixed". Also grep for `TODO|FIXME|NotImplemented|PIPELINE_NOT_IMPLEMENTED` outside the places the plan explicitly allows.
3. Build only that session's deliverables; no TODO placeholders for in-scope work; stay inside the contracts. If you must change a contract (route, type, fieldKey, enum), edit `00-conventions-and-contracts.md` and every doc that references it in the same session.
4. Run the verification commands and report real results. Never claim a test passed unless it was executed. Never claim live AWS/Supabase success unless a real call succeeded.
5. **End-of-session gap audit (Definition of Done):** every deliverable has code + test + (if user-facing) a UI that calls a real endpoint; no button without a working action; every mutation writes an audit row; every query is org-scoped; every money value uses `Money`; `npm run build` passes for all touched apps; tracker coverage row still accurate; anything intentionally deferred is written in the handoff under "Open issues" **and** added as an explicit item to the session that will do it in `docs/plan/phase-*.md`.
6. Update affected docs, tick the tracker, append a handoff entry, then `git commit` (never commit `.env`).
7. If the session is too large to finish with passing tests, stop at a clean boundary, mark it `[~]` in the tracker with exactly what remains, and let the next `Next` resume it (never skip ahead).
8. End with the report: completed tasks, files created/modified, tests run + results, outstanding issues, next session ID.

## Standing rules
- Stack is fixed (React/TS/Vite/Tailwind/shadcn, NestJS/Prisma, FastAPI/Boto3, Supabase PostgreSQL + Storage, Textract, Bedrock). No substitutions.
- Money only via the `Money` util / Decimal; never floats. Org scoping from JWT only.
- Secrets live in `.env` only; never print or commit them. One exception: per-organisation mailbox passwords for email intake are stored in the database, encrypted with `EMAIL_INTAKE_ENCRYPTION_KEY` from `.env` (contracts §18); never return, log or print them.
- Ask the user only for a blocking credential or business decision, or for approval of a risky operation (see "Development workflow").

---

# Permanent engineering & coding standards

These apply to **every** implementation, modification, refactor, bug fix, integration and feature, inside or outside a planned session. InvoiceOps is a professionally engineered product that teams must be able to maintain, extend, test and deploy, not a quick prototype. **Understand first. Design second. Implement third. Test fourth. Document fifth.**

**Precedence:** `docs/plan/00-conventions-and-contracts.md` stays the source of truth for names, layout, contracts and commands. These standards govern how the work is done. If the two conflict, say so and resolve it explicitly (updating the contracts doc if needed) rather than silently picking one.

## 1. Core principles
Standardised practices; clean, modular, component-based architecture; reusable code and shared utilities; separation of concerns; SOLID where appropriate; DRY; KISS; explicit interfaces and contracts; strong typing and input validation; consistent naming; proper error handling; security first; testable, scalable implementation; clear documentation.

Prioritise correctness, maintainability, security and reliability. Never take the fastest route if it creates poor architecture or technical debt, and never over-engineer a simple requirement.

## 2. No vibe coding
Every implementation needs a clear technical reason. Never:
- write code without understanding the existing architecture, or build on assumptions
- duplicate functions or services, or ignore existing reusable components
- put all business logic in controllers, or create oversized files mixing unrelated responsibilities
- hardcode values that should be configurable
- use mock data to pretend a real integration works (a demo adapter is allowed only where the plan defines it, and its output must be labelled as demo)
- add unnecessary dependencies or abstractions
- suppress errors to make tests pass
- modify unrelated modules without justification
- leave temporary code or debugging statements
- claim success without verification

## 3. Development workflow (every task)
These are steps within a task, not the project phases 1–9.
1. **Understand:** read the relevant source files; understand the architecture, dependencies, affected modules, interfaces, contracts and database schema; identify reusable components.
2. **Plan:** explain the problem (and the root cause for a bug); define the solution; list files to change, side effects and test cases; check it fits the mandatory stack.
3. **Implement:** modular, reusing utilities, following naming conventions, with types, validation and error handling; preserve existing functionality.
4. **Verify:** relevant unit and integration tests, TypeScript type check, Python tests, production builds, database operations where applicable, regression check.
5. **Report:** what was implemented and why; files created and modified; architectural decisions; tests executed with actual results; remaining limitations.

For risky database changes, destructive operations or external production changes, present a plan and get approval **before** executing.

## 4. Modular architecture
Use the established layout in `00-conventions-and-contracts.md` §1. Refactor incrementally; do not restructure to match a generic template.

**NestJS** (`apps/backend/src/<domain>`): organise by business domain; shared guards, decorators, filters, interceptors, pipes, utilities and constants go in `common/`; Prisma access in `prisma/`. Keep controllers, services, DTOs, data access and domain logic separated by responsibility.

**Python** (`services/ai-document-service/app/`): `api` routes only; `services` orchestrate processing; `extractors` handle OCR providers; `normalizers` handle Bedrock structuring; `schemas` define request/response contracts; `validators` enforce data correctness; `core` holds config and shared utilities. Never mix AWS integration, OCR logic, business rules and routes in one file.

**Frontend** (`apps/frontend/src/`): domain-oriented feature modules and reusable components; keep pages, components, hooks, API clients (`services`), types, utilities, state and form validation separate. Keep business logic out of UI rendering; avoid oversized components.

**Ownership:** NestJS owns business workflows and database persistence. Python owns document processing and AI integrations. Prisma owns database access from NestJS. Supabase PostgreSQL is the persistent business database; Supabase Storage holds original invoice documents. JSON files are never the business database.

**Local OCR fallback:** AWS Textract is the primary OCR provider. A Python fallback (PyMuPDF, Tesseract, OpenCV) is optional only if the approved extraction architecture includes it. It currently does not (`docs/06-technology-stack.md` lists Tesseract as not used), so adding one needs explicit approval and a doc update first.

## 5. Reusability
Before writing a function: search for an existing one, check whether it can be extended, and create an abstraction only when justified. Shared functions have one clear responsibility and consistent interfaces. Typical shared utilities: currency normalisation, financial calculations, invoice-number and date normalisation, file validation, error classification, retry handling, CSV parsing, duplicate detection, API response formatting.

## 6. Database
Prisma consistently, with `schema.prisma` maintained and version-controlled migrations. Proper foreign keys, unique constraints and indexes. Transactions for multi-step financial operations. Decimal/Numeric for money. Organisation-level isolation. No unnecessary queries. Handle connection failures; never silently discard database errors. **Never reset or drop production data without explicit approval.**

## 7. APIs and integrations
Clear endpoint names; request DTOs and response contracts; validate all input; correct HTTP status codes; one consistent error and response format (contracts §5–6); authentication and authorisation; API documentation; no internal implementation details exposed. NestJS↔Python uses defined request and response schemas.

## 8. OCR and AI
Separate extraction from normalisation, and Textract from Bedrock. Preserve original extraction results and actual confidence values. Never fabricate fields or bounding boxes. Use validated structured JSON. Handle provider failures with bounded retries. Keep processing traceable. Flag ambiguous financial information for human review. Keep AI output separate from deterministic financial calculations.

## 9. Errors and logging
Every important operation has a meaningful error message, appropriate logging, a correlation or processing ID, error classification, retryability classification and a recovery strategy. Never swallow exceptions. Never log passwords, access tokens or credentials.

## 10. Testing
Every new business feature has appropriate tests (unit, integration, API, database, Python, and frontend where appropriate), covering success and failure. For invoice processing include: valid and invalid documents, missing fields, currency ambiguity, Textract failures, Bedrock failures, duplicate invoices, financial calculation errors, payment allocation and reconciliation mismatches. Never remove or weaken a test to make a build pass.

## 11. Code quality
TypeScript strict mode; Python type hints and Pydantic validation; consistent formatting; clear names; small focused functions; appropriate comments; no unused imports, dead code, unnecessary dependencies, unexplained magic numbers, hardcoded credentials or unexplained TODOs. Split files when responsibilities grow too large; the 400-line limit in contracts §13 is the ceiling, but do not split arbitrarily below it.

## 12. Documentation
For every significant feature update the relevant docs: purpose, architecture, data flow, API contracts, database changes, environment variables, error handling and testing instructions. Keep README and technical docs in step with the actual implementation.

## 13. Change management
Before changing existing behaviour: understand it, identify dependent modules, preserve backward compatibility where required, avoid unrelated refactoring, explain breaking changes, and update tests and docs. Never overwrite working code without understanding its purpose.

## 14. Final quality gate
Before calling any task complete:
- [ ] Architecture understood
- [ ] Implementation plan followed
- [ ] Existing code reused; no unnecessary duplication
- [ ] Modules separated correctly
- [ ] Type safety maintained
- [ ] Input validation and error handling implemented
- [ ] Security requirements followed; no secrets exposed
- [ ] Tests executed successfully
- [ ] Build verified
- [ ] Documentation updated
- [ ] No fabricated success claims

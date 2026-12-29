# 12 – Existing Functionality Preservation

The redesign is presentation and flow only. This document is the contract for what **must not change**. Anything marked *intentional change* is cosmetic and listed so tests and docs can be updated in the same commit.

## 1. Frozen layers (do not modify in R0–R10)
| Area | Frozen | Why |
|---|---|---|
| `apps/backend/**`, `services/ai-document-service/**`, `database/**` | all | no backend/Prisma/AI change in this programme (optional B1 is a separate approval) |
| `apps/frontend/src/services/*` (`api.ts`, `token.ts`, `query-client.ts`, `refresh-money.ts`) | behaviour | envelope handling, token handling, 401 clearing, upload XHR, file downloads |
| `apps/frontend/src/types/*` | shapes | contracts mirror the backend; enums are **generated** (`scripts/gen-enums.mjs`) |
| `features/*/api.ts` | queries, keys, mutations, headers | exception: `useInvoices` gains a conditional `refetchInterval` (R4) |
| `utils/money.ts`, `features/payments/allocation-math.ts`, `utils/format.ts` | logic | exact-cents arithmetic and formatting rules |
| `components/document-viewer/{bbox,pdf,use-pdf-document}.ts` | logic | highlight coordinates, pdf.js integration |
| `features/auth/{AuthProvider,auth-context,guards}.tsx`, `token` flow | logic | session, `useProfile`, `usePermission`, `RequireAuth`, `RequireCapability` |
| `routes/routes.tsx` SCREENS table | paths + capabilities | deep links; only element wrappers may change |

## 2. Routes and capabilities (must remain identical)
`/login`, `/signup`, `/`, `/invoices`, `/invoices/upload`, `/invoices/:invoiceId`, `/reviews`, `/vendors`, `/vendors/:vendorId`, `/payments`, `/payments/new`, `/payments/:paymentId`, `/reconciliation`, `/reconciliation/import`, `/reconciliation/:statementId`, `/reports`, `/settings/users`, `/settings/organization`, `/settings/profile`, `*`. Each keeps its capability (`dashboard.view`, `invoice.view`, `invoice.upload`, `vendor.view`, `payment.view`, `payment.write`, `recon.manage`, `bank.import`, `report.view`, `user.manage`, `org.manage`). Query parameter names stay: invoices (`q, displayStatus, processingStatus, reviewStatus, approvalStatus, paymentStatus, vendorId, from, to, amountMin, amountMax, sort, page`), payments (`q, vendorId, status, allocation, from, to, sort, page`), statements (`state, matchClass, page`), reports (`report, <filters>, page`), reviews (`queue, q, page`). New params (dashboard filters, vendors, users) are additive.

## 3. API endpoints the UI consumes (must keep working unchanged)
| Area | Endpoints (method path) |
|---|---|
| Auth | `POST /auth/signup`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Dashboard | `GET /dashboard/summary`, `/trends`, `/filters` |
| Invoices | `POST /invoices/upload` (multipart, XHR progress), `GET /invoices/upload-limits`, `GET /invoices`, `GET /invoices/:id`, `GET /:id/job`, `GET /:id/activity`, `GET /:id/document`, `GET /:id/document/signed-url`, `POST /:id/process`, `POST /:id/retry` (the list's bulk retry is a client loop of one call per invoice; there is no bulk endpoint), `PATCH /invoices/:id` (corrections with `version`) |
| Extraction/AI | `GET /invoices/:id/extraction`, `GET /extraction/provider` |
| Validation | `GET /invoices/:id/validation`, `POST /invoices/:id/validate` |
| Duplicates | `GET /invoices/:id/duplicates`, `POST /duplicates/:id/decision` |
| Approvals | `POST /invoices/:id/submit`, `/approve`, `/reject`, `/reopen` (Idempotency-Key + version), `GET /approvals`, `GET /approvals/count` (polled) |
| Vendors | `GET/POST /vendors`, `GET /vendors/suggest`, `GET/PATCH /vendors/:id`, `GET /:id/invoices`, `GET /:id/payments`, `POST /:id/deactivate`, `POST /:id/merge`, `POST /invoices/:id/vendor` |
| Payments | `GET/POST /payments`, `GET /payments/:id`, `POST /:id/allocations`, `POST /:id/allocations/:allocationId/reverse`, `POST /:id/void`, `GET /invoices/:id/payments`, `POST /invoices/:id/adjustments` |
| Reconciliation | `POST /reconciliation/preview`, `POST /upload`, `GET /reconciliation`, `GET /:id`, `POST /:id/run`, `POST /:id/match`, `POST /:id/confirm-exact`, `POST /:id/reject-match`, `POST /matches/:matchId/reverse`, `POST /transactions/:id/record-payment` |
| Reports | `GET /reports`, `GET /reports/:type` (preview and export) |
| Users / Org | `GET/POST /users`, `PATCH /users/me`, `PATCH /users/:id`, `GET/PATCH /organization` |

If any call in this list changes during the programme, `00-conventions-and-contracts.md` and every referencing doc must be updated in the same session (CLAUDE.md step 3).

## 4. Business rules that live in the UI and must be preserved
1. **Money:** decimal strings end to end; `parseCents`/`fromCents` BigInt maths; currencies never summed across codes; amounts without a currency shown as plain numbers; allocation rules and overpayment confirmation from `allocation-math.ts`.
2. **Idempotency:** `useIdempotencyKey` on payment create, allocate, confirm-match, approve/reject; key regenerated when the body changes; reset after success where the code does so today.
3. **Optimistic concurrency:** invoice `version` sent with corrections and decisions; stale responses surface as errors, never silently retried.
4. **Approval gating:** Approve disabled when review isn't `REVIEWED`, validation is `INVALID`, or the user submitted it with segregation on (Admin override noted); Reject requires a reason; Reopen needs `invoice.reopen`. The server remains authoritative (422 surfaces).
5. **Editing rules:** edits only when `invoice.correct`, processing `SUCCEEDED` and approval not `APPROVED`.
6. **Extraction honesty:** confidence shown as provider signal; "Not available" when null; thresholds from organisation settings; no fabricated bounding boxes (highlights only where a source exists); `pagesComplete === false` warning; transformation/evidence details.
7. **AI/demo labelling:** `AiModeBanner`, Demo-data note, "Demo AI adapter" badges, "Demo seed record" chips.
8. **Dashboard capability scoping:** payments/reconciliation KPIs and charts absent when the API returns null; Approver sees only what the API returns.
9. **Audit-affecting reads:** opening a document is audited (activity invalidated after document load) – keep the `DocumentPanel` effect.
10. **Upload checks:** file type/size/count from `file-checks.ts` and server limits; duplicate-checksum warnings; rejected files shown with API message.
11. **Bank import:** shown rows must match the mapping being imported (`checked` vs `current` guard); duplicate-file detection; 5 MB/.csv rules.
12. **Reconciliation:** confirm/reject/reverse require reasons where they do today; "Confirm all exact" confirmation; credits flagged for manual review; scores shown as returned.
13. **Reports:** exports audited server-side; filters and totals per currency; export hidden without `report.export`.
14. **Security:** token only via `tokenStore`; no secrets in UI; org scoping comes from the JWT on the server; no client-side role inference from names.

## 5. Accessible names and test hooks to keep (or change deliberately)
Existing tests locate controls by role and accessible name. Keep these unless the *intentional change* column says otherwise; any change is made together with the test update in the same commit.

| Where | Current name/role | Intentional change |
|---|---|---|
| Sidebar | links "Dashboard", "Invoices", "Reviews", "Vendors", "Payments", "Reconciliation", "Reports", "Users", "Organization", "Profile" | "Reviews" → "Review queue" (R1). `approvals.test.tsx:227` matches `/Reviews.*5 waiting/` and must be updated in the same commit (or keep the label "Reviews") |
| Review queue switch | `button` named "Needs review (3)" / "Waiting for approval (n)" with `aria-pressed` (`approvals.test.tsx:234`) | segmented control keeps the **text**; if its role becomes `radio`/`tab` the test query changes with it. Cheapest option: keep `aria-pressed` buttons inside the segmented styling |
| Lists | search inputs labelled "Search", "Search payments", "Search vendors", "Search users", "Search the queue" | keep |
| Invoice table | checkbox "Select all failed invoices on this page", "Select <name>"; `aria-sort` headers; link per row | keep |
| Upload | file input "Choose invoice files"; list `aria-label="Files"` | keep |
| Detail | headings, "Back to invoices" (becomes breadcrumb link with the same name), buttons "Submit for approval", "Approve", "Reject", "Reopen", "Record payment", "Retry processing", "Process" | keep |
| Tabs | "Extracted fields", "Line items", "Validation", "Duplicates", "Payments", "Activity", "Confidence" | tab names keep; count badges are `aria-hidden` + text in tooltip so the accessible name stays the same |
| Loading/Error | `role=status aria-label="Loading …"`, `role=alert` + "Try again" | keep |
| Dialogs | titles ("Approve invoice"…), field "Reason", button labels | title text may gain the entity name; any test that matches the exact title ("Approve invoice") is updated in the same commit (not yet audited test by test; R0 must list them) |
| Reconciliation | table `aria-label="Bank statements"`/"Bank transactions"; buttons "Review row N", "Confirm", "Reject", "Reverse match" | keep |
| Dashboard | region per chart `aria-labelledby`; button "Table" | becomes a segmented "Chart/Table" (the "Table" option keeps its name) |

## 6. Regression guard rails
- Run the full frontend suite at the end of **every** phase; also the two Playwright suites in R4, R5, R8, R10.
- Grep gates (per phase, on changed files): `parseFloat|toFixed|Number\(.*amount` → none; `TODO|FIXME` → none; raw hex/Tailwind palette colours outside tokens/`StatusChip` → none; `console.log` → none.
- A "behaviour parity" table in each handoff: old behaviour → new location of the same behaviour → test name that proves it.
- Rollback: each phase is a commit (or small series) on its own; reverting a phase must leave the app buildable.

## 7. Known pre-existing limitations that stay (not regressions)
`docs/30-known-limitations.md`: single-step approval, no refresh tokens/MFA/SSO, no forgot-password, open sign-up decision pending, demo-adapter default, no FX conversion, credits not auto-matched. The UI does not pretend otherwise (no "forgot password" link, no bulk approval, no notification feed).

## 8. Out of scope
New business features, backend endpoints (unless separately approved), dark theme, localisation beyond the existing `Intl` locale handling, native mobile apps, replacing Recharts/pdf.js/React Query, changing the Python/Textract/Bedrock pipeline.

# InvoiceOps – What It Is, How It Works, How To Use It

> **Status:** proof of concept (POC) for client demonstration, not a production accounting system.
> For the exact state of each feature see `docs/plan/progress-tracker.md`. Deeper detail lives in `docs/` (numbered specs 01–30).

---

## 1. The business problem

Companies receive supplier invoices as PDFs, scans and photos, each in a different layout. Handling them by hand causes:

| Pain | Result |
|---|---|
| Re-typing invoice data | Typing errors, slow processing |
| Same invoice arriving twice | Duplicate payments |
| Wrong totals or tax | Overpaying or compliance trouble |
| Email-based approvals | No audit trail, slow sign-off |
| No view of what is owed | Poor cash planning, missed due dates |
| Matching the bank statement by hand | Hours of reconciliation every month |

## 2. What InvoiceOps does

InvoiceOps automates the whole accounts-payable chain, with a human kept in charge of every decision:

1. **Read** the invoice automatically (AWS Textract OCR + Amazon Bedrock AI).
2. **Check** the numbers with deterministic maths and flag possible duplicates.
3. **Review** the extracted data, with every value linked to its place on the original document.
4. **Approve** through a controlled workflow.
5. **Pay** and allocate payments to invoices.
6. **Reconcile** payments against an imported bank CSV, with explained match suggestions.
7. **Report** and export, with a full audit trail.

**What it is not:** no live bank connection (CSV only), no GST portal integration (GSTIN is only syntax-checked), no accounting-software integration, no claim of 100% OCR accuracy. Confidence values are provider signals, not guarantees.

## 3. Who uses it

| Role | Typical person | Can do | Cannot do |
|---|---|---|---|
| **Admin** | Finance head / owner | Everything: users, organization settings, vendor merge, reopen approved invoices, adjustments, override approval (audited) | – |
| **Accountant** | AP clerk | Upload, correct data, submit for approval, vendors, record payments, bank import and reconciliation, reports | Approve/reject, manage users |
| **Approver** | Manager | View invoices, approve or reject (not their own submission), approval-related dashboard and reports | Upload, edit, pay, reconcile |

Signing up at `/signup` creates a new organization with you as Admin. The Admin adds other users under **Settings → Users**. Every query is scoped to the user's organization.

---

## 4. Architecture

```mermaid
flowchart LR
  U["User browser<br/>React + TS + Vite + Tailwind + shadcn/ui"] -->|"HTTPS REST + JWT"| N["NestJS API + durable worker<br/>(system of record, Prisma)"]
  N -->|Prisma| DB[("Supabase PostgreSQL<br/>business data + audit")]
  N -->|"server-side key"| SS[("Supabase Storage<br/>private bucket: original invoices, bank CSVs")]
  N -->|"internal REST + shared secret"| P["FastAPI AI Document Service<br/>stateless, Boto3"]
  P --> TX["AWS Textract<br/>AnalyzeExpense (OCR)"]
  P --> BR["Amazon Bedrock<br/>field normalisation"]
  P --> S3[("S3 staging bucket<br/>temporary, deleted after success")]
```

### Who owns what

| Component | Location | Responsibility |
|---|---|---|
| **Frontend** | `apps/frontend` | Screens only. Never sees AWS keys, DB keys or secrets. |
| **Backend (NestJS)** | `apps/backend` | Auth, organization scoping, state machines, job queue and worker, validation, duplicates, vendors, payments, reconciliation, approvals, reports, audit log. |
| **AI service (FastAPI)** | `services/ai-document-service` | Stateless gateway to Textract and Bedrock. Never touches the database. |
| **Database** | `database/prisma` | Prisma schema and migrations on Supabase PostgreSQL. |
| **Storage** | Supabase Storage | Original documents, private. |

Backend domain modules: `auth, organizations, users, invoices, extraction, validation, duplicates, vendors, payments, reconciliation, approvals, reports, dashboard, audit, storage`.

### Design rules that matter

- **Money is never a float.** All amounts use `Decimal` through the shared `Money` utility.
- **AI never does the maths.** Bedrock only normalises text fields. Totals, tax and duplicates are deterministic code.
- **Raw OCR, AI-normalised values and human corrections are stored separately**, so the original reading is never lost.
- **Nothing is final without a human.** Match suggestions, duplicate flags and approvals all need a person's decision.
- **Every change writes an audit row.**
- **Demo mode** (`AI_MODE=demo`) uses a labelled demo adapter for the bundled demo invoices. It is flagged "Demo adapter – not live AWS" in the UI and never silently replaces live AWS.

---

## 5. End-to-end workflow

```mermaid
flowchart TD
  A[Upload invoice<br/>PDF / JPG / PNG, up to 10 MB] --> B{Same file<br/>uploaded before?}
  B -->|yes| B1[Warning shown]
  B -->|no| C
  B1 --> C[Stored privately + job queued]
  C --> D[Worker: Textract OCR]
  D --> E[Bedrock normalises fields]
  E --> F[Save fields, line items, taxes<br/>+ confidence + source location]
  F --> G[Validation: totals, tax, GSTIN, dates]
  G --> H[Duplicate detection]
  H --> I[Review: click a field and see it on the document]
  I --> J{Errors or<br/>exact duplicates?}
  J -->|yes| K[Correct data or decide on duplicate] --> I
  J -->|no| L[Submit for approval]
  L --> M{Approver decision}
  M -->|reject, with comment| K
  M -->|approve| N[Record payment and allocate to invoice]
  N --> O[Import bank CSV]
  O --> P[System suggests matches with reasons]
  P --> Q[Human confirms, rejects or matches manually]
  Q --> R[Dashboard, reports, CSV/Excel export, audit trail]
```

### Step 1 – Ingest and extract (automatic)

```mermaid
sequenceDiagram
  participant FE as Browser
  participant API as NestJS API
  participant W as Worker
  participant AI as FastAPI
  participant AWS as Textract / Bedrock
  FE->>API: Upload invoice
  API->>API: Store original, create Invoice + ProcessingJob (QUEUED)
  API-->>FE: Invoice id
  W->>API: Claim job (leased, crash-safe)
  W->>AI: Send document bytes
  AI->>AWS: Textract AnalyzeExpense
  AWS-->>AI: Raw fields, lines, confidence, boxes
  W->>AI: Normalise
  AI->>AWS: Bedrock (no invented values)
  W->>W: Save fields, run validation + duplicate checks
  W->>API: Status SUCCEEDED, review NEEDS_REVIEW
```

The job survives restarts. Failures show a reason and a **Retry** button.

### Step 2 – Validate and de-duplicate (deterministic)

- **Validation** checks mandatory fields, line maths (`qty × price − discount = line total`), sum of lines = subtotal, tax components = tax total, grand total, currency consistency, and India GST rules (CGST = SGST, GSTIN format and checksum). Result is `VALID`, `WARNING`, `NEEDS_REVIEW` or `INVALID`. **INVALID blocks approval.**
- **Duplicate detection** finds: identical file (checksum), same vendor + same invoice number, and "potential" duplicates (similar number, same amount, near date). It never auto-rejects. The reviewer **confirms** or **dismisses**. A confirmed duplicate blocks approval.

### Step 3 – Review and correct

On **Invoice Details** the document viewer and the extracted fields sit side by side. Clicking a field highlights its source region. Low-confidence fields are highlighted. Edits keep the original value in history.

### Step 4 – Approval

```mermaid
stateDiagram-v2
  [*] --> UPLOADED
  UPLOADED --> QUEUED
  QUEUED --> PROCESSING
  PROCESSING --> SUCCEEDED
  PROCESSING --> FAILED
  FAILED --> QUEUED: retry
  SUCCEEDED --> NEEDS_REVIEW
  NEEDS_REVIEW --> REVIEWED: submit for approval
  REVIEWED --> APPROVED: approver approves
  REVIEWED --> REJECTED: approver rejects (comment required)
  REJECTED --> NEEDS_REVIEW: correct and resubmit
  APPROVED --> NEEDS_REVIEW: admin reopens (reason required)
```

Rules: the approver cannot approve their own submission (Admin may override, audited). Approved invoices cannot be edited without an Admin reopen. Approval never marks an invoice as paid.

### Step 5 – Payments

Record a payment, then allocate it to one or more approved invoices (partial payments supported). Payments can be reversed or voided with a reason. An Admin can add adjustments to an invoice.

> **Outstanding = approved amount − allocated payments − approved adjustments.** "Paid" is derived from allocations only.

### Step 6 – Bank reconciliation

1. **Import** a bank CSV, choose the column mapping, preview, and confirm. Duplicate rows and re-imports are skipped.
2. The engine scores each outgoing bank transaction against recorded payments (payment reference, invoice number, exact amount, vendor name, date) and classifies it as **Exact, Probable, Partial, Amount mismatch, Possible duplicate payment** or **Unmatched**.
3. Each suggestion shows its **reasons**. A person confirms, rejects, matches manually, splits, or reverses. Nothing is final until confirmed.

### Step 7 – Visibility

The **Dashboard** shows KPIs and charts. **Reports** (ten of them) can be filtered and exported as CSV or Excel. The **audit log** records who did what and when.

---

## 6. How to use it (quick start for a new user)

### Run it locally

Requirements: Node 24, Python 3.13, a Supabase project (see `docs/24-deployment-guide.md`).

```
copy .env.example .env        # fill in values; never commit .env
npm install
npm run setup:ai
npm run prisma:generate
npm run prisma:migrate
npm run seed                  # optional: fictional demo organization
```

Then on Windows double-click **`start.bat`**. It opens the three services and the app. Or run them separately:

```
npm run dev:backend    # http://localhost:3000/api   (Swagger: /api/docs)
npm run dev:frontend   # http://localhost:5173
npm run dev:ai         # http://localhost:8000/health
```

Docker alternative: `docker compose up --build` (frontend :8080). The Docker images have not been built or run yet.

### Sign in

- **Empty organization:** open `/signup`.
- **Demo data:** sign in as `admin@`, `accountant@` or `approver@demo.invoiceops.test` with the password in `SEED_DEMO_PASSWORD` (default `Demo#12345`, demo only).

### Daily use, by role

| You are | Do this |
|---|---|
| **Accountant** | **Invoices → Upload**, then watch the processing status. Open the invoice, check fields against the document, correct, resolve validation errors and duplicate warnings, then **Submit for approval**. Afterwards **Payments → New**, allocate, and **Reconciliation → Import** the bank CSV and confirm matches. |
| **Approver** | Open **Reviews** (the badge shows your waiting items). Open an invoice, check it, then **Approve**, or **Reject** with a comment. |
| **Admin** | Everything above, plus **Settings → Users / Organization**, vendor merge/deactivate, adjustments, reopen. |

### Keyboard shortcuts

`Ctrl/Cmd + K` search · `g` then `d` Dashboard, `i` Invoices, `r` Reviews, `v` Vendors, `p` Payments, `c` Reconciliation, `e` Reports, `u` Users, `o` Organization · `?` shows the list.

### Screens

| Path | Screen |
|---|---|
| `/` | Dashboard |
| `/invoices`, `/invoices/upload`, `/invoices/:id` | List, upload, detail with viewer |
| `/reviews` | Review/approval queue |
| `/vendors`, `/vendors/:id` | Vendor list and detail |
| `/payments`, `/payments/new`, `/payments/:id` | Payments |
| `/reconciliation`, `/reconciliation/import`, `/reconciliation/:id` | Bank reconciliation |
| `/reports` | Ten reports with export |
| `/settings/users`, `/settings/organization`, `/settings/profile` | Settings |

### Verify the build

```
npm run verify        # enums, lint, typecheck, all tests, build
npm run test:e2e      # Playwright end-to-end including the 25-step demo
```

---

## 7. Known limitations (honest list)

- Live AWS was verified only on 7 generated clean PDFs (64/64 labelled values exact). Real supplier invoices, scans, photos and rotated pages are not yet verified.
- Single-step approval only. No SSO, MFA or refresh tokens.
- Bank data is CSV only. Multi-currency payments must match the invoice currency, with no FX conversion.
- Tax logic is generic plus India GST. GSTIN is checked for syntax only, with no registry lookup.
- Tenant isolation is application-level (no row-level security policies).
- Open sign-up is enabled. Decide whether to restrict it before any public deployment.
- Not security-audited and not compliance-certified.

Full list: `docs/30-known-limitations.md`.

## 8. Where to read more

| Topic | Document |
|---|---|
| Overview and priorities | `docs/01-project-overview.md` |
| Architecture and sequences | `docs/05-system-architecture.md` |
| Validation rules | `docs/13-invoice-validation.md` |
| Duplicates | `docs/14-duplicate-detection.md` |
| Approval states | `docs/17-approval-workflow.md` |
| Reconciliation engine | `docs/16-payment-reconciliation.md` |
| Roles and permissions | `docs/21-role-permission-matrix.md` |
| User guide / demo guide | `docs/26-user-guide.md`, `docs/27-client-demo-guide.md` |
| Build progress | `docs/plan/progress-tracker.md` |

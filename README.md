# InvoiceOps

Proof of concept for AI invoice processing and payment reconciliation.

## Status (read this first)
This is a POC under construction; `docs/plan/progress-tracker.md` says exactly what exists.
Today: sign-up (creates an organization with you as its admin) and sign-in with role-based navigation, seeded demo data, the dashboard, user, organization and profile
settings, invoice upload and list, invoice detail with the document viewer, and the extraction pipeline
(storage → Textract → Bedrock normalization → saved fields, line items and taxes) with its durable worker
and the invoice page showing extracted fields, line items and confidence scores linked to their place on
the document. Reviewers can correct fields and line items (the original reading is kept), see validation
results and possible duplicates, and submit an invoice for approval. Vendors can be listed, edited,
deactivated, merged and linked to invoices; payments can be recorded, allocated, reversed and voided, and
an administrator can add adjustments to an invoice. Bank statements can be imported, matched to
payments and reviewed, with the reasons for every suggestion. Approvers approve or reject from the
invoice page, an administrator can reopen, the review queue shows what is waiting for the signed-in
user, and ten reports can be previewed and downloaded as CSV or Excel. No live AWS call
has succeeded yet. `AI_MODE=demo` output is always labelled as demo, handles only the bundled demo
invoices, and is never a silent fallback from live.

## Choosing the pipeline: `AWS_LIVE`
One line in `.env` (read by the backend and the AI service) selects how documents are read:

| `AWS_LIVE` | Documents are read by |
|---|---|
| `yes` | AWS Textract and Bedrock (needs the `AWS_*` values) |
| `no` | the local pipeline: PDF text layer plus OCR, in memory, no AWS account or credentials |
| empty | the `AI_MODE` setting, exactly as before |

Anything else stops the service at boot. The local pipeline reads digital PDFs, scans and images,
finds the header fields, totals and line-item tables, and marks every amount, date, code and
identifier it recognised by OCR for review. It is less accurate than Textract on difficult
documents; measured results and limits are in `docs/32-local-extraction-accuracy.md`, the design
in `docs/31-non-aws-processing-mode.md`. The database needs `npm run prisma:migrate` once for the
new enum values. `npm run setup:ai` installs the local libraries; the Docker image includes them
unless built with `--build-arg INSTALL_LOCAL=no`.

Bank imports need the storage bucket to accept CSV. On a project whose bucket was created before
reconciliation, run `node scripts/storage-check.mjs --allow-csv` once.

## AI Assistant
Open **AI Assistant** in the sidebar, drop invoices (PDF, JPG, PNG) and optionally one bank statement CSV, and the app extracts the invoices, proposes which bank debit paid which invoice (proposals only, nothing is confirmed or paid), and gives you one Excel file with every extracted detail. More files can be attached or dropped into the conversation at any time, each upload showing its progress and what was read. Without a statement it tells you to reconcile manually and still gives the Excel file. It is also a chat: ask about your uploaded files (status, the Excel file, why an invoice needs review, possible duplicates) search invoices by state, vendor, amount, currency or date; open everything about one invoice (tax, approver, payments, bank match, document); list, count and total bank transactions, follow up with "that payment", and see the reconciliation history; ask for figures such as overdue, outstanding, paid, pending reconciliation, expenses by vendor, monthly trends, period comparisons, match rate and top vendors, and for definitions such as paid versus reconciled; submit or approve an invoice, find and confirm bank matches, or record and allocate a payment from its card, compare a bank row with invoices side by side, match by hand, unmatch and split one payment across invoices, each only after you confirm; answers come from your organization's own records. It works with AWS on (a language model reads the question) and AWS off (built-in rules, no AWS call), and the screen says which. Admin and Accountant only. Details, limits (ASSISTANT_MAX_INVOICES) and limitations: docs/33-ai-assistant.md.

## Screenshots
Captured at 1366 px with the demo seed data (demo adapter, not live AWS).

| Dashboard | Invoice list |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Invoice list](docs/screenshots/invoices.png) |

| Invoice detail | Reconciliation |
|---|---|
| ![Invoice detail](docs/screenshots/invoice-detail.png) | ![Reconciliation](docs/screenshots/reconciliation.png) |

## Layout
| Path | Contents |
|---|---|
| `apps/backend` | NestJS API (business workflows, persistence) |
| `apps/frontend` | React + Vite web app |
| `services/ai-document-service` | FastAPI gateway to Textract and Bedrock |
| `database/prisma` | Schema and migrations (Supabase PostgreSQL) |
| `docs` | Specifications and execution plan |

## Setup
Needs Node 24, Python 3.13, and a Supabase project (see `docs/24-deployment-guide.md`).

```
copy .env.example .env      # fill in values; never commit .env
npm install
npm run setup:ai            # creates the Python virtualenv
npm run prisma:generate
npm run prisma:migrate      # applies migrations; never resets data
```

## Demo data
```
npm run seed                # adds the fictional demo organization; safe to rerun
npm run seed:reset          # DELETES the demo organization's business data, then reseeds
npm run gen:demo-assets     # rebuilds demo/invoices/*.pdf and demo/bank/*.csv
```
To start with an empty organization, open `/signup`. For the demo data, sign in as `admin@`, `accountant@` or `approver@demo.invoiceops.test` with the password in
`SEED_DEMO_PASSWORD` (default `Demo#12345`; demo only, never use it for a real deployment).

## Run locally
On Windows, double-click `start.bat` (or run `.\start.bat`). It does any missing first-run install, opens
the three services in their own windows and opens the app in the browser. It does not run migrations or
seed data. Close the three windows to stop.

Or start each in its own terminal:

```
npm run dev:backend         # http://localhost:3000/api  (Swagger at /api/docs)
npm run dev:frontend        # http://localhost:5173
npm run dev:ai              # http://localhost:8000/health
```

For local (non-Docker) runs set `AI_SERVICE_URL=http://localhost:8000`.

## Run with Docker
```
docker compose up --build   # frontend :8080, backend :3000, ai :8000 (loopback only)
```
The images have not been built or run yet (no Docker daemon was available); only
`docker compose config` has been validated.

## Checks
```
npm run verify              # enums, lint, typecheck, all tests, build
npm run test:e2e            # Playwright: axe on every route, viewport matrix, shortcuts, then the 25-step demo (demo adapter, test schema only; run npm run build first; refuses to start while ports 3000, 5173 or 8000 are in use)
npm run live:accuracy       # demo PDFs through a running backend + live AI service, compared with demo/invoices/labels.json
npm run test:coverage       # coverage of backend, frontend and AI service
node scripts/secret-scan.mjs  # after a build: .env secrets in the bundle, tracked files or logs
```
`test:backend` includes integration tests that need network access to the test database
(`DATABASE_URL_TEST`). After changing Prisma enums run `npm run gen:enums`.
# InvoiceOps

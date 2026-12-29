# 00 – Initial Repository Analysis (Phase 0.1)

Date: 2026-12-14

## Finding
**This is a new (greenfield) repository.** There is no git history, no source code, no `package.json`, no Prisma schema, no migrations, no environment files and no README.

| Inspected item | Result |
|---|---|
| Directory structure | Only `Requirement/` exists |
| README / package.json / dependencies | None |
| Source code, schema, migrations | None |
| Env configuration | None |
| Existing integrations | None |
| Reusable components / broken features / unused code | None |
| Git repository | Not initialised (to be initialised in Phase 1) |

Requirement inputs:
- `Requirement/InvoiceOps_Master_Prompt_Revised_v2.md` – authoritative master prompt (section 2.8 overrides on conflicts).
- `Requirement/XFaLN…jpg` – UI reference screenshot.

## UI reference screenshot – observations
The screenshot shows a split-screen invoice detail page:
- Left sidebar: Dashboard, Invoices, Reviews (badge count), Vendors, Reports, Settings. (A duplicated "Vendors" and a "Sync" entry appear in the image; the master prompt's sidebar is authoritative: Dashboard, Invoices, Reviews, Vendors, Payments, Reconciliation, Reports, Settings.)
- Header: back link, filename, chips ("Needs review", "87% confidence", "Trusted"), actions "Mark as Paid", "Approve", "…".
- Left panel: document viewer toolbar (page n/N, zoom −/+, fit, target, download) with blue bounding boxes and connector dots to fields.
- Right panel tabs: Extracted fields, Line items (count), Activity, Confidence; fields grouped Invoice / Vendor / Bill To / Line items with per-field confidence % and green check.
- A "Traceable to source" callout.

Deliberate deviations from the screenshot (per master prompt §2.8 D / Module 7):
1. The invoice-wide **"87% confidence"** and **"Trusted"** chips will **not** be reproduced as accuracy claims. The header shows review status and counts (fields needing review, validation result) instead.
2. **"Mark as Paid"** is not a status toggle. Payment is recorded via an explicit payment + allocation workflow, only for approved invoices.
3. Per-field confidence is shown only when Textract returned it; otherwise "Not available".
4. All branding is original (InvoiceOps wordmark drawn in-app); no third-party logo is copied. The sample invoice vendor in the screenshot is not reused.

## Environment (developer machine)
Node 24.13, npm, Python 3.13, Docker CLI, Git 2.34 present. AWS and Supabase credentials: **not provided** → live Textract/Bedrock/Supabase cannot be verified until supplied; see `docs/technology-compliance-report.md`.

## Proposed structure
Monorepo per master prompt §10 (`apps/frontend`, `apps/backend`, `services/ai-document-service`, `database`, `docs`, `infrastructure`, `scripts`) using npm workspaces.

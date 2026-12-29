# 01 – Project Overview

## Product
**InvoiceOps** – an AI-powered invoice processing and payment reconciliation platform. A functional client-demonstration **POC**, not a production accounting system.

## Problem
Businesses receive invoices as PDFs, scans and images in many layouts. Manual entry causes errors, duplicates, wrong tax, slow approvals, poor visibility of outstanding payables and manual bank reconciliation.

## Solution summary
1. Upload invoices (PDF, scanned PDF, JPG, PNG) to private storage.
2. A durable job runs **AWS Textract AnalyzeExpense** (async for PDFs) through a stateless Python service.
3. **Amazon Bedrock** normalises Textract-derived fields (never invents values, never produces coordinates or confidence).
4. NestJS persists raw OCR evidence, normalised values and user corrections **separately**, with provenance.
5. Deterministic Decimal-based validation and duplicate detection run in NestJS.
6. Humans review with source-document traceability (click a field → highlighted region), then approve/reject.
7. Payments are recorded and allocated to approved invoices; bank CSVs are imported and matched with explainable weighted rules; humans confirm.
8. Dashboard, reports, CSV/Excel export and an audit trail provide visibility.

## What it is not
- Not a bank connection (manual CSV only).
- Not a GST portal integration (GSTIN is syntax-checked only).
- Not an accounting-system integration.
- No claim of 100% accuracy; confidence is a provider signal, not a probability.

## Services
| Service | Tech | Role |
|---|---|---|
| frontend | React, TS, Vite, Tailwind, shadcn/ui | UI |
| backend | NestJS, Prisma | System of record, workflows, worker |
| ai-document-service | FastAPI, Boto3 | Stateless Textract/Bedrock gateway |
| database | Supabase PostgreSQL | Persistence |
| storage | Supabase Storage (private) + S3 staging (private) | Documents |

## Feature status taxonomy (used across docs)
`Implemented & Tested` · `Implemented but Not Live-Verified` · `Demo-Only` · `Planned` · `Not Implemented`. Initial status of every feature is **Planned**; see `29-requirements-traceability-matrix.md`.

## Priorities
P0: auth, upload/storage, Textract, extraction review, traceability, validation, approval, payment/allocation, CSV reconciliation, audit. P1: vendors, dashboard charts, reports/export, advanced duplicates, filters. P2: multi-step approval policies, advanced tax config, more CSV formats, analytics.

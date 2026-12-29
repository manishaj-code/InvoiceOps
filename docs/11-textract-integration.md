# 11 – Textract Integration

## API selection
| Situation | API |
|---|---|
| PDF (any page count) | Async: `StartExpenseAnalysis` + `GetExpenseAnalysis` (input must be an **S3 object**) |
| JPG/PNG ≤ sync limit, single page | Optional sync `AnalyzeExpense` (bytes) when `TEXTRACT_SYNC_FOR_IMAGES=true`; default **async for everything** for one predictable path |

## Verified AWS facts (official docs, read 2026-12-16)
| Topic | Fact |
|---|---|
| `StartExpenseAnalysis` | S3 input only. `ClientRequestToken` 1–64 chars `[a-zA-Z0-9-_]`, valid 7 days; reuse with different parameters → `IdempotentParameterMismatchException`. `JobTag` 1–64 chars `[a-zA-Z0-9_.\-:]` |
| `GetExpenseAnalysis` | `MaxResults` 1–20; `JobStatus` `IN_PROGRESS`, `SUCCEEDED`, `FAILED`, `PARTIAL_SUCCESS`; `Warnings[]` = `{ErrorCode, Pages[]}`; results retrievable for 7 days |
| Limits (async) | JPEG/PNG ≤ 10 MB; PDF ≤ 500 MB and 3000 pages; no password-protected or XFA PDFs; images ≤ 10000 px per side |
| Fields | `Currency {Code, Confidence}` sits on the expense field; GST/VAT/PAN/ABN numbers have their own summary types (`VENDOR_GST_NUMBER`, `RECEIVER_GST_NUMBER`, …); anything else is `OTHER` |

Sources: `docs.aws.amazon.com/textract/latest/APIReference/API_StartExpenseAnalysis.html`, `…/API_GetExpenseAnalysis.html`, `…/dg/limits-document.html`, `…/dg/invoices-receipts.html`. Region quotas were not checked.

## Flow
1. Worker sends document bytes to FastAPI start endpoint.
2. FastAPI `put_object` to `s3://$TEXTRACT_S3_BUCKET/staging/{jobToken}/{sha256}.{ext}` (private bucket, SSE enabled, region = Textract region).
3. `start_expense_analysis(DocumentLocation={S3Object}, ClientRequestToken=jobToken, JobTag=invoiceId)`; return `JobId`.
4. NestJS persists `providerJobId`, `stage=POLL_TEXTRACT`, deadline **before** first poll.
5. Poll: `get_expense_analysis(JobId, MaxResults=…, NextToken)`; loop NextToken until none; status `IN_PROGRESS` → return to worker (worker reschedules with exponential backoff 2s→30s, jittered, until deadline).
6. `SUCCEEDED` / `PARTIAL_SUCCESS` → full raw pages returned and persisted (JSON in `InvoiceExtraction.rawResponse`; large payloads stored in Supabase Storage with versioned reference). `FAILED` → `StatusMessage` stored.
7. After results persisted, worker calls staging delete. Failure retention: object kept up to 24 h (S3 lifecycle rule on `staging/` prefix as backstop).

## IAM (least privilege, example)
```json
{ "Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Action":["textract:StartExpenseAnalysis","textract:GetExpenseAnalysis","textract:AnalyzeExpense"],"Resource":"*"},
 {"Effect":"Allow","Action":["s3:PutObject","s3:GetObject","s3:DeleteObject"],"Resource":"arn:aws:s3:::BUCKET/staging/*"}]}
```
Textract reads the S3 object using the **caller's** credentials, so the same principal needs `s3:GetObject`. Bucket: block public access, SSE, lifecycle expiry on `staging/`. Use IAM role/temporary credentials when deployed; static keys only for local dev.

## Persisted evidence
`providerJobId`, `operation`, `providerMode`, request/finish timestamps, `warnings` (Textract `Warnings`), `pagesComplete`, `DocumentMetadata.Pages`, raw JSON.

## Status
Client, mapper and demo adapter implemented in session 4A. Tests use botocore Stubber (stubbed, no AWS call). **Live-verified on 2026-12-18 (session 9B) on 7 generated demo PDFs only** (`live_smoke.py`, `npm run live:accuracy`, docs/04); the 2026-12-16 attempt had stopped at the S3 upload with `ExpiredToken`. Not tried on real supplier invoices, scans or rotated pages.

## Errors returned to the backend
Envelope `error.details.retryable` drives the worker's retry decision.
| Code | HTTP | Meaning |
|---|---|---|
| `PROVIDER_UNAVAILABLE` | 503 | throttling, limits, 5xx, network – retry |
| `PROVIDER_REJECTED` | 422 | bad document, access denied, expired credentials, other 4xx – do not retry |
| `AWS_NOT_CONFIGURED` | 503 | live mode without region, credentials or bucket – do not retry |
| `DEMO_NO_FIXTURE` | 422 | demo mode and not a bundled demo invoice – do not retry |
Messages carry the provider's error code only, never ARNs or bucket names.

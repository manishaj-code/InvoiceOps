# 05 – System Architecture

## Context diagram
```mermaid
flowchart LR
  U[User Browser<br/>React SPA] -->|HTTPS REST + JWT| N[NestJS API + Worker]
  N -->|Prisma pooled| DB[(Supabase PostgreSQL)]
  N -->|service-role key, server-side| SS[(Supabase Storage<br/>private bucket)]
  N -->|internal REST + shared secret| P[FastAPI AI Document Service<br/>stateless]
  P -->|Boto3| TX[AWS Textract]
  P -->|Boto3| BR[Amazon Bedrock]
  P -->|Boto3| S3[(S3 staging bucket<br/>private)]
  N -.->|stage/delete via P or scoped role| S3
```

## Ownership rules
1. **NestJS** = system of record: auth, org scoping, lifecycle state machines, jobs, validation, duplicates, payments, reconciliation, approvals, reports, audit.
2. **FastAPI** = stateless gateway to Textract/Bedrock/S3 staging. Never touches PostgreSQL. Returns typed (Pydantic) results.
3. **Frontend** never sees AWS keys, Supabase service-role key, JWT secret or internal secret.
4. Internal calls: `X-Internal-Secret` header (constant-time compare) + short timeouts; AI service not published in Docker Compose ports beyond the internal network (only mapped to localhost for dev).

## Processing sequence
```mermaid
sequenceDiagram
  participant FE as React
  participant API as NestJS API
  participant ST as Supabase Storage
  participant DB as PostgreSQL
  participant W as NestJS Worker
  participant AI as FastAPI
  participant AWS as Textract/S3/Bedrock
  FE->>API: POST /invoices/upload (multipart)
  API->>ST: store original (private)
  API->>DB: Invoice+Document+ProcessingJob(QUEUED) [tx]
  API-->>FE: 201 invoice id
  W->>DB: claim job (FOR UPDATE SKIP LOCKED, lease)
  W->>ST: download bytes (authorized)
  W->>AI: POST /internal/textract/expense-jobs (bytes, hint) 
  AI->>AWS: put S3 staging object, StartExpenseAnalysis
  AI-->>W: providerJobId
  W->>DB: persist JobId + stage=POLL_TEXTRACT
  loop bounded backoff
    W->>AI: GET /internal/textract/expense-jobs/{id}
    AI->>AWS: GetExpenseAnalysis (all pages via NextToken)
  end
  AI-->>W: complete raw pages + mapped fields
  W->>DB: persist raw JSON, InvoiceExtraction, InvoiceField, LineItems
  W->>AI: POST /internal/bedrock/normalize
  AI->>AWS: Converse/InvokeModel
  AI-->>W: validated normalization + provenance
  W->>DB: persist normalized values; run validation + duplicates
  W->>AI: DELETE staging object (after success)
  W->>DB: processingStatus=SUCCEEDED, reviewStatus=NEEDS_REVIEW
```
Because FastAPI is stateless, the *bytes* of the document are sent from NestJS to FastAPI over the internal network on the start call (never a public URL, no shared long-lived credentials); FastAPI stages them to S3. Max size is bounded by upload limit (10 MB default).

## Durable worker
- Table `ProcessingJob` with `status`, `stage`, `attempts`, `nextRunAt`, `leaseUntil`, `lockedBy`, `providerJobId`, `lastError`.
- Worker loop (in-process NestJS provider with a self-rescheduling timer, so passes never overlap; job times use the application clock) claims due jobs via `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)`.
- On crash, expired lease makes the job claimable; stages are idempotent (stage resumes from persisted `stage`; Textract JobId persisted **before** polling; `ClientRequestToken` = job id to make `StartExpenseAnalysis` idempotent).
- Max timeout per job (default 10 min of provider polling) → FAILED with message; manual retry creates a new attempt.

## Deployment topology (POC)
Docker Compose: `frontend` (nginx static), `backend` (NestJS API+worker), `ai-service`. DB and Storage are Supabase-hosted. Optional `docker-compose.test.yml` with local Postgres solely for isolated automated tests (clearly labelled).

## Non-AWS processing mode (implemented, docs/31)
`AWS_LIVE=no` swaps only the FastAPI provider; storage, jobs and persistence are unchanged. NestJS downloads the original from Supabase Storage and posts the bytes to `POST /internal/local/extractions`; Python extracts in memory (child process with a hard time limit) and returns the complete `ExpenseResult` (`providerMode: LOCAL`) in that response; the worker saves it with the existing idempotent store and moves straight to `NORMALIZE` (recorded `UNAVAILABLE`), skipping `POLL_TEXTRACT`. Nothing is staged, no AWS client exists, and no document data touches local disk. Full design, failure handling and limits: docs/31.
## Demo adapter
`AI_MODE=live|demo`. In `demo`, the FastAPI service uses a separate `DemoTextractClient`/`DemoBedrockClient` that return fixture-derived results **flagged `provider: "DEMO"`** on every response; NestJS persists the flag; UI shows a persistent "Demo adapter – not live AWS" banner on affected invoices. No code path silently falls back from live to demo.

## Cross-cutting
Standard response envelope `{ data, meta, error }`; global exception filter; request ID middleware; Throttler; helmet; CORS allow-list; Swagger at `/api/docs`.

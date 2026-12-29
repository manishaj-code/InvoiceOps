# 24 – Deployment Guide

## Prerequisites
Docker + Compose, Node ≥ 20 (dev machine has 24), Python ≥ 3.11, Git. **External accounts needed for live mode** (not yet provided): Supabase project, AWS account with Textract + Bedrock model access + S3 staging bucket.

## Supabase setup
1. Create project; copy **from the dashboard** (Project → Connect) the pooled connection string (→ `DATABASE_URL`) and the direct/session string (→ `DIRECT_URL`). Do not hand-assemble hostnames. For a transaction-mode pooler, Prisma needs the pooler flag documented by Prisma/Supabase for the pinned Prisma version.
2. Storage → create **private** buckets `invoiceops-documents` (invoices + bank CSVs). No public policies. `node scripts/storage-check.mjs --create-bucket` creates the configured bucket as private; without the flag it only reports.
3. Settings → API → copy `SUPABASE_URL` and the service-role key (server only).
4. Run `npx prisma migrate deploy --schema database/prisma/schema.prisma` (uses `DIRECT_URL`).
5. Seed demo data: `npm run seed` (flags `isDemo=true`).

## AWS setup
1. Region supporting Textract AnalyzeExpense and the chosen Bedrock model (verify in AWS docs).
2. Create private S3 bucket (block public access, SSE-S3/KMS, lifecycle expire `staging/` after 1 day).
3. IAM policy per docs 11 and 12; use an IAM role (ECS/EC2/App Runner) in AWS, or temporary credentials locally.
4. (Live-verified 2026-12-18) In `us-east-1` use the inference-profile ID `us.amazon.nova-2-lite-v1:0`; the bare `amazon.nova-2-lite-v1:0` is rejected with a `ValidationException`. Bedrock console → enable access to the model; set `BEDROCK_MODEL_ID`.
5. From `services/ai-document-service` run `PYTHONPATH=. python scripts/live_smoke.py` (Windows PowerShell: `$env:PYTHONPATH='.'`; use the `.venv` Python), then, with the backend and the AI service (`AI_MODE=live`) running, `npm run live:accuracy` to push the demo PDFs through the whole pipeline. The smoke script – records pass/fail of: STS identity, S3 put/delete, Textract start/get on a sample, Bedrock invoke.

## Local run (Docker Compose)
```
copy .env.example .env      # fill values
docker compose up --build
```
Services: frontend :8080, backend :3000 (`/api`, `/api/docs`), ai-service :8000 (internal; bound to the compose network, host-mapped to 127.0.0.1 only for development).
Demo mode without AWS: set `AI_MODE=demo` (banner shown in UI).
Not yet run: `docker compose up --build` (no Docker daemon was available on the development machine through session 9B), so the three images, the health endpoints in containers and the nginx `.mjs` MIME type / `/pdfjs/` assets are unverified. Run this before any shared deployment.

## Browser end-to-end test
`npm run build`, then `npm run test:e2e` (Chrome or Edge installed; set `E2E_BROWSER_CHANNEL=msedge` for Edge). The runner (`scripts/e2e.mjs`) refuses any database that is not the `invoiceops_test` schema (`DATABASE_URL_TEST`), resets and seeds it, starts the AI service in demo mode, the built backend and `vite preview`, runs `e2e/demo-script.e2e.ts` (the 25 steps of docs/27) and stops everything. It does not touch the `public` schema. Uploaded demo PDFs go to the shared private Storage bucket and are removed by the next `seed:reset`.

## Choosing the pipeline: AWS_LIVE (docs/31, implemented)
The operator picks the pipeline per deployment with one line in `.env`: `AWS_LIVE=yes` (Textract + Bedrock), `AWS_LIVE=no` (local), or leave it empty to keep the `AI_MODE` behaviour. The same image serves both. Switching needs a restart of the backend and the AI service; jobs already in flight finish on the stage they are in (a job started under AWS and resumed under local mode fails with a clear message and can be retried). **`AWS_LIVE=no` has been measured only on fictional documents (docs/32): digital PDFs and clean scans are read well, poor scans lose values, and every OCR-read amount, date, code and identifier is marked for review. Try it on a sample of your own documents before relying on it.** The database must have the `LOCAL` / `LOCAL_OCR` enum migration (`npm run prisma:migrate`). The image installs OpenCV in its headless form (`services/ai-document-service/Dockerfile`).

**Image check (2026-12-22, Docker Desktop on a Windows laptop; `docker build` of `services/ai-document-service`):** with the local libraries the image is 852 MB, without them (`--build-arg INSTALL_LOCAL=no`) 265 MB. It was run as the non-root `service` user with a **read-only root filesystem, no mounts and all capabilities dropped**, `AWS_LIVE=no`, no AWS variables: `/health` answered `mode local`, a digital PDF, a clean scan and a poor scan all extracted correctly, and `docker diff` listed **no changed path** afterwards (nothing was written inside the container). Peak memory during OCR was about 620 MiB. **Speed:** OCR took about 22-29 s per scanned page inside the container (8 CPUs visible), against about 4 s per page on the host outside Docker; a digital PDF about 8 s on the first request. At that rate the default `LOCAL_EXTRACT_TIMEOUT_SECONDS=120` fits about 4 scanned pages; measure on your own host and raise the limit or give the container more CPU if you process longer scans. The slim image boots and answers a local request with `LOCAL_NOT_INSTALLED`. Not checked: `docker compose up` of the full stack, the container on a Linux host.
Set `AWS_LIVE=no` for the backend and the AI service. No AWS account, S3 bucket or Bedrock access is needed; Supabase (database and private Storage) is still required. The AI service image installs `requirements-local.txt` (bundled OCR model files are part of the image; nothing is downloaded at runtime and no document is written to disk). Tune `LOCAL_MAX_PAGES`, `LOCAL_EXTRACT_TIMEOUT_SECONDS` and `LOCAL_MAX_CONCURRENCY` to the CPU of the host; one extraction uses one CPU-bound child process and several megabytes of memory per page. Do not mount a shared volume.
## Production-style notes
TLS termination at a reverse proxy; backend `NODE_ENV=production` requires strong secrets; AI service not exposed publicly; run ≥1 backend instance (worker in-process; multiple instances safe via SKIP LOCKED); log aggregation; DB backups via Supabase; rotate `INTERNAL_SERVICE_SECRET` using dual-secret window.

## Verification after deploy
`GET /api/health`, ai `/health` (shows mode and `awsConfigured`), login, upload sample invoice, observe job stages.

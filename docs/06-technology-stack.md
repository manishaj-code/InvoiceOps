# 06 – Technology Stack

Mandatory stack per master prompt §2. Exact versions are pinned in lockfiles during Phase 1 after checking current releases; this table records intent.

| Layer | Technology | Notes |
|---|---|---|
| Frontend | React 18/19, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, React Router, TanStack Query, Recharts, React Hook Form, Zod | PDF rendering: `pdfjs-dist` (via `react-pdf`) – an additional dependency justified by the bbox-overlay requirement |
| Backend | Node.js (LTS ≥ 20), NestJS, TypeScript, Prisma ORM, REST, `@nestjs/swagger` | `decimal.js` for money; `class-validator`/Zod DTOs; `@nestjs/throttler`; `@nestjs/schedule`; `helmet`; `argon2` or `bcrypt`; `exceljs` (XLSX); `csv-parse` |
| AI service | Python ≥ 3.11, FastAPI, Pydantic v2, Boto3, `uvicorn` | pytest, `moto`/botocore Stubber for tests |
| Database | Supabase PostgreSQL via Prisma **v6.x** (pinned; follow v6 docs, not v7 configs) | Pooled `DATABASE_URL` (runtime) + `DIRECT_URL` (migrations) |
| Storage | Supabase Storage private bucket; AWS S3 private staging bucket | `@supabase/supabase-js` server-side only |
| Infra | Docker, Docker Compose, `.env`, Git | |

## Decisions
- **D1 Prisma 6**: the master prompt references Prisma v6 Supabase docs; schema lives at `database/prisma/schema.prisma`, backend sets `prisma.schema` path in package.json. Revisit v7 later.
- **D2 Monorepo**: npm workspaces (`apps/*`), Python service outside workspaces with its own `requirements.txt`.
- **D3 Auth**: NestJS JWT (passport-jwt) + argon2; no external IdP.
- **D4 Worker**: in-process NestJS scheduled worker on PostgreSQL job table (no Redis/queues).
- **D5 PDF viewer**: pdf.js canvas + absolutely positioned overlay in normalised coordinates.
- **D6 Tailwind**: version chosen to match shadcn/ui's current CLI at scaffold time.
- **D7 Money**: strings across API boundaries (`"1234.56"`), Decimal in code, `NUMERIC(18,2)` (amounts) / `NUMERIC(18,4)` (unit price, quantity, rates).

## Pinned versions (session 1A, exact versions in `package-lock.json`)
Node 24 · NestJS 11.2 (CLI 11.0) · TypeScript 5.9 · Prisma 6.19.3 · Jest 30 + ts-jest 29 · Zod 4 · pino 10 · decimal.js 10.

NestJS 12 and TypeScript 7 were available but not adopted: NestJS 12 is ESM-only and TypeScript 7 is a new compiler implementation; neither is needed for the POC.

## Pinned versions (session 1B)
React 19.3 · React Router 7.18 · Vite 8.4 · Tailwind 4.3 · shadcn/ui (new-york, `radix-ui`, `cn`) · TanStack Query 5 · Vitest 4 · Playwright Test (browser E2E, root `devDependencies`, uses installed Chrome/Edge) · jsdom 27 (31 needs Node ≥ 24.15) · TypeScript 5.9 · Python 3.13 · FastAPI 0.168 · Pydantic 2.14 · Boto3 1.45 (AI versions in `requirements*.txt`).

## Additions for the non-AWS mode (approved at G1 after the Phase 1 spike; installed)
Design: docs/31. The spike (docs/plan/phase-10a-spike-report.md) showed they meet the in-memory, offline and Python 3.13 requirements and the user approved them. They live in a separate `requirements-local.txt` (pinned: pdfplumber 0.11.11, pypdfium2 5.16.0, Pillow 13.0.0, rapidocr-onnxruntime 1.2.3, onnxruntime 1.32.0, numpy 2.5.5) so AWS-only installs are unchanged.

| Purpose | Candidate | Why | Condition |
|---|---|---|---|
| Digital PDF text with word boxes | `pdfplumber` (MIT; brings `pdfminer.six`, `pypdfium2`, `Pillow`) | real geometry, opens from `BytesIO`; PyMuPDF rejected (AGPL) | in-memory proof |
| Render scanned PDF pages | `pypdfium2` (via pdfplumber) | renders from bytes to an array | memory per page at the chosen DPI |
| OCR for images and scans | RapidOCR on ONNX Runtime, offline-bundled variant | pip-only (no system binary), CPU, boxes and recognition scores | models bundled in the package, no runtime download, no temp files |

Not added: an LLM client library (Groq, approved 2026-12-23, is called with the Python standard library; docs/34), LangChain/LangGraph, Tesseract (still not used), `httpx`.
## Explicitly not used
Redis, Temporal, Kafka, SNS/SQS, Stripe, Kubernetes, Tesseract, Gemini/OpenAI, Django/Flask/Express, SQLAlchemy, SQLite/Mongo (except isolated test use).

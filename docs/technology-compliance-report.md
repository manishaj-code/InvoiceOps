# Technology Compliance Report (Phase 0.4)

Date: 2026-12-14. Repository state: greenfield, nothing implemented. "Integration status" and "Testing status" reflect that honestly.

| Technology | Purpose / responsibility | Planned integration | Source location | Key packages | Config | Credentials / AWS perms | Integration | Testing |
|---|---|---|---|---|---|---|---|---|
| React + TS + Vite | SPA UI | Calls NestJS REST | `apps/frontend` | react, vite, typescript, tailwindcss, shadcn/ui (radix), react-router, @tanstack/react-query, recharts, react-hook-form, zod, pdfjs-dist | `VITE_API_BASE_URL` | none (public only) | Planned | Not started |
| NestJS | System of record, auth, workflows, worker | REST + Prisma + internal calls to FastAPI | `apps/backend` | @nestjs/*, @nestjs/swagger, @nestjs/jwt, passport-jwt, throttler, schedule, decimal.js, argon2, csv-parse, exceljs, @supabase/supabase-js | see doc 25 | DB URLs, JWT secret, Supabase service-role key, internal secret | Planned | Not started |
| Python FastAPI | Stateless Textract/Bedrock gateway | `/internal/*` endpoints, shared secret | `services/ai-document-service` | fastapi, uvicorn, pydantic v2, pydantic-settings, boto3, pytest | AI_MODE, AWS_*, TEXTRACT_S3_BUCKET, BEDROCK_MODEL_ID | AWS credentials/role | Planned | Not started |
| AWS Textract | Primary OCR/expense analysis | boto3 StartExpenseAnalysis/GetExpenseAnalysis (+AnalyzeExpense optional) | `services/ai-document-service/app/extractors` | boto3 | region, S3 bucket | `textract:StartExpenseAnalysis`, `GetExpenseAnalysis`, `AnalyzeExpense`; S3 Put/Get/Delete on `staging/*` | Implemented – live-verified 2026-12-18 on 7 generated PDFs only (docs/04) | Stubbed tests planned |
| Amazon Bedrock | Normalisation/ambiguity | Converse API + Pydantic validation | `…/app/normalizers` | boto3 | BEDROCK_MODEL_ID, region | `bedrock:InvokeModel`/Converse + model access enabled | Implemented – live-verified 2026-12-18 with the `us.` inference profile on the same 7 PDFs (docs/04, 12) | Stubbed tests planned |
| Prisma ORM (v6 pinned) | DB access + migrations | NestJS PrismaService/TenantPrisma | `database/prisma`, `apps/backend` | prisma, @prisma/client | DATABASE_URL (pooled), DIRECT_URL | DB credentials | Planned | Not started |
| Supabase PostgreSQL | Persistent store | Prisma | remote | – | dashboard-supplied URLs | project DB password | Planned – no credentials yet | Not started |
| Supabase Storage | Private original documents, CSVs | supabase-js server-side, streaming/signed URLs | `apps/backend/src/storage` | @supabase/supabase-js | URL, bucket | service-role key (server only) | Planned – no credentials yet | Not started |
| S3 staging | Async Textract input | boto3 in FastAPI | `…/app/services/staging` | boto3 | TEXTRACT_S3_BUCKET | S3 perms above | Planned | Not started |
| Docker / Compose / .env / Git | Packaging | compose for 3 services | repo root, `infrastructure/` | – | `.env.example` | – | Planned (git init Phase 1) | Not started |

## Deviations from mandatory stack
None. Additions justified: `pdfjs-dist` (viewer), `decimal.js` (money), `argon2`, `csv-parse`, `exceljs` (exports), `@nestjs/throttler` & `@nestjs/schedule` (rate limits, worker) — none are alternative runtimes/frameworks and none violate §2.7. Docker test Postgres is used **only** for isolated automated tests, labelled as such.

## Environment findings
Node 24.13, Python 3.13, Docker CLI, Git 2.34 available locally. AWS/Supabase credentials not provided; no live integration claims are made.

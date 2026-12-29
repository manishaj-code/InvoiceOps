# 25 – Environment Configuration

`.env.example` (created in Phase 1) contains placeholders only. Never commit `.env`.

## Frontend
| Var | Meaning |
|---|---|
| VITE_API_BASE_URL | Backend base URL, e.g. `http://localhost:3000/api` (public, no secrets) |

## NestJS
| Var | Meaning |
|---|---|
| NODE_ENV | development / production / test |
| PORT | HTTP port (3000) |
| DATABASE_URL | Pooled Supabase Postgres URL for runtime (copy from dashboard) |
| DIRECT_URL | Direct/session URL for Prisma migrations |
| DATABASE_URL_TEST | Integration tests only: must use `?schema=invoiceops_test` or the local test database on port 54329 |
| JWT_SECRET | required in every environment, ≥32 random bytes |
| JWT_EXPIRES_IN | e.g. `1h` |
| SUPABASE_URL | Project URL |
| SUPABASE_SERVICE_ROLE_KEY | **Server-only** storage key |
| SUPABASE_STORAGE_BUCKET | Private bucket name |
| AI_SERVICE_URL | Internal URL of FastAPI service |
| INTERNAL_SERVICE_SECRET | Shared secret for internal calls |
| ALLOW_EMAIL_INTAKE | Optional, `yes` or `no`; unset means `no`. `no`: email intake is hidden, its API answers 404 and no mailbox is polled; nothing else changes and stored data is kept. Restart the backend after changing it |
| EMAIL_INTAKE_ENCRYPTION_KEY | Optional, 32 random bytes in base64: encrypts mailbox passwords. Empty: email intake cannot be set up and its scheduler is off. Losing it means entering mailbox passwords again |
| CORS_ORIGINS | Comma-separated allowed origins *(additional)* |
| MAX_UPLOAD_MB | Default 10 *(additional)* |
| ASSISTANT_MAX_INVOICES | Default 20, 1-50: invoices one AI Assistant run accepts (docs/33) |
| ASSISTANT_ACTION_TTL_SECONDS | Default 600, 60-3600: how long an AI Assistant confirmation card can be confirmed (docs/33) |
| WORKER_ENABLED, WORKER_CONCURRENCY, JOB_MAX_ATTEMPTS, TEXTRACT_MAX_WAIT_SECONDS | Worker tuning *(additional)* |
| CONFIDENCE_HIGH / CONFIDENCE_LOW | Default thresholds 90 / 70 *(additional; org settings override)* |

## Python AI service
| Var | Meaning |
|---|---|
| AI_MODE | `live` or `demo` *(additional)* |
| AWS_REGION | Region for Textract/S3/Bedrock (+ optional `BEDROCK_REGION`) |
| AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN | Local dev only; prefer IAM role / temp credentials |
| TEXTRACT_S3_BUCKET | Private staging bucket |
| BEDROCK_MODEL_ID | Configurable model ID, validated at startup/health. Live-verified value for `us-east-1`: `us.amazon.nova-2-lite-v1:0` (the bare ID is rejected) |
| INTERNAL_SERVICE_SECRET | Must equal NestJS value |
| BEDROCK_TIMEOUT_SECONDS, BEDROCK_MAX_RETRIES | Resilience *(additional)* |

## Pipeline switch and non-AWS mode (implemented in session 10C; docs/31)
| Var | Service | Meaning |
|---|---|---|
| AWS_LIVE | NestJS + Python | `yes` = AWS pipeline, `no` = local in-memory pipeline, unset = existing `AI_MODE` behaviour; any other value fails at boot. When set, `AI_MODE` is ignored |
| LOCAL_MAX_PAGES | Python | default 10; more pages fail with a clear error |
| LOCAL_EXTRACT_TIMEOUT_SECONDS | Python + NestJS | default 120; hard limit per extraction (NestJS client waits 15 s longer) |
| LOCAL_MAX_CONCURRENCY | Python | default 1 (about 0.9 GB of memory per 10-page extraction, spike report); extra callers wait (`LOCAL_BUSY` is a deferral, not a failure) |
| LOCAL_MAX_IMAGE_PIXELS, LOCAL_RENDER_DPI, LOCAL_MAX_DOCUMENT_BYTES | Python | 40 000 000, 200, 10485760 |
| INSTALL_LOCAL | Docker build argument | `yes` (default) installs `requirements-local.txt` so one image serves both pipelines; `no` builds a smaller AWS-only image (a local request then answers `LOCAL_NOT_INSTALLED`) |
`AWS_LIVE` and `LOCAL_EXTRACT_TIMEOUT_SECONDS` are read by **both** the backend (`.env`) and the AI service (compose passes them), so one line in `.env` switches the deployment. A deployment that never sets `AWS_LIVE` behaves exactly as before.
No AWS variable is read when `AWS_LIVE=no`.

Groq (AI service only, docs/34): `GROQ_API_KEY` (secret; turns Groq on when the AWS pipeline is not in force), `LLM_PROVIDER` (unset, `groq` or `none`; `none` switches Groq off), `GROQ_MODEL` (default `openai/gpt-oss-120b`), `GROQ_TIMEOUT_SECONDS` (default 15). Restart the AI service after changing any of them. `MAX_UPLOAD_MB` (10) is unchanged.
## Validation
Backend validates env with Zod at boot and exits on missing/short secrets in production. AI service validates with Pydantic Settings; `AI_MODE=live` without AWS config → `/health` reports `awsConfigured:false` and start endpoints return 503 (never silently switches to demo).

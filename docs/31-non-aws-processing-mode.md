# 31 - Non-AWS Processing Mode (`AWS_LIVE=no`)

**Status (2026-12-22): implemented, sessions 10-0 to 10G.** `AWS_LIVE=no` runs the local pipeline end to end (digital PDFs, scans and images; header fields, totals and line items), the screens label local results as such, the enum migration is applied to the test schema and to the production `public` schema, and the measured accuracy is in `docs/32-local-extraction-accuracy.md` (small fictional test set; not validated on real invoices). Open items are listed under "Unresolved risks" at the end. Where a section below still says "planned", it is the original design text; the code and `docs/plan/00-conventions-and-contracts.md` are the source of truth.

## 1. Purpose and scope
InvoiceOps can process invoices without AWS. One setting selects the pipeline:

| `AWS_LIVE` | Behaviour |
|---|---|
| unset | Exactly today's behaviour, controlled by `AI_MODE` (`demo` by default, `live` for AWS). Nothing changes. |
| `yes` | AWS pipeline (Textract + Bedrock), identical to `AI_MODE=live` today. `AI_MODE` is ignored and the service logs that at boot. |
| `no` | Local pipeline: deterministic PDF text and OCR extraction inside the Python service. No AWS credentials are read or probed, no AWS API is called, no demo fixture is used. |
| anything else | Rejected at boot by both services (fail fast, no silent default). |

In scope: invoice extraction (PDF, JPEG, PNG), the same `ExpenseResult` contract, the same database records, job mechanism, validation, duplicate detection, approval, payments and reconciliation.
Out of scope: Excel or CSV invoice import, Excel bank-statement import (existing formats stay unchanged), any external LLM (Groq or other), a new database table, any local document storage.

Bank statements and reconciliation already use no AWS and no AI (CSV import and rule-based matching in NestJS). They are unaffected.

## 2. Approved decisions and constraints (user, Phase 0 approval)
1. Storage is unchanged in both modes: originals in Supabase Storage, results/jobs/statuses in PostgreSQL through Prisma. Python holds documents **in memory only**. No local staging folder, temporary document file, rendered page file, shared volume or new storage service.
2. Model weights bundled in an installed Python library or Docker image are acceptable application files. Uploaded invoices, extracted text, rendered pages, OCR results and intermediates are never written to disk. The OCR library must not download models or create document temp files at runtime (verified in the Phase 1 spike).
3. Additive enum values only: `ProviderMode.LOCAL`, `FieldSource.LOCAL_OCR`. No `GROQ`. Exact schema and SQL are in section 9; applied only after explicit approval and never to production without separate approval.
4. Initial limits (configurable, validated by the spike before they are final): `LOCAL_MAX_PAGES=10`, `LOCAL_EXTRACT_TIMEOUT_SECONDS=120`, a configurable concurrency limit, existing 10 MB upload limit.
5. Deterministic extraction and field mapping only. Normalization is recorded `UNAVAILABLE`. Uncertain fields are flagged for review. Nothing is fabricated; local fields never carry a Textract confidence.
6. AWS live mode must not change functionally.

## 3. Processing flows

### AWS (unchanged)
`START_TEXTRACT` (S3 staging + StartExpenseAnalysis) -> `POLL_TEXTRACT` -> `NORMALIZE` (Bedrock) -> `PERSIST` -> `CLEANUP` (delete S3 copy). See docs/05, 10, 11, 12.

### `AWS_LIVE=no`
```mermaid
sequenceDiagram
  participant W as NestJS worker (ProcessingJob)
  participant ST as Supabase Storage
  participant AI as FastAPI (in memory)
  participant C as Extraction child process
  participant DB as PostgreSQL
  W->>DB: claim job (lease, SKIP LOCKED)
  W->>ST: download original (in memory)
  W->>DB: stored result for (invoice, attempt)? yes -> skip to NORMALIZE
  W->>AI: POST /internal/local/extractions (raw bytes)
  AI->>C: bytes over a pipe (memory), hard time limit
  C-->>AI: ExpenseResult (providerMode LOCAL)
  AI-->>W: 200 complete result
  W->>DB: saveResult (idempotent upsert, one transaction)
  W->>DB: job -> NORMALIZE (POLL_TEXTRACT is not used)
  W->>DB: NORMALIZE records UNAVAILABLE (no HTTP call), -> PERSIST -> CLEANUP (nothing staged) -> SUCCEEDED
```
Stage names in the `JobStage` enum are kept (`START_TEXTRACT` means "start provider extraction"); renaming would be a breaking migration for no functional gain. The `StageOutcome` type already allows `next` to any stage, so the start stage returns `next: NORMALIZE`.

## 4. Contracts (proposed)

### Python route
`POST /internal/local/extractions?jobToken=<token>&mimeType=<pdf|jpeg|png>` with header `X-Internal-Secret` and the document bytes as the raw request body (`application/octet-stream`).
- **Why raw body, not multipart:** Starlette's `UploadFile` spools uploads larger than about 1 MB to a temporary file on disk. Invoices may be 10 MB, so multipart would break the no-disk rule. The existing AWS multipart route is not touched. The spike proves no temp file is created.
- **200 response:** `{providerMode:"LOCAL", engine:{name, version, ocr}, complete:true, pageCount, warnings, mapped: ExpenseResult}`. `ExpenseResult` is unchanged except `providerMode` also allows `LOCAL`. `rawPages` carries the engine's word/line records with real geometry and confidence where the engine provides it (no Textract-shaped fabricated JSON).
- **Success only when complete:** every page processed and at least one field extracted. Otherwise an error below, never a partial success.

| Code | HTTP | `details.retryable` | Meaning |
|---|---|---|---|
| `LOCAL_TOO_MANY_PAGES` | 422 | false | more than `LOCAL_MAX_PAGES`; message names the count and the limit |
| `LOCAL_BUDGET_EXCEEDED` | 422 | false | exceeded `LOCAL_EXTRACT_TIMEOUT_SECONDS`; child process was killed |
| `LOCAL_UNREADABLE_DOCUMENT` | 422 | false | corrupt, encrypted, or oversized-dimension file |
| `LOCAL_NO_TEXT` | 422 | false | OCR ran and found nothing readable (blank, too faint, blurred or small) |
| `LOCAL_OCR_UNAVAILABLE` | 422 | false | the document or image needs OCR and the OCR libraries are not installed in this build |
| `LOCAL_UNSUPPORTED_LAYOUT` | 422 | false | the page text is not horizontal (a page rotated 90 or 270 degrees); the message asks for an upright page. A page rotated 180 degrees is read, yields no usable fields and carries a rotation warning |
| `LOCAL_NOT_INSTALLED` | 503 | false | the local libraries are not installed in this image (build with `INSTALL_LOCAL=yes`, the default) |
| `LOCAL_WORKER_FAILED` | 503 | true | the extraction process died without an answer (for example killed for memory) |
| `LOCAL_INVALID_RESULT` | 500 | false | the extraction process returned a result that breaks the contract; never forwarded as a success |
| `LOCAL_EXTRACTION_FAILED` | 500 | false | any other unexpected failure; the message is generic and never quotes the document |
| `LOCAL_CLIENT_DISCONNECTED` | 499 | true | the caller went away; the extraction was stopped (the caller never sees this) |
| `LOCAL_BUSY` | 503 | true | concurrency limit reached; the worker treats it as a deferral (`wait`), not a failure |
| `LOCAL_IN_PROGRESS` | 409 | true | this `jobToken` is already being processed (process-local registry); treated as `wait` like `LOCAL_BUSY` |
| `LOCAL_NOT_ENABLED` | 409 | false | service is not in `AWS_LIVE=no` mode |
| `AWS_DISABLED` | 409 | false | an AWS route was called while `AWS_LIVE=no` (no AWS client is ever created) |

Existing routes in local mode: `GET /internal/textract/expense-jobs/{id}` and `DELETE .../staging` answer `AWS_DISABLED`; they are not used (no polling, nothing staged).
`GET /health` adds `mode: "local"` and `awsLive: false`; it makes no AWS call and never probes credentials in this mode.

### NestJS
- `contracts.ts`: `providerMode` allows `LOCAL`; new `localExtractionSchema`; `aiHealthSchema.mode` allows `local`.
- `start-textract.stage.ts` maps `LOCAL_BUSY` and `LOCAL_IN_PROGRESS` to `{type:'wait'}` (the runner counts every thrown retryable error against `maxAttempts` and then marks the job DEAD, while `wait` resets the count; spike finding, docs/plan/phase-10a-spike-report.md).
- `ai-client.ts`: `extractLocal(input)` with its own timeout (`LOCAL_EXTRACT_TIMEOUT_SECONDS` plus a 15 s margin, so the Python limit fires first).
- `providerJobId` for local jobs is `local-<jobToken>` (deterministic, stable across retries of the same attempt).
- `ExtractionStore.saveResult`: `operation = 'LOCAL_EXTRACT'` for `LOCAL`.
- `field-builder.ts` / `line-builder.ts`: provider-extracted values get `source = LOCAL_OCR` when the extraction is `LOCAL`, never `TEXTRACT`.
- `NormalizeStage`: in `LOCAL` mode records `normalizeState = UNAVAILABLE` with `normalizeMeta = {reason: "LOCAL_MODE"}` without calling the AI service.

## 5. How the synchronous result coexists with the job mechanism
**Implemented in 10C as a separate stage handler** (`LocalExtractStage`), selected by `Pipeline` when `AWS_LIVE=no`; `StartTextractStage` and the other AWS stages are unchanged, which keeps the AWS path byte-for-byte as it was.
The job is still a `ProcessingJob` row claimed with a lease; nothing about claiming, heartbeats, backoff, `attempts`, `deadlineAt`, DEAD or manual retry changes.

`StartTextractStage.run` in local mode:
1. Re-reads the original from Supabase Storage (always; the user never uploads again).
2. **Guard:** if an `InvoiceExtraction` for `(invoiceId, attempt)` already holds a complete `LOCAL` result, skip extraction and go to `NORMALIZE`. This covers a lease lost after the save.
3. Calls Python, then `saveResult` (single Prisma transaction, upsert keyed `(invoiceId, attempt)`), then returns `{type:'next', stage:'NORMALIZE', patch:{providerJobId, providerMode:'LOCAL', deadlineAt:null}}`.

Duplicate protection (all existing mechanisms, re-verified in session 10A): `saveResult` is an upsert; `PERSIST` deletes and recreates fields and line items for the attempt inside one transaction (`extraction-persistence.service.ts`), so re-running `PERSIST` leaves one set of rows. A new manual retry creates a new `attempt` (and new `jobToken`), so its rows are separate by design.

| Situation | Outcome |
|---|---|
| Normal | result saved, job advances, no polling |
| Lease expires mid-call, a second worker claims | Python answers `LOCAL_IN_PROGRESS` (retryable) to the second call, or the guard skips work if the first already saved; at most one row set |
| Worker A finishes and saves, but its lease was lost | outcome discarded by `queue.update`; reclaimed job hits the guard and continues without re-OCR |
| NestJS restarts mid-call | lease expires (60 s), job reclaimed, original re-fetched, extraction repeated or skipped by the guard |
| Python restarts mid-call | connection error -> existing `AI_SERVICE_UNAVAILABLE`, retryable, backoff, up to `JOB_MAX_ATTEMPTS` then DEAD (bounded) |
| HTTP timeout on the NestJS side | treated as retryable unavailable; see section 6 for why Python also stops |
| Permanent failure (`LOCAL_*` with `retryable:false`) | `NonRetryableJobError` -> job FAILED and invoice FAILED in one transaction (existing `fail`), original stays in Supabase, `lastError` holds the user message, one audit row; no automatic retry; user may press Retry (existing, FAILED invoices only) |
| Zero fields / blank document | `LOCAL_NO_TEXT`, job FAILED, never SUCCEEDED |
| Failure after `saveResult` but before job advance | job retried from the same stage; guard prevents double work; `PERSIST` rerun is idempotent |

## 6. Time budget, stuck OCR and abandoned requests
Checking the budget between pages cannot interrupt a single OCR call that hangs or runs very long, and a synchronous FastAPI handler cannot be cancelled from outside. The design therefore has two layers:

1. **Cooperative checks** (cheap, early): page count is checked before any rendering; a time budget and a pixel cap (`LOCAL_MAX_IMAGE_PIXELS`, value fixed by the spike) are checked between pages and before each OCR call.
2. **Hard limit:** each extraction runs in a **child process** (`multiprocessing`, `spawn` context). The bytes are sent over an in-memory pipe (a named pipe on Windows, an anonymous pipe or socket pair on POSIX; the spike confirms no file is created). The parent waits at most `LOCAL_EXTRACT_TIMEOUT_SECONDS`. On expiry it kills the child, which releases CPU and memory immediately, and answers `LOCAL_BUDGET_EXCEEDED`. A stuck OCR call is therefore terminated, not abandoned.

**Abandoned or overlapping requests (an HTTP timeout does not stop Python by itself):**
- The route is `async` and polls `request.is_disconnected()` while the child runs; a client that went away (NestJS timeout, restart, killed worker) causes the child to be killed. The hard limit remains the backstop if disconnect is not delivered (verified in the spike with uvicorn).
- NestJS' client timeout is the Python limit plus 15 s, so in the normal case Python reports the budget error itself.
- A process-local registry of active `jobToken`s (memory only, never persisted, not job state) rejects a duplicate in-flight call with `LOCAL_IN_PROGRESS`. A semaphore of `LOCAL_MAX_CONCURRENCY` bounds simultaneous children; excess calls get `LOCAL_BUSY`.
- Python never stores results. Only NestJS persists, through an idempotent upsert, so even two overlapping calls for the same attempt cannot create duplicates.

Open points the spike must settle before the defaults are final: per-request spawn cost versus a warm worker that is killed and respawned on timeout, peak memory per page at the chosen DPI, and the real per-page time on this machine.

## 7. In-memory processing: feasibility and limitations
These are claims from library documentation and general knowledge. **None is verified yet**; each is a numbered spike check (section 13).

| Component | In-memory claim | Risk |
|---|---|---|
| pdfplumber | `pdfplumber.open(io.BytesIO(data))` reads without a file | its text boxes have no confidence (confidence stays null) |
| pypdfium2 | opens bytes and renders to a numpy array or PIL image in memory | one page at about 200 DPI is roughly 12 MB; process one page at a time and release it |
| RapidOCR (ONNX) | accepts a numpy array and returns boxes and recognition scores | some packagings download models on first use; only an offline-bundled variant is acceptable |
| Starlette `UploadFile` | **spools to disk above about 1 MB** | avoided by the raw-body route |
| `multiprocessing` | pipes carry bytes in memory | POSIX semaphores live in RAM-backed shared memory; spike verifies no regular file is written |

Verification technique: an audit hook (`sys.addaudithook`) in the parent and the child records every `open` with write intent, every `tempfile.*` event and every socket connect during extraction of a 1 MB, 9 MB PDF and image; the test fails on any event. The same test runs with network access blocked to prove no model download.

Known limits: image upload size (10 MB) can decode to a very large bitmap, hence the pixel cap; 10 pages at 200 DPI processed sequentially can exceed 120 s on slow CPUs (the spike sets realistic defaults); logs never contain extracted text.

## 8. Deterministic extraction and review flagging
- **Sources:** digital PDFs use the text layer (words with exact boxes, no confidence). Scanned PDFs and images are rendered in memory and read by OCR (line boxes, real recognition score scaled to 0-100). Mixed documents decide per page: a page with no extractable words (an image-only PDF returned 0 in the spike) goes to OCR. Images are size-checked from the header, rejected above a hard pixel cap and downscaled to a bounded long side before OCR (normalised boxes are unaffected).
- **Fields (implemented in 10D, `extractors/pdf_words.py`, `local_labels.py`, `local_fields.py`):** words are grouped into lines and column segments; a printed label is paired with its value (same segment after a colon, a trailing amount in the same segment, the next column, or directly below; never below for amounts, which would pick up table headers); the value must have the shape the field needs (amount, date, identifier, currency, text) or it is not mapped. Labels not in the local dictionary go to the shared `field_rules.py` rules (tax components with their printed rate, GSTIN and tax ids attributed to the vendor or the customer by position relative to "Bill To", shipping, discount, currency). The vendor name is the largest non-title text at the top of page 1 and is only guessed on a page that already shows an invoice number, date or total; the first e-mail in the header becomes `vendor.email`. A plain "Tax (8%)" (no CGST/SGST/IGST/VAT) keeps its printed rate as `tax.other.rate` next to `amount.taxTotal`; the backend projection then uses the tax total as that component's amount. The vendor address (lines under the header vendor name) and the Bill To address (lines under the customer name) and the ship-to block (lines under a "Ship To", "Shipping Address" or "Deliver To" label standing on its own, recipient name included, `customer.shipToAddress`) are read as printed, joined with commas, cited by the union box; a run with no digit is treated as prose and not taken. A `Phone:` line gives `vendor.phone` (`customer.contact` inside the Bill To block). A lone "Total Due" is read as both `amount.balanceDue` and `amount.total` (same box), unless the document prints its own total. Several different values for a once-only field are all kept and reported in `warnings` (the backend flags the disagreement); nothing is picked silently. Field `type` values reuse the Textract-style names (`TOTAL`, `INVOICE_RECEIPT_ID`, ...) only as internal mapping keys; `providerMode` and `source` identify the engine truthfully.
- **Line items (implemented in 10F, `extractors/local_tables.py`):** a table starts at a header line of known column names (needs a line-total column plus a description, quantity or unit-price column); each cell goes to the column it overlaps horizontally (descriptions may run to the next header); right-aligned numbers past a narrow header that lose their column to a better-placed cell move to the nearest free numeric column within 4 font sizes, and two numbers are never merged into one cell; the table ends at a summary line (subtotal, tax, total, discount, shipping...) or a vertical gap above 3.5 font sizes, except that a line which fills the quantity and unit-price columns the table has, plus the amount, is an item even when it is called "Freight" or "Handling"; text in item rows is never read as a header value (2026-12-25, `tests/test_local_item_named_like_a_charge.py`); a text-only line directly under a row continues its description (one cell, the union of both boxes); a header repeated on the next page continues the numbering; cell types `ITEM QUANTITY UNIT UNIT_PRICE DISCOUNT TAX_RATE TAX_AMOUNT PRICE` (serial numbers, HSN and codes are skipped). Text that fits no column is left out and reported, a header with no rows is reported, and nothing is placed in a column by guesswork. The backend sends any line with an OCR-read number to review. Known limits: headers packed closer than about one font size merge into one segment and are not recognised; a table continuing on a page without a repeated header is not followed.
- **Confidence:** OCR score where the engine provides it, otherwise `null` ("Not available" in the UI). Never invented, never labelled as Textract.
- **OCR (implemented in 10E; `ocr.py`, `page_images.py`, `image_text.py`, `pdf_text.py`):** RapidOCR (bundled models, ONNX Runtime) reads uploaded images and every PDF page that has no text layer; pages with a text layer are never OCR'd, so one document can mix both. Pages are rendered one at a time in memory at `LOCAL_RENDER_DPI`, brought to a 2500 px long side, and read by one OCR call. OCR gives one box and one score per text line: a field is cited by its whole line's box (nothing finer is estimated), its confidence is the engine's 0-100 score (the weakest of the words involved) and its `origin` is `OCR`. Measured limits: OCR often drops spaces (a value such as `15Jan2027` or a name such as `AcmeRetailPvtLtd`), so label patterns tolerate missing spaces, a colon inside an OCR token splits it, and a name that looks run together adds a warning; the backend always sends an OCR-read amount, date, code or identifier to review (a misread digit can come with a high score) and leaves names and addresses to the confidence threshold.
- **Ambiguity:** several candidate totals or dates, an unmapped label, a value outside the detected columns, or a page with low OCR scores produce `fieldKey = null` and/or a `warnings` entry naming the candidates' refs. The deterministic validation engine (docs/13) continues to flag missing or inconsistent required fields.
- **Null confidence (10A audit result; decided and implemented in 10D):** `field-builder.ts` does not flag a null confidence, but validation rule R001 raises a WARNING "no confidence was reported" for every mandatory field with null confidence, so every digital-PDF extraction would warn on all mandatory fields. Recommended: an optional, backward-compatible provenance attribute on `ExpenseField` (`origin: TEXT_LAYER | OCR`) so R001 accepts exact text-layer values and keeps flagging OCR values and ambiguous mappings. Implemented: `ExpenseField.origin` (`TEXT_LAYER`, later `OCR`), stored in the field `evidence` JSON (no migration), and R001 skips the "no confidence was reported" warning for `TEXT_LAYER` values only; a low score, a review flag, or a missing score on any other value still warn. Naming caveat: the approved `FieldSource.LOCAL_OCR` also labels text-layer values; `evidence.origin` tells them apart, and a separate `LOCAL_TEXT` value would need another migration.
- **Accuracy:** measured on the existing labelled demo documents plus any scans/photos supplied (docs/04, `npm run live:accuracy` extended to take a mode). Per-field exact match, set size and limitations are reported; no accuracy guarantee is claimed (master prompt section 2.8-A). Expect lower accuracy than Textract on faded scans, skewed photos and line-item tables.

## 9. Database changes (applied: `invoiceops_test` on 2026-12-22 (G2), the production `public` schema on 2026-12-22 on the user's instruction; verified by an empty diff between the live database and `schema.prisma`)
No new table. No change to any existing column.

`database/prisma/schema.prisma`:
```diff
 enum ProviderMode {
   LIVE
   DEMO
+  LOCAL
 }

 enum FieldSource {
   TEXTRACT
   BEDROCK
   MANUAL
+  LOCAL_OCR
 }
```
Migration `database/prisma/migrations/<timestamp>_local_provider_modes/migration.sql`:
```sql
-- AlterEnum
ALTER TYPE "ProviderMode" ADD VALUE 'LOCAL';

-- AlterEnum
ALTER TYPE "FieldSource" ADD VALUE 'LOCAL_OCR';
```
Effects: existing rows unchanged; no table rewrite; PostgreSQL cannot drop an enum value later, so this is effectively permanent; the new values cannot be used in the same transaction that adds them (nothing in the migration uses them). It is applied to the `invoiceops_test` schema first through the existing test-database script. Applying it to `public` (the shared Supabase database) needs separate approval. After it: `npm run gen:enums` regenerates the frontend union.

Columns that keep their historical names but hold provider-neutral values: `InvoiceExtraction.bedrockModelId/bedrockRegion` (null in local mode; there is no model), `ProcessingJob.stage` values `START_TEXTRACT/POLL_TEXTRACT`. Renaming would be a breaking migration and is not proposed. The engine name and version are stored in `InvoiceExtraction.operation` and `rawResponse.engine`.

## 10. Files (as planned; the built list is in the session handoffs)
**As built in 10C:** `core/config.py` (`AWS_LIVE`, `mode`, limits), `core/limits.py`, `core/documents.py`, `api/local.py`, `schemas/local.py`, `extractors/{local_errors,pdf_text,image_check,local_worker}.py`, `services/local_runner.py`, `requirements-local.txt`; backend `stages/local-extract.stage.ts`, `stages/pipeline.ts`, `stages/normalize.stage.ts`, `ai-client.ts`, `contracts.ts`, `extraction-store.service.ts`, `common/config/env.ts`. The 10C extractor reads the PDF text layer into one unmapped field per text line (`fieldKey` null, `type` LINE, exact normalised boxes, `confidence` null) and fails on pages it cannot read; mapping to field keys is 10D.
**Originally planned:** modify `core/config.py`, `main.py`, `api/health.py`, `schemas/health.py`, `schemas/expense.py`, `services/expense_provider.py`, `services/normalizer_provider.py`. New: `api/local.py`, `schemas/local.py`, `extractors/local_provider.py`, `extractors/pdf_text.py`, `extractors/ocr.py`, `extractors/local_labels.py`, `extractors/local_tables.py`, `extractors/local_worker.py` (child process entry), `core/limits.py`. New `requirements-local.txt` (imports are lazy so AWS-only installs stay small).
**NestJS** `apps/backend/src`: `extraction/contracts.ts`, `ai-client.ts`, `stages/start-textract.stage.ts`, `stages/normalize.stage.ts`, `stages/poll-textract.stage.ts` (message text), `extraction-store.service.ts`, `provider-status.service.ts`, `worker/job-types.ts`, `persistence/field-builder.ts`, `persistence/line-builder.ts`, `common/config/env.ts`.
**Database:** `database/prisma/schema.prisma`, one new migration.
**Frontend** `apps/frontend/src`: `types/enums.ts` (generated), `features/extraction/presentation.ts`, `ExtractionSummary.tsx`, `features/invoices/detail/job-timeline.ts` (labels only).
**Config/docs:** `.env.example`, `docker-compose.yml`, `README.md`, docs listed in the tracker.

## 11. Configuration (proposed)
| Variable | Service | Default | Meaning |
|---|---|---|---|
| `AWS_LIVE` | both | unset | `yes`, `no`, or unset (existing behaviour) |
| `LOCAL_MAX_PAGES` | Python | 10 | documents with more pages fail with `LOCAL_TOO_MANY_PAGES` |
| `LOCAL_EXTRACT_TIMEOUT_SECONDS` | Python, NestJS | 120 | hard limit per extraction (NestJS client adds 15 s) |
| `LOCAL_MAX_CONCURRENCY` | Python | 1 (spike: about 0.9 GB per 10-page extraction) | simultaneous extraction children |
| `LOCAL_MAX_IMAGE_PIXELS` | Python | proposed 40 000 000 (header check) plus downscale to about 2500 px long side; effect on accuracy to be measured in 10E | decode guard for images and rendered pages |
| `LOCAL_RENDER_DPI` | Python | 200 (best recall in the spike; re-test in 10E) | scanned-page rendering resolution |
No secret is needed. `MAX_UPLOAD_MB=10` is unchanged.

## 12. Tests and regression
**Python:** `AWS_LIVE` x `AI_MODE` matrix; in `no` mode `create_client`/boto3 are never called and no credential lookup happens; no fixture is read; routes and error classification; page limit; timeout kills a hung child (child that sleeps); client disconnect kills the child; duplicate `jobToken` and busy limits; no-disk audit-hook test (1 MB and 9 MB, PDF and image); blank, corrupt, encrypted, rotated and oversized-dimension inputs; geometry within 0-1; confidence copied only from OCR; digital PDF has null confidence; label/value, totals, tax and line-item cases; no fabricated field.
**NestJS:** unit and integration with the fake AI service extended: synchronous result skips polling; same attempt twice yields one extraction and one field set; lease lost after save; restart after save; retryable and non-retryable local errors; FAILED job and invoice together with original kept; retry creates a new attempt without re-upload; `NormalizeStage` records UNAVAILABLE in local mode without an HTTP call; `LOCAL_OCR` source (never `TEXTRACT`); AWS paths unchanged.
**Frontend:** labels for `LOCAL` and `LOCAL_OCR`, no "Textract" wording for local results.
**Regression:** every phase re-runs the complete existing suites (baseline in `docs/plan/progress-tracker.md`, handoff "Phase 10-0") and the build; AWS-mode contract tests must pass unmodified; existing tests are never weakened. Accuracy is measured once per mode.

## 13. Phase 1 feasibility spike (EXECUTED 2026-12-22: results in docs/plan/phase-10a-spike-report.md)
Runs in a throw-away virtual environment **outside the repository** (no project dependency file is touched, no model or document is committed). Candidate packages: `pdfplumber` (brings `pdfminer.six`, `pypdfium2`, `Pillow`), a **RapidOCR ONNX** package variant that bundles its models, and its runtime (`onnxruntime`, `numpy`, an OpenCV headless build). Exact resolved versions and sizes are recorded by the spike, not assumed here. `httpx` is **not** needed (Groq is out of scope).

| # | Check | Pass criterion |
|---|---|---|
| S1 | pdfplumber from bytes | text and word boxes from `BytesIO`, no file opened |
| S2 | pypdfium2 render from bytes | numpy page at the target DPI, no file |
| S3 | RapidOCR from numpy | boxes + scores, offline, models inside the package |
| S4 | No runtime download | passes with sockets blocked |
| S5 | No disk writes | audit hook sees no write-mode open or `tempfile` event in parent or child |
| S6 | Starlette upload spool | demonstrates the spool above 1 MB, confirms the raw-body route avoids it |
| S7 | Child process + pipe | no file created; kill on timeout frees memory; disconnect detection works under uvicorn |
| S8 | Python 3.13 wheels | all packages install from wheels on Windows and the Linux image platform |
| S9 | Size and speed | install size, time and peak memory per page at 150/200 DPI for digital, scanned and photo samples; confirm or change `LOCAL_MAX_PAGES=10`, `LOCAL_EXTRACT_TIMEOUT_SECONDS=120`, concurrency, pixel cap |
| S10 | Robustness | encrypted, corrupt, rotated, huge-dimension and 10 MB inputs fail cleanly |
A limitation that violates the in-memory rule is reported before any further step. The spike ends with a go / no-go checkpoint.

## 14. Unresolved risks
1. Quality: deterministic mapping will be weaker than Textract on non-standard layouts, faded scans and tables; measured, not assumed.
2. Null-confidence review behaviour: decided and implemented (`origin` flag, section 8).
3. Packaging: verified. Python 3.13 wheels install on Windows and in the Linux image; the image grows from 265 MB to 852 MB with the local extras, and the slim variant stays available.
4. Start-up cost of one extraction process per request: measured at about 1-2 s on the host and accepted; no warm worker was needed.
5. The shared Supabase database has no isolated staging environment; the enum migration is additive but permanent.
6. Baseline failures unrelated to this work are listed in the tracker. Two are fixed (stale frontend enums; the seed typecheck, broken by the nullable `BankStatement.storageKey`). Still open: backend lint formatting in two of the user's files, and two integration tests expecting the old report catalogue.
7. Inside Docker Desktop on the test laptop a scanned page took about 22 s (about 4 s on the host), so the 120 s default fits about 4 scanned pages there; measure on the target host (docs/24).
8. Accuracy is measured only on fictional documents (docs/32). Real invoices and scans have not been tried; the product marks OCR-read amounts, dates, codes and identifiers for review, but a misread letter in a name is not flagged.
9. Rotated pages (90 and 270 degrees), tables without a recognisable header row, and non-English labels are not supported.

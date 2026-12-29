# Phase 10 - Non-AWS processing mode (sessions 10A-10G)

**STATUS: all sessions 10-0 to 10G are done (2026-12-22); this file is the record of the work orders. It was a gated programme: every checkpoint was approved by the user before the session behind it.** Design and contracts: `docs/31-non-aws-processing-mode.md`; measured accuracy: `docs/32-local-extraction-accuracy.md`.

Standing constraints for every session of this phase:
- AWS live mode keeps working with no functional change; its tests run unmodified after every session.
- With `AWS_LIVE=no`: no AWS client, credential lookup or API call, no demo fixture, no Groq or other external AI.
- Python holds documents in memory only: no staging folder, temp file, rendered-page file, shared volume or new storage service. A library that cannot meet this is reported before work continues.
- No new table. Migrations only as specified in 10B, shown to the user first, never applied to `public` without separate approval.
- Never label local results as Textract; never invent confidence, geometry or values.
- Each session follows the README session protocol: entry check, gap audit, build only its deliverables, real verification, handoff, doc updates; commit only when the user asks (the working tree holds the user's own uncommitted changes).

## Checkpoints (user approval required)
| Gate | Before | What the user approves |
|---|---|---|
| G0 | 10A | Phase 0 documentation and baseline report (this session) and the spike plan, including installing packages in a throw-away environment |
| G1 | 10B | Spike results: go/no-go on pdfplumber, pypdfium2, RapidOCR; final limits |
| G2 | applying the 10B migration | the exact Prisma diff and SQL (test schema first; `public` separately) |
| G3 | 10D | 10C review (selection, route, synchronous path, recovery) |
| G4 | 10F | digital-PDF extractor review and the null-confidence review rule |
| G5 | 10G | accuracy numbers and limitations |

## Session 10A - Feasibility spike (DONE 2026-12-22, report: phase-10a-spike-report.md; waiting at G1)
**Read:** docs/31 sections 6, 7, 13.
**Entry check:** baseline from handoff "Phase 10-0" re-run; `npm run test:ai` green.
**Deliverables**
1. Throw-away virtual environment outside the repo; no `requirements*.txt` or `package.json` change.
2. Spike scripts and results for checks S1-S10 of docs/31 (script and report kept under `docs/` or a scratch path the user names; no sample invoice data committed).
3. Written report: resolved package versions and sizes, wheel availability for Python 3.13 on Windows and the Linux image platform, offline model bundling, in-memory proof (audit-hook output), child-process kill and disconnect behaviour, per-page time and peak memory, recommended final defaults for `LOCAL_MAX_PAGES`, `LOCAL_EXTRACT_TIMEOUT_SECONDS`, `LOCAL_MAX_CONCURRENCY`, `LOCAL_MAX_IMAGE_PIXELS`, `LOCAL_RENDER_DPI`.
4. Entry audit of existing behaviour the design relies on, each proven by reading code and a test run: retry endpoint (FAILED only, new attempt, original re-read), `PERSIST` rerun idempotency, how null-confidence fields reach the review queue.
**Verification:** the report; existing suites unchanged. **Stop at G1.**

## Session 10B - Contracts, enums, migration (DONE 2026-12-22; applied to `invoiceops_test` only; `public` waits for separate approval)
**Deliverables:** `ProviderMode.LOCAL` and `FieldSource.LOCAL_OCR` in `schema.prisma` and one additive migration (docs/31 section 9), shown to the user before it is applied; applied to `invoiceops_test` after G2; `npm run gen:enums`; backend `contracts.ts`, `job-types.ts`, `extraction-store.service.ts` accept `LOCAL`; Python `ProviderMode.LOCAL`; `00-conventions-and-contracts.md` sections 3, 6, 7, 9 updated in the same session; field/line builders choose `LOCAL_OCR` when the extraction is `LOCAL`. No behaviour change while `AWS_LIVE` is unset.
**Verification:** full backend, Python, frontend suites; `prisma migrate status`; AWS-mode tests unchanged.

## Session 10C - Configuration, selection, local route, synchronous path (DONE 2026-12-22; waiting at G3)
**Built differently from the text below:** the backend start stage is a separate `LocalExtractStage` chosen by `Pipeline` (the AWS `StartTextractStage` is untouched); the 10C extractor reads the PDF text layer into unmapped lines (`fieldKey` null) and answers `LOCAL_OCR_UNAVAILABLE` for pages without a text layer and for images, because mapping is 10D and OCR is 10E; extra error codes `LOCAL_WORKER_FAILED`, `LOCAL_INVALID_RESULT`, `LOCAL_NOT_INSTALLED`, `LOCAL_OCR_UNAVAILABLE`, `LOCAL_EXTRACTION_FAILED`.
**Deliverables**
1. `AWS_LIVE` parsing in both services (`yes`, `no`, unset; invalid rejected at boot); precedence over `AI_MODE`; `/health` fields; `AWS_DISABLED` for AWS routes in `no` mode; no `boto3` import-time side effects or credential probe in `no` mode.
2. `POST /internal/local/extractions` (raw body), limits, error codes, concurrency semaphore, in-flight `jobToken` registry, child-process runner with hard limit and disconnect kill. The extractor behind it is a minimal real implementation (page count and text presence); full extraction arrives in 10D-10E.
3. NestJS: `AiClient.extractLocal`, timeout, `StartTextractStage` local branch with the stored-result guard and `next: NORMALIZE`, `NormalizeStage` UNAVAILABLE in local mode, provider-status mapping, env validation.
4. Tests: docs/31 section 12 (config matrix, no AWS calls, hung child killed, disconnect, busy/in-progress, synchronous skip of polling, idempotent save, lease-lost, restart, failure transaction, retry without re-upload).
**Verification:** all suites; a real run of the worker against a locally started Python service in `no` mode on the test schema. **Stop at G3.**

## Session 10D - Digital-PDF extractor (DONE 2026-12-22; waiting at G4)
**Built:** `pdf_words.py`, `local_labels.py`, `local_fields.py`, `ExpenseField.origin`, R001 change, field evidence origin. **Not done here (still open):** the AWS-to-local mid-job switch check is by code reading only; the `OCR` origin value is defined but only used from 10E; line items are 10F.
**Carried over from 10C:** map the unmapped text lines to field keys (label and value detection, `field_rules.py` reuse); decide the `origin` provenance attribute (docs/plan/phase-10a-spike-report.md, null-confidence finding); turn the "page without a text layer was not read" warning into an OCR hand-off in 10E; add the AWS-to-local mid-job switch check (a job started under AWS and resumed under local mode).
**Deliverables:** `pdf_text.py`, label/value detection, field mapping through `field_rules.py`, totals and tax handling, geometry normalisation (rotation, 0-1 origin top-left), null confidence, warnings for ambiguity, tests with PDFs generated by `npm run gen:demo-assets` and additional synthetic PDFs, no-disk proof test in CI.
**Verification:** Python suite; geometry assertions; accuracy on the digital demo set (reported, not yet final). **Stop at G4** (including the null-confidence review rule).

## Session 10E - OCR for images and scans (DONE 2026-12-22; waiting at G5 only for the accuracy report in 10G)
**Built:** `ocr.py`, `page_images.py`, `image_text.py`, `local_result.py`, per-page OCR in `pdf_text.py`, `requirements-local.txt` OCR pins, headless OpenCV in the Dockerfile, backend rule that flags OCR-read amounts/dates/identifiers.
**Deliverables:** in-memory page rendering, RapidOCR integration, per-line confidence 0-100, pixel and page caps, mixed digital/scanned documents, rotated and skewed samples, tests (including a faded-scan fixture built in memory from a rendered demo PDF).
**Verification:** Python suite; no-disk and no-network tests; per-page timing against the configured limits.

## Session 10F - Line items and review flagging (DONE 2026-12-22)
**Built:** `local_tables.py`, `LineCell.origin`, backend cell types and OCR review rule; tests include a wrapped description, extra and skipped columns, no description column, a repeated header, a stray cell, a header without rows and a scanned invoice. Still open: the validation-engine regression for line arithmetic is the existing backend rule (not re-tested with local data beyond the integration run).
**Deliverables:** header-row and column-band table detection, rows left out with a warning when they do not fit, review flagging per the G4 decision, validation-engine regression (docs/13), tests for missing, ambiguous and mis-ordered columns.
**Verification:** all suites; accuracy on line items reported separately.

## Session 10G - Frontend labels, docs, accuracy, regression (needs G5)
**Deliverables:** `Local OCR` source and `LOCAL` provider labels, no Textract wording for local results (`presentation.ts`, `ExtractionSummary.tsx`, `job-timeline.ts`); `live-accuracy.mjs` accepts a mode and reports per-field exact match with set size and limitations; `.env.example`, `docker-compose.yml`, `requirements-local.txt`, README; docs 05, 06, 09, 10, 12, 22, 23, 24, 25, 30, 31 and contracts updated from "planned" to "implemented" with real results; tracker coverage row; e2e (`npm run test:e2e`) in both modes.
**Verification:** `npm run verify`, `npm run test:e2e`, accuracy report.

## Explicitly out of scope until separately approved
Groq or any external LLM (it would also need an approved data-transmission list), `FieldSource.GROQ`, Excel/CSV invoice import, Excel bank-statement import, renaming `JobStage` values or `bedrock*` columns.

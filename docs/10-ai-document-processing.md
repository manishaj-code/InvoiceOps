# 10 – AI Document Processing

## Pipeline stages
| Stage | Owner | Output | Idempotency |
|---|---|---|---|
| Upload & store | NestJS | Invoice, InvoiceDocument, sha256 | checksum duplicate warning |
| STAGE_S3 + START_TEXTRACT | FastAPI (called by worker) | providerJobId | `ClientRequestToken`=jobToken; S3 key derived from jobToken |
| POLL_TEXTRACT | Worker→FastAPI | all result pages | JobId persisted before polling |
| Mapping | FastAPI (pure function) | `ExpenseResult` | deterministic |
| NORMALIZE | FastAPI→Bedrock | `NormalizationResult` | re-runnable; stored separately |
| PERSIST | NestJS | extraction, fields, lines | upsert by (invoice, attempt, fieldKey) |
| VALIDATE + DUPLICATES | NestJS | validation + duplicate rows | rerun-safe |
| CLEANUP | FastAPI | S3 staging deleted | delete is idempotent |

> **Alternative pipeline (docs/31, implemented):** with `AWS_LIVE=no` the STAGE_S3/START_TEXTRACT/POLL_TEXTRACT rows are replaced by one synchronous in-memory extraction (`POST /internal/local/extractions`), the result has `providerMode LOCAL` and `source LOCAL_OCR`, NORMALIZE is recorded `UNAVAILABLE`, and CLEANUP has nothing to delete. The idempotency of PERSIST (upsert/replace per attempt) is unchanged.
## Mapping Textract → internal schema
Textract `ExpenseDocuments[].SummaryFields[]` (Type.Text e.g. `INVOICE_RECEIPT_ID`, `INVOICE_RECEIPT_DATE`, `DUE_DATE`, `VENDOR_NAME`, `VENDOR_ADDRESS`, `RECEIVER_NAME`, `SUBTOTAL`, `TAX`, `TOTAL`, `AMOUNT_PAID`, `AMOUNT_DUE`, `PO_NUMBER`, `PAYMENT_TERMS`, `OTHER`…), each with `LabelDetection`, `ValueDetection` (`Text`, `Confidence`, `Geometry.BoundingBox/Polygon`), `PageNumber`, `Currency`; and `LineItemGroups[].LineItems[].LineItemExpenseFields[]` (`ITEM`, `QUANTITY`, `UNIT_PRICE`, `PRICE`, `EXPENSE_ROW`…). A static mapping table (`TEXTRACT_TYPE → fieldKey`) lives in `app/extractors/textract_mapper.py`. Unmapped fields (e.g. GSTIN, CGST appearing as `OTHER` with label text) are matched by **label text rules** (regex on LabelDetection) and otherwise left to Bedrock to propose a mapping *with evidence*.

Rules:
1. Preserve `rawText` exactly as returned; parsed numbers never overwrite it.
2. Confidence = `ValueDetection.Confidence` as returned (0–100); absent → `null` (UI: Not available).
3. Geometry copied verbatim; absent → `null`. Never estimated.
4. Missing fields = `null`; zero only if the document says zero.
5. Page numbers from `PageNumber` (default 1 for single images).
6. Multi-page: results from all `ExpenseDocuments`, all `NextToken` pages concatenated; `pagesComplete` flag persisted.
7. Totals sanity (Textract may return multiple TOTAL candidates): all candidates retained in `evidence`; selection of `currentValue` is the highest-confidence candidate; validation decides if it reconciles.

## Persisting the result (PERSIST, session 4C)
One transaction writes fields, line items, the vendor/customer link, the invoice columns, tax rows and the audit entry `invoice.extraction_saved`. Running it again for the same attempt gives the same rows; a field a person corrected keeps its current value and source.
- **Reading values** (`extraction/persistence/value-parsers.ts`): the organization's locale decides the decimal separator and the day/month order. A value that cannot be read, or would need rounding to be stored, has `currentValue: null`; it is never zero. Two-digit years are not read.
- **`extractedValue`** is the parsed form of `rawText`; `currentValue` follows contracts §8.
- **`reviewRequired`** is set when the model flags the value, it cannot be read, a numeric date has two readings, candidates for an amount, date or currency disagree, confidence is below the organization's low threshold, or the party name only resembles a stored one.
- **Currency:** without an `invoice.currency` field, a currency code the provider reports consistently on amounts is used, marked for review and with no location.
- **Lines:** confidence is the weakest cell's score; the box is the union of the cells on the first page.
- **Parties:** an exact GSTIN or normalised name links; a similar name is only noted on the field. No vendor or customer is created.
- **Limits:** one value per fieldKey, so two unrelated "other" taxes keep only the most confident one (all candidates stay in `evidence`). The raw response stays in the database whatever its size (`rawResponseRef` unused).

## Failure handling
| Failure | Handling |
|---|---|
| Throttling / 5xx | exponential backoff + jitter, max attempts, job stays WAITING |
| `InvalidS3ObjectException`, `UnsupportedDocumentException`, `BadDocumentException` | non-retryable → FAILED with provider message |
| `ProvisionedThroughputExceeded`, `LimitExceeded` | retry later |
| Job FAILED from Textract | FAILED, raw status stored |
| Polling exceeds `TEXTRACT_MAX_WAIT_SECONDS` | FAILED (TIMEOUT) |
| Invalid Bedrock output | retry once with repair instruction, then `normalizeState=FAILED`; Textract-only fields remain usable, review required |
| Bedrock not configured | `normalizeState=UNAVAILABLE`; UI states it |

## Demo adapter
When `AI_MODE=demo` the service returns fixture-based `ExpenseResult` for known demo files (matched by sha256) and **refuses unknown files** with `DEMO_NO_FIXTURE` instead of inventing data. Responses carry `providerMode:"DEMO"`. Fixtures live in `services/ai-document-service/app/extractors/demo_fixtures/` (shipped in the image) and are generated with the PDFs by `npm run gen:demo-assets`: geometry comes from the generator's layout, confidence values are made up, and they pass through the same mapper as live results. Set: digital, rescan (duplicate), wrong total, GST, two pages, missing fields, faded scan (scanned-style and low confidence).

## Accuracy
See NFR: accuracy is measured, not promised. An evaluation script (`scripts/eval_extraction.py`) will compute per-field exact-match against labelled fixtures when live credentials are available.

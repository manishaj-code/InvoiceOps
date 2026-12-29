# 32 - Local extraction accuracy (`AWS_LIVE=no`)

Measured 2026-12-22. Per master prompt section 2.8-A: these are measured results on a small, stated test set, with its limits. **They are not a guarantee and must not be quoted as the accuracy of the product on real invoices.**

## What was measured
The 7 fictional demo invoices in `demo/invoices` (ground truth: `labels.json`, taken from what each PDF prints) went through the **whole stack** in local mode: upload through the API, Supabase Storage, the database-backed worker, the AI service (`AWS_LIVE=no`), persistence, and the extraction API (`npm run live:accuracy`, labelled by the script as `LOCAL (no AWS)`). The stack ran on its own ports against the isolated `invoiceops_test` schema. No AWS was called.

Three versions of the same 7 documents:
| Set | What it is |
|---|---|
| A. Digital PDFs | the demo PDFs as they are (a text layer) |
| B. Clean scans | each page rendered at 200 DPI and assembled into a PDF with **no text layer** (read by OCR) |
| C. Poor scans | like B, then rotated 1.5 degrees, blurred (radius 1.2) and with Gaussian noise (sigma 25): an imitation of a poor scan |

Fields compared: vendor name, vendor GSTIN, invoice number, invoice date, due date, currency, customer name, subtotal, total, and the number of line items (64 values). "Exact" compares the stored value with the printed one (amounts as numbers, other text as printed). "Ignoring spaces" is reported separately because OCR sometimes loses spaces; the two columns are never merged.

## Results
| Set | Exact | Ignoring spaces | Documents failed |
|---|---|---|---|
| A. Digital PDFs | 64 / 64 (100.0%) | 64 / 64 | 0 |
| B. Clean scans | 63 / 64 (98.4%) | 64 / 64 (100.0%) | 0 |
| C. Poor scans | 44 / 64 (68.8%) | 52 / 64 (81.3%) | 0 |

Per field, poor scans (C): subtotal 7/7, due date 6/6, GSTIN 2/2, line-item count 7/7, total 6/7, currency 6/7, date 5/7, invoice number 4/7, customer name 1/7 (3/7 ignoring spaces), vendor name 0/7 (6/7 ignoring spaces).

Misses on the clean scans (B): one, `DemoOrgIndiaUnit` for "Demo Org India Unit" (spaces lost; the extraction carried the warning "customer.name was read without spaces").
Misses on the poor scans (C), by kind (20 in all: 10 absent, 8 with spaces lost, 2 with a misread letter):
- **Value absent** (the label or value was not read): invoice number (3), invoice date (2), total (1), currency (1), vendor name (1), customer name (2). An absent value is reported by validation as a missing mandatory field.
- **Spaces lost** (`SummitOfficeSuppliesLLC`): vendor name (6) and customer name (2). Warned when the run-together pattern is recognised.
- **A misread letter** (2): `DemoOrg (lnvoiceOps)` (a lower-case L for the I of "Invoice") and `Demo Orgindia Unit` (a lower-case i). Names are free text, so these were accepted at the engine's confidence and **not** flagged; they are the only wrong values in the set.
- No amount, date or identifier was returned wrong in this set: each was exact or absent. That is a property of this sample, not a guarantee: OCR can misread a digit with a high score (about 7% of numeric tokens on clean pages in the Phase 1 spike), which is why the backend always sends OCR-read amounts, dates, codes and identifiers to review.

## What these numbers do not show
1. **Set A is the development set.** The mapping rules were written while looking at these files, and they share one template. 100% here is a regression guard, not an accuracy estimate.
2. **Sets B and C are the same documents** re-rendered, not independent documents. They measure how much the OCR step loses, not how well the rules generalise.
3. **All documents are fictional and crisp before degradation.** No real supplier invoice, photograph, stamp, handwriting, other script or fax has been tried. Set C is an imitation of a poor scan, not a real one.
4. **Seven documents (six distinct) is a small sample.** A single field-level difference moves a rate by about 14 points.
5. Layouts other than this template were tested only by the unit tests built for them (docs/23, TC-LOC-*); those check behaviour, they are not an accuracy survey.

Honest summary: on clean, digital or crisply scanned documents of the kind in the test set the local pipeline reads the printed values; on degraded scans it often misses values, and it can misread letters in names. In every OCR case a person must review the result, and the product marks amounts, dates, codes and identifiers read by OCR for review. Expect lower accuracy than AWS Textract and Bedrock on difficult documents; this was not compared head to head because no AWS call was made.

## Reproduce
```
npm run build                       # backend dist must exist
# digital PDFs
E2E_PIPELINE=local E2E_RUN_SCRIPT=scripts/live-accuracy.mjs npm run test:e2e
# scans or real documents: a folder of PDFs/images plus a labels.json of the same shape
E2E_PIPELINE=local E2E_RUN_SCRIPT=scripts/live-accuracy.mjs ACCURACY_DIR=<folder> npm run test:e2e
```
`E2E_BACKEND_PORT`, `E2E_AI_PORT`, `E2E_FRONTEND_PORT` and `E2E_FRONTEND_DIST` move the stack aside when a dev stack already uses the default ports. The runner refuses any database that is not the `invoiceops_test` schema.

To measure real documents: put 20 or more non-sensitive invoices and scans in a folder, write their `labels.json` by hand from what each prints, and run the second command. Report the set size and the misses with the numbers, as above.

## Update 2026-12-23: an Indian GST invoice photographed as a PNG
A real test upload (`invoice_test.png`, a GST invoice) came out of local mode without its invoice date, due date, line items or quantities, and with the customer's GSTIN saved as the vendor's. The OCR text was complete; five rules lost it. Each is now fixed and covered by `services/ai-document-service/tests/test_local_ocr_invoice_layout.py` (built from that upload's OCR lines) and `tests/test_local_ocr.py`:
- **Dates printed as `15-Dec-2026`** (day, month name, four-digit year, separated by `-`, `/`, `.` or a space) were not recognised. The backend's date parser accepts the same forms (`value-parsers.ts`, with a test).
- **A value the OCR engine read apart from its label** (`Due Date` then `: 29-Dec-2026`) was treated as a "Label: value" line and skipped. A segment that starts with a lone colon is now the value of the label beside it.
- **An amount header whose rupee sign was misread** (`Amount (R)`, `Amount ()`) matched no table column, so the whole table was dropped. A trailing currency sign in a label is now ignored.
- **The "Bill To" block ended early** when one row held an address, `Due Date` and its value (three columns, taken for the table header), so the customer's GSTIN was saved as the vendor's. Values split off by OCR no longer count as columns.
- **A lone quantity digit** (`1`) scores just under the OCR engine's default cutoff (0.5) and was dropped, leaving the Qty column empty. The cutoff is now 0.3 (`MIN_TEXT_SCORE` in `ocr.py`); each line keeps its own score and every OCR-read value is still sent to review.

Checked on the stored OCR lines of that upload and on a drawn copy read by the real OCR engine: both dates, the customer GSTIN under `customer.gstin`, three line items with quantities. Not changed, by design: bank details (no field keys exist), currency when only the rupee sign is printed (symbols are ambiguous), and a total tax that the document does not print. An invoice already processed keeps its old result until it is processed again.

# 13 – Invoice Validation (deterministic)

Implemented in `apps/backend/src/validation` as pure functions over `decimal.js`. No LLM involvement. Rounding: `ROUND_HALF_UP` to org `moneyScale` (default 2); tolerance `roundingTolerance` (default 0.01 per document plus 0.01 per line) – both configurable per org.

## Rule catalogue
| Code | Severity | Rule |
|---|---|---|
| M001–M006 | ERROR | Mandatory: invoice number, invoice date, vendor, currency, total amount present; ≥1 line item where `requireLineItems` |
| M007 | WARNING | Due date earlier than invoice date |
| D001 | ERROR | Date unparseable/ambiguous without org locale hint |
| F001 | ERROR | Line: `qty × unitPrice − discount` ≠ `lineTotal` beyond tolerance (only when all inputs non-null) |
| F002 | ERROR | `Σ lineTotal` ≠ `subtotal` |
| F003 | ERROR | `subtotal − discount (+ shipping if taxable-excluded per config)` ≠ `taxableAmount` (when stated) |
| F004 | ERROR | `Σ tax components` ≠ `taxTotal` |
| F005 | ERROR | `taxable + taxTotal + shipping(+other) ` ≠ `totalAmount` |
| F006 | WARNING | Stated `amountPaid`/`balanceDue` inconsistent: `total − paid ≠ balanceDue` |
| F007 | ERROR/WARN | ERROR: a printed symbol or ISO code contradicts the invoice currency. WARNING: the invoice currency differs from the vendor's currency |
| F008 | WARNING | Negative or zero total |
| T001 | ERROR/WARN | Tax rate × taxable ≠ tax amount (per component, tolerance) |
| T002 | WARNING | GST: CGST ≠ SGST, or IGST together with CGST/SGST (intra/inter-state exclusivity) |
| T003 | WARNING | GSTIN syntax invalid (15 chars, state code 01–38/97/99, PAN pattern, entity char, 'Z', checksum char verified per the published mod-36 algorithm) – **syntactic only; no registry lookup** |
| T004 | INFO | GST state code of vendor vs customer GSTIN determines expected intra/inter-state components (hint only) |
| R001 | WARNING | Field below review threshold or missing confidence on mandatory field |

Checks that need a null input are **skipped and reported as SKIPPED**, never treated as zero. Rules are jurisdiction-aware: GST rules run only when the org/invoice tax regime is `IN_GST` or GSTIN present; VAT/other components validated generically (rate×base).

## Aggregate status
- `INVALID` if any ERROR; `NEEDS_REVIEW` if no ERROR but mandatory-field low confidence/AI unresolved flags; `WARNING` if only warnings; else `VALID`.
- INVALID blocks approval (HTTP 422 `VALIDATION_BLOCKS_APPROVAL`). Approver/Admin cannot override in POC.

## Persistence & rerun
Each run inserts an `InvoiceValidation` row (`results` JSON with expected/actual strings). Rerun automatically after extraction persist and after each correction; the latest row governs gating.

## Test vectors (see 23)
Correct totals; off-by-0.01 within tolerance; off-by-0.02 outside; GST 9%+9% on 1000.00; IGST 18%; GSTIN good/bad checksum; currency mismatch; null subtotal skipped; large values (1e12) preserved exactly.

## Implementation notes (session 5A)
- Discount, line discount and shipping are optional parts of a sum: when absent, none is applied. F003 and F005 accept a taxable amount with or without shipping and never add shipping twice. With no tax stated at all, F005 compares the base plus shipping with the total.
- Line rules use the rounding tolerance; document rules use tolerance × (1 + number of lines).
- F007 compares currency codes and symbols printed beside amounts (ERROR) and the vendor's currency (WARNING only: a vendor may bill in another currency and nothing on the invoice could be corrected). The organization base currency is not compared.
- T001 is an ERROR against a stated taxable amount and a WARNING when the base is derived from the subtotal.
- D001 fails when a printed date could not be read; day/month ambiguity is settled by the organization locale and flagged for R001.
- A run that is INVALID moves a submitted, undecided invoice back to NEEDS_REVIEW.
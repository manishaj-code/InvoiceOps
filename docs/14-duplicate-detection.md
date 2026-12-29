# 14 – Duplicate Detection

Runs in NestJS after extraction persist and after relevant corrections. Results in `DuplicateDetection`; **never auto-rejects**.

## Signals and categories
| Kind | Condition (same organization, excluding self, excluding soft-deleted) | Strength |
|---|---|---|
| EXACT_DOCUMENT | identical `sha256` | score 1.00 – detected at upload (before processing), user warned immediately |
| EXACT_INVOICE | same vendor (resolved vendor id, else same normalised vendor name/GSTIN) **and** same normalised invoice number | score 0.95 (+ amount/date equal → 1.00) |
| POTENTIAL | any of: (a) same vendor + same total + date within ±N days (default 7) + invoice numbers similar (Levenshtein ratio ≥0.85 after normalisation); (b) similar vendor name (token Jaccard/trigram ≥0.8) + same number + same total; (c) same vendor + same number but different total | score 0.5–0.9 weighted |

Normalisation: invoice number → uppercase, strip whitespace/punctuation/leading zeros; vendor → lowercase, strip legal suffixes (llc, ltd, pvt, inc…), collapse spaces.

## Output
`reasons: [{signal, detail, weight}]`, `score`, link to matched invoice. UI shows both invoices side-by-side (key fields + document), reasons, similarity, decision controls.

## Decisions
- `DISMISSED` – reviewer states not duplicate; never re-raised for the same pair (unique key).
- `CONFIRMED_DUPLICATE` – blocks approval of the newer invoice (422) unless decision reversed; invoice shown with "Duplicate" tag; optional reject action with prefilled comment (explicit user action).
- Pending duplicates (EXACT_*) show a banner and require a decision before approval: approval gate = no `PENDING` EXACT_* items; POTENTIAL are advisory (warning) but visible.

## Integrity
Index on (orgId, sha256), (orgId, vendorId, invoiceNumberNorm). Unique (invoiceId, matchedInvoiceId, kind). Detection is idempotent (upsert). Concurrent uploads of the same file are both stored and mutually flagged.

## Tests
Same checksum; same vendor+number different amount (potential, flagged); similar vendor names; valid recurring invoices (same vendor/amount, different number & month → no flag); dismissal persistence.

## Implementation notes (session 5A)
- Same vendor and number is EXACT_INVOICE unless both totals are known and differ (or the currencies differ); that case is POTENTIAL (signal (c), TC-DUP-03).
- The date window for signal (a) is a fixed 7 days (`POTENTIAL_WINDOW_DAYS`); the organization's `dateToleranceDays` belongs to reconciliation.
- A pair is one question: DISMISSED suppresses every kind, a decision applies to all its rows, and `invoiceId` is the newer invoice. Undecided matches that no longer hold are removed on rerun (EXACT_DOCUMENT stays).
- The gate (`approvals/approval-gate.ts`) blocks the newer invoice only.
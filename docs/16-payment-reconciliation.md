# 16 – Payment Reconciliation

## Sign convention (explicit)
`signedAmount = credit − debit` from the bank's point of view of the *account holder*: **negative = money out (debit)**, positive = money in (credit). Original `debit`, `credit`, `amount` columns and the full raw row are retained. If the CSV has a single `Amount` column, sign is taken as provided; a mapping option `amountSignMeaning: "negative_is_debit" | "positive_is_debit"` makes this explicit at import.
Accounts-payable settlement candidates = transactions with `signedAmount < 0`; matching uses `abs(signedAmount)`. Credits are never suggested against vendor invoices; they stay UNMATCHED unless the user uses an explicit "record vendor refund / credit" workflow (P2 – in POC, flagged "credit – manual review").

## Import
1. Upload CSV (≤5 MB, ≤10k rows) → stored in Supabase private bucket; sha256 recorded (re-upload of the same file → 409 with link to the existing batch).
2. Preview endpoint parses and returns headers, auto-suggested column mapping, first rows, row errors.
3. User confirms mapping → import in one transaction. Each row: parse date per specified format (explicit, no guessing across DD/MM vs MM/DD), parse amounts with Decimal (handles thousands separators, parentheses negatives), currency default from `accountLabel`/org if column absent.
4. **Dedup**: `externalTxnId` unique per org when present; else `rowFingerprint = sha256(date|signedAmount|currency|normalizedDescription|reference|accountLabel|occurrenceIndexWithinFile)` — the occurrence index lets genuinely identical same-day rows in one file import while preventing re-import of the same rows from an overlapping file. Skipped rows reported with reason.

## Manual entry (alternative to a file)
A person with `bank.import` can type bank rows in instead of importing a CSV (Reconciliation → **Add transaction**). The form takes account name, date, direction (money out = debit, money in = credit), amount, currency (default: organization base currency), description, reference and an optional bank transaction id. The amount is stored with the same sign convention as an imported row (`signedAmount`, negative = money out). Rows of one account are kept in one `source: MANUAL` statement ("Manual entries · <account>"), so matching, confirmation, reversal, money-in review and statement deletion work exactly as for a CSV statement. Identity and dedup follow the Import rules: a bank id identifies the row alone; otherwise the `rowFingerprint` applies, and a row that looks identical to one held is refused until the person confirms it is a separate transaction (a later identical row takes the next occurrence index). A manual row can be corrected or deleted only while it has no confirmed match (reverse the match first); saving a correction removes the row's open suggestions, so matching is run again. Every add, change and delete writes an audit row.

## Matching engine (deterministic, weighted, explainable)
For each unmatched outgoing transaction T, candidates = recorded Payments (not void, same currency, not already fully matched). Score components (weights in `reconciliation/matching.config.ts`):
| Signal | Weight |
|---|---|
| Exact payment reference / bank ref found in T.reference or description | 40 |
| Invoice number of an allocated invoice appears in T text | 20 |
| Exact amount (Decimal equality) | 25 |
| Currency equal (hard filter; mismatch excluded) | gate |
| Vendor name/alias token overlap in description | 10 |
| Date within tolerance (default ±3 days; scaled linearly) | 5 |
Classification (first rule that applies; thresholds in the config):
- EXACT_MATCH: the payment/bank reference is in the bank text **and** the amount equals the payment's unmatched amount (TC-REC-01);
- PROBABLE_MATCH: equal amount **and** either the date is within tolerance (TC-REC-02), the score is at least 60, or the bank text names the payment's invoice number or vendor (so a correct pair with a date gap is offered for a person to confirm or reject, not dropped; the date gap is shown in the reasons);
- PARTIAL_MATCH: reference or invoice number hit and T smaller than the payment – proposes T as the matched amount;
- AMOUNT_MISMATCH: reference or invoice number hit and T larger than the payment;
- POSSIBLE_DUPLICATE_PAYMENT: T has the same amount, currency and reference (or, with no reference, description) within tolerance as a debit already confirmed or already suggested in the run, or T names by reference and amount a payment the bank has already fully settled;
- UNMATCHED: none of the above (nothing is stored).

**Identifiers are whole words.** A payment reference or invoice number is found only as complete words of the reference or description, however punctuated: `INV-100` is found in "inv 100" and "INV100", never in "INV-1001" or "XINV-100".

**Never certain when tied.** If two payments fit one row equally well, or one payment fits two rows equally well, each such suggestion is PROBABLE (never EXACT, so bulk confirm skips it) and carries an `ambiguous` note naming the rivals.

**Several payments for one debit.** When no payment has the debit's amount, a single set of 2–3 open payments that add up to it exactly is suggested (each PROBABLE, note `combined`), provided the bank text names each one by reference or invoice number, or all belong to one vendor the text names. Two possible sets suggest nothing. Each payment is confirmed on its own.

The score ranks suggestions and explains them; it does not gate EXACT, because reference + amount + vendor + date reaches at most 80 and amount + date at most 30. Up to 3 suggestions are kept per transaction.
Each suggestion stores `score`, `class`, and `reasons[]` (`{signal, matched:boolean, weight, detail}`) displayed in UI. Suggestions are persisted as `ReconciliationMatch(status=SUGGESTED)` — **never final**. EXACT is still a recommendation; a human confirms (bulk "confirm all exact" is an explicit user action, audited per match). The bulk action confirms exactly the suggested amount: if the bank row or payment balance has changed since the run, the row is skipped with a reason instead of being matched in part.

## Findings (exceptions)
Every bank row has one category, computed on read (nothing extra is stored): `EXACT`, `LIKELY`, `PARTIAL`, `AMOUNT_MISMATCH`, `DATE_MISMATCH` (amounts agree, dates outside the tolerance), `MULTIPLE_CANDIDATES`, `DUPLICATE`, `UNMATCHED`, `MISSING_INVOICE` (the matched payment is applied to no invoice), `MATCHED`, `MONEY_IN`. The statement page shows for each row the reason, the exact amount difference, the days between the dates and the recommended next step; an unmatched row says why (no payment, a same-amount payment with nothing tying it, a rejected one, or one recorded after the last run). A suggestion whose payment has since been used elsewhere is marked stale and cannot be confirmed. Code: `reconciliation/findings/`.

## Human actions
Confirm · Reject (with reason; rejected pair not re-suggested) · Select payment manually · Partial/split (one transaction → several payments, one payment → several transactions; `matchedAmount` per link, Σ per transaction ≤ |T| and Σ per payment ≤ payment.amount) · Leave unmatched · Notes · **Create payment from transaction** (explicit; creates Payment with `bankTxnRef`, then optionally allocates to invoices, then matches) · Reverse a confirmed match (reason required; audited).

## Integrity
Locks on transaction and payment rows; partial unique index on active (txn, payment); cumulative matched amount checks; currency check; reversal never deletes. Reconciliation state on transaction: UNMATCHED / SUGGESTED / PARTIALLY_MATCHED / MATCHED.

## Reports
Reconciliation summary (counts per class/state, amounts), unmatched transactions (with age), exceptions (mismatch/duplicate).

# Phase 7 – Reconciliation (sessions 7A, 7B)

## Session 7A – Backend import + engine + API
**Read:** docs/16, 23 (TC-REC), 07, contracts §5,6,10.
**Entry check:** payments/allocations API (6A) green.
**Deliverables**
1. `reconciliation/csv`: parser (`csv-parse`), header detection + suggested column mapping, explicit date format selection (no guessing DD/MM vs MM/DD), amount parser (thousand separators, parentheses negatives, Decimal), `amountSignMeaning`, debit/credit → `signedAmount = credit − debit`, original columns + `rawRow` kept, currency default, row-level errors; `POST /reconciliation/preview` (parse only), `POST /reconciliation/upload` (file ≤5 MB, ≤10k rows, stored in bucket `…/bank/`, sha256 → `IMPORT_DUPLICATE_FILE` 409, single transaction, `externalTxnId` dedupe + `rowFingerprint` with within-file occurrence index, skipped rows reported, audit `bank.import`).
   Reuse `reconciliation/row-fingerprint.ts` (the seed already uses it).
2. Matching engine (`matching.config.ts` weights/thresholds, pure `scoreCandidate()` + `classify()`), only outgoing debits vs RECORDED payments same currency; reasons array; classes EXACT/PROBABLE/PARTIAL/AMOUNT_MISMATCH/POSSIBLE_DUPLICATE_PAYMENT/UNMATCHED; persists `Reconciliation` run + `ReconciliationMatch(SUGGESTED)`, skips rejected pairs; `POST /reconciliation/:id/run`; credits flagged "manual review", never suggested.
3. Endpoints: `GET /reconciliation` (statements/runs + summary), `GET /reconciliation/:id` (transactions with suggestions, filters by class/state), `POST /reconciliation/:id/match {bankTransactionId,paymentId,amount?,notes?}` (confirm/manual/partial/split: locks, cumulative ≤|txn| and ≤payment, currency check, `MATCH_EXCEEDS_AMOUNT`, unique active pair), `POST …/reject-match {matchId|pair,reason}`, `POST /reconciliation/matches/:id/reverse {reason}`, `POST /reconciliation/transactions/:id/record-payment` (explicit create payment from txn + optional allocations + match in one tx), updates `BankTransaction.reconState`, audit `match.*`. Bulk confirm-exact endpoint audits per match.
4. Tests: TC-REC-01..13, concurrency (double confirm), re-import overlap, same-day identical rows, isolation, sign convention fixtures, partial/split sums.
**Verification:** `npm run test:backend`; run import with `demo/bank/demo-bank-statement.csv` and print class distribution.

## Session 7B – Frontend
**Read:** docs/19 (screens 17–19), docs/16.
**Deliverables:** Bank Statement Upload (file → preview table → column mapping + date format + sign meaning → import result incl. skipped rows), Reconciliation Dashboard (statements, counts per class/state, exceptions), Reconciliation Details (transaction table, suggestion panel with **reasons list**, confirm / reject / manual select payment / partial amount / split / leave unmatched / notes / create-payment-from-transaction / reverse), confirm-all-exact with explicit dialog, updated payment allocation + invoice balance visible after confirm (links).
**From 7A:** API shapes are in docs/09 "Reconciliation". The dashboard list and detail already return counts (`summary`); run matching after an import (upload does not run it). Manual match needs the existing `GET /payments`; confirm-all uses `/:id/confirm-exact`. Send `Idempotency-Key` on match and record-payment. Live uploads need the bucket to accept `text/csv` (`node scripts/storage-check.mjs --allow-csv`).
**Verification:** component tests for mapping form and reasons list; manual demo steps 17–23; `npm run build`.

# 35 – Reconciliation Investigator

Explains what an unmatched money-out bank row paid. Rule-based: no language model, no AWS call, no cost. It only suggests; a person confirms. Design note: `agentic_ai/01-reconciliation-investigator.md`.

## Where it is
Statement page: **Investigate unmatched rows** (every unmatched money-out row) or, on an open row, **Investigate**. Each row shows the answer or "Not explained", and "What it tried". **Confirm** saves; **Not this one** only hides the answer on screen.

## Steps
Each step runs only if the earlier ones did not settle the row. The amount is what is still unmatched on the bank row. Same currency only.

| Step | Looks for | Result |
|---|---|---|
| 1 | A recorded, unmatched payment of this amount | Match it (best score; equal scores are all shown). A pair rejected earlier is skipped |
| 2 | Invoice numbers in the bank text (`INV-1042`, `inv 1042`, or `1042` beside the letters `INV`) | Those invoices are tried first; every later set must contain them |
| 3 | Vendor: of the quoted invoices, else named in the text, else one with an open invoice of this amount | Search is limited to these vendors |
| 4 | One open invoice with this outstanding amount | Pay it |
| 5 | Two to five invoices of one vendor adding up | Combined payment |
| 6 | The same sets less one configured deduction | Combined or single payment with adjustments |
| 7 | Exactly one quoted invoice, larger than the amount | Part payment; the rest stays open |
| – | A confirmed match of the same amount | Warning: possible double payment (shown with any result) |

Open invoice = processed, approved, unpaid or part-paid, outstanding above zero, with a vendor that is not deleted or merged. When several answers fit at the same step, all are shown (at most 5) and none is chosen.

## Deduction rules
Finance supplies them in `INVESTIGATOR_DEDUCTION_RULES` (JSON array, at most 20). The default is none: a short payment is then never assumed to be a deduction. The service refuses to start on a malformed value. The rates below are **examples only**; confirm real ones with a tax adviser.

```
INVESTIGATOR_DEDUCTION_RULES=[{"name":"TDS 2%","type":"PERCENT","percent":"2","appliesTo":"BEFORE_TAX"},{"name":"Bank charge","type":"UP_TO","maxAmount":"50.00","currency":"INR"}]
```

- `PERCENT`: of each invoice's `TOTAL`, or `BEFORE_TAX` (taxable value, else subtotal; skipped when the invoice has neither), rounded half-up to 2 decimals. Only for invoices with nothing yet allocated or adjusted.
- `UP_TO`: one fixed charge for the whole payment, in the named currency, booked on the largest invoice.
- Rules are not stacked: one rule explains a set.

## Limits
At most 5 invoices per payment; only the `INVESTIGATOR_MAX_VENDOR_INVOICES` (default 20, 1–50) most recent open invoices of a vendor; `INVESTIGATOR_TIME_LIMIT_MS` (default 2000) per row; 50 rows per request. A limit that is hit is named in the trace or above the results.

## API
| Route | Capability |
|---|---|
| `POST /api/reconciliation/:statementId/investigate` `{transactionId?}` | `recon.manage` |
| `POST /api/reconciliation/transactions/:id/explanation/confirm` `{proposalId}`, optional `Idempotency-Key` | `payment.write`; `adjustment.write` (Admin) too when the answer has a deduction |

Investigate returns `{rows: [{transactionId, txnDate, description, reference, amount, currency, status: EXPLAINED|AMBIGUOUS|NOT_EXPLAINED, proposals[], trace[], warnings[]}], totalRows, truncated, deductionRules[]}` and saves nothing. Confirm returns `{paymentId, matchId}`.

A proposal id is a hash of its facts (row, amount, invoices, amounts, rule). Confirm rebuilds the answer inside its own transaction and accepts only an id it produces again; the browser never sends amounts.

## What confirming writes (one transaction)
Payment → allocations → match → one adjustment per deducted invoice (reason = rule name) → a check that every invoice ends at the outstanding shown → audit row `investigation.confirmed`, in addition to the usual `payment.create`, `allocation.create`, `match.confirmed` and `adjustment.create`. For an already recorded payment only the match is written.

| Case | Response |
|---|---|
| Records changed since investigating, or the row is already matched | 409 `CONFLICT`, nothing written |
| Deduction and the user is not an Admin | 403 `FORBIDDEN` |
| Same `Idempotency-Key` again | the first result |
| Same key for something else | 409 `CONFLICT` |
| Another organization's row or statement | 404 |

## Database
No new table or column.

## Code
`apps/backend/src/investigator/` (`investigate.ts`, `search.ts`, `proposals.ts`, `rules.ts` are pure), `apps/frontend/src/features/reconciliation/InvestigatePanel.tsx`.

## Tests
`src/investigator/investigate.spec.ts`, `test/investigator.int-spec.ts`, `features/reconciliation/investigate.test.tsx`; both routes are in `test/helpers/route-table.ts`.

## Not built
Stored per-organization deduction rules, an AI Assistant card, and a remembered "Not this one".

# Agent 1: Reconciliation Investigator

Free, no model. Suggestion only. Shared rules: [README.md](README.md).

## Problem

Matching pairs one bank row with one payment. A combined payment, a part payment or a short payment (tax withheld, bank charge, discount) is left for the user to work out by hand.

## Goal of the agent

For every unmatched money-out row, explain the whole amount or say what was tried.

## How it decides

Each step runs only if the earlier ones did not settle the row.

| Step | Looks for | Next |
|---|---|---|
| 1 | A recorded payment with this amount | Found: propose the match (existing scoring) |
| 2 | Invoice numbers in the bank text | Found: test those invoices first |
| 3 | A vendor name in the bank text | Found: search only that vendor. Not found: vendors with an invoice of this amount |
| 4 | One open invoice with this outstanding amount | Found: propose it |
| 5 | Two to five open invoices of one vendor adding up to the amount | Found: propose a combined payment |
| 6 | The same sets less a configured deduction | Found: propose it, naming the deduction |
| 7 | An invoice number quoted but a smaller amount | Propose a part payment, rest stays open |
| 8 | A payment or match of the same amount already confirmed | Warn: possible double payment |
| 9 | Nothing | "Not explained", with the list of what was tried |

If two answers fit equally well, show both and pick neither.

**Limits:** same currency only; at most five invoices (the existing split limit); only the vendor's most recent open invoices are searched (configurable, for example 20); a time limit per row. If a limit is hit, say so.

## Worked example (invented)

Bank row, 14 Nov: `NEFT ACME SUPPLIES INV 1042 1051`, debit **₹2,37,800**.

| Invoice | Before GST | GST 18% | Total | TDS 2% on before-GST | To pay |
|---|---|---|---|---|---|
| INV-1042 | 1,25,000 | 22,500 | 1,47,500 | 2,500 | 1,45,000 |
| INV-1051 | 80,000 | 14,400 | 94,400 | 1,600 | 92,800 |
| **Sum** | 2,05,000 | 36,900 | 2,41,900 | 4,100 | **2,37,800** |

Trace:
1. No payment of ₹2,37,800.
2. The text quotes 1042 and 1051.
3. Vendor: Acme Supplies.
4. Together they are ₹2,41,900, which is ₹4,100 more.
5. 2% of the before-GST value is ₹4,100. Nothing is left unexplained.

Screen says: "Pays INV-1042 and INV-1051, less ₹4,100 TDS (2%)."

## What confirming does

1. Record one payment of ₹2,37,800 from the bank row.
2. Allocate ₹1,45,000 and ₹92,800.
3. Book adjustments of ₹2,500 and ₹1,600 with the reason "TDS 2%".
4. Confirm the match.

This needs one new service method that does all four **in one transaction**. Booking an adjustment needs `adjustment.write`, which only an **Admin** has. An Accountant can confirm proposals without a deduction, and sees "needs an Admin" on the others.

## Deduction rules

Finance must supply them; the agent must not guess. First version: a short configured list (name, percent or fixed maximum, applies to before-tax or total). Invented examples: TDS 2% on before-tax, bank charge up to ₹50, early-payment discount 2% on total. Confirm real rates with a tax adviser.

## Files

Reused:

| File (under `apps/backend/src`) | Used for |
|---|---|
| `reconciliation/matching/score.ts`, `suggest.ts` | Step 1 and text matching |
| `reconciliation/candidate-query.service.ts` | Candidate payments |
| `reconciliation/transaction-payment.service.ts` | Record a payment from a bank row |
| `payments/invoice-payments.service.ts`, `allocation.service.ts`, `row-locks.service.ts` | Outstanding, allocations, adjustments, locking |
| `assistant/recon/recon-actions.service.ts` | Pattern for propose, then confirm |

New:

| File | Job |
|---|---|
| `apps/backend/src/investigator/search.ts` | Pure search: invoice sets and deductions |
| `apps/backend/src/investigator/investigate.ts` | Pure step logic and trace |
| `apps/backend/src/investigator/investigator.service.ts`, `.controller.ts`, `.module.ts` | Load data, routes, confirm |
| `apps/frontend/src/features/reconciliation/InvestigatePanel.tsx` | Results, trace, confirm |

## API (proposed)

| Route | Capability |
|---|---|
| `POST /api/reconciliation/:id/investigate` (returns results, saves nothing) | `recon.manage` |
| `POST /api/reconciliation/transactions/:id/explanation/confirm` | `payment.write`, plus `adjustment.write` if there is a deduction; `Idempotency-Key` |

Confirm rebuilds the proposal on the server and refuses it if the records changed. It never trusts amounts sent by the browser.

**Database:** no new table in the first version. Stored deduction rules per organization would be a later migration.

## Tests

Each step alone; the worked example; two equal answers; other currency; more than five invoices; row already matched; changed outstanding between show and confirm; double confirm; Accountant with a deduction refused; other organization 404; rollback if any of the four writes fails.

## Sessions

1. Search and step logic with unit tests.
2. Investigate and confirm routes, transaction, integration tests.
3. Screen and browser test.
4. (Optional) stored deduction rules and an assistant card.

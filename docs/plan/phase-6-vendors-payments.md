# Phase 6 – Vendors & payments (sessions 6A, 6B)

## Session 6A – Backend
**Read:** docs/15, 03 (FR-VEN, FR-PAY), 07 (money rules), contracts §5,6,10,11.
**Entry check:** `computePaymentStatus` exists (2B); seeded payments consistent.
**Deliverables**
1. `vendors`: `GET/POST /vendors`, `GET/PATCH /vendors/:id`, `POST /vendors/:id/deactivate`, `POST /vendors/:id/merge {intoId, confirm:true}` (admin; repoints invoices/payments, sets `mergedIntoId`, audit), `GET /vendors/:id/invoices|payments`, totals (invoice total, outstanding, paid) computed with Decimal aggregates; GSTIN syntactic validation (reuse 5A validator); vendor suggestion endpoint for AI-extracted vendors (`GET /vendors/suggest?name=&gstin=`) exact GSTIN/normalised match first, similar = suggestion only; linking an invoice to a vendor (`POST /invoices/:id/vendor {vendorId}` – accountant, audited, revalidates duplicates).
2. `payments`: `POST /payments` (number `PAY-000001` per org via counter inside tx), `GET /payments` (filters), `GET /payments/:id` (allocations, matches), `POST /payments/:id/allocations` (rules docs/15: payable invoice approved/SUCCEEDED, currency, ≤unallocated, ≤outstanding unless `allowOverpayment`+reason; row locks ordered by id; idempotency key; recalculation of `allocatedAmount` + `paymentStatus` via `computePaymentStatus` in same tx), `POST …/allocations/:aid/reverse`, `POST /payments/:id/void`, `POST /invoices/:id/adjustments` (admin). `GET /invoices/:id/payments` (allocations + outstanding). Audit for every mutation.
3. Tests: TC-PAY-01..10 incl. **concurrent allocation test** (parallel requests never exceed amounts), rounding, isolation, rejected/unapproved not payable, approval untouched by payment, cache equals recomputation from rows.
**Verification:** `npm run test:backend`.

## Session 6B – Frontend
**Read:** docs/19 (screens 13–16), docs/09 (Vendors and Payments).
**From 6A:** send an `Idempotency-Key` with every create/allocate request; every payment POST answers with the full payment detail; `GET /invoices/:id/payments` gives `payable`/`notPayableReason`. Approver has no `payment.view`: hide payment panels and the vendor payment history. There is no reactivate route.
**Deliverables:** Vendor list/detail (history, totals, outstanding, payment history, create/edit/deactivate, merge dialog with explicit confirmation), vendor linking control on invoice detail (suggestions shown, human-confirmed), Payment list (filters, unallocated indicator), Payment create form (with optional allocation rows, live remaining-amount calc using string-decimal helper that mirrors backend – no float math), Payment detail (allocations, reverse, void), invoice detail **Record payment** action (approved & outstanding>0; prefills outstanding) + payments panel + outstanding amount.
**Built (6B):** routes `/vendors`, `/vendors/:vendorId`, `/payments`, `/payments/new` (`?invoiceId=` prefills from the invoice; `payment.write`), `/payments/:paymentId`; invoice page vendor control, Payments tab (`payment.view`), Record payment button and admin adjustment dialog. Shared string-decimal helper `utils/money.ts`.
**Verification:** component tests for allocation form math/guards; manual: record partial then final payment, observe status changes; `npm run build`.

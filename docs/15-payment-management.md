# 15 – Payment Management

## Concepts (kept separate)
- **Payment** – a recorded outgoing payment to a vendor (amount, currency, date, reference, method, optional bank txn ref).
- **PaymentAllocation** – assignment of part of a payment to an invoice.
- **BankTransaction** – imported statement row (not a payment).
- **ReconciliationMatch** – link between a BankTransaction and a Payment (see 16).

## Creating a payment
`POST /payments {vendorId, paymentDate, amount, currency, reference, method, bankTxnRef?, notes?, allocations?[]}`
- Allowed roles A, C. `paymentNumber` generated per org (`PAY-000001`).
- Optional immediate allocations are validated and applied atomically.
- Payment without allocations = **unallocated** (valid state, shown in list with "Unallocated" amount).

## Allocation rules (enforced in one DB transaction, row locks, ordered)
1. Invoice must be `processingStatus=SUCCEEDED`, `approvalStatus=APPROVED`, not soft-deleted, not VOID. Rejected/unapproved → 422 `INVOICE_NOT_PAYABLE`.
2. `payment.currency == invoice.currency` else 422 `CURRENCY_MISMATCH`.
3. `Σ allocations(payment) + new ≤ payment.amount`.
4. `allocated(invoice) + new ≤ outstanding(invoice)` unless `allowOverpayment=true` with explicit flag, which records `isOverpaymentCredit` on the surplus part and results in `OVERPAID`; the UI requires confirmation and reason.
5. `amount > 0`, scale ≤ currency scale.
6. Idempotency via `Idempotency-Key` header, stored on the payment (when it is created with the key) and on the allocation rows.
7. An invoice linked to a vendor can only be paid from a payment to that vendor. An invoice with no linked vendor can be paid from any.

A surplus is stored as its own allocation row with `isOverpaymentCredit`; its reason is in the audit entry. A deactivated vendor can still be paid for what is already owed; a merged one cannot.

## Recalculation
After any allocation/reversal/adjustment: `allocated = Σ active allocations`; `outstanding = total − allocated − Σ adjustments`; set `paymentStatus` (UNPAID/PARTIALLY_PAID/PAID/OVERPAID). Cache column `allocatedAmount` is verified by a test that recomputes from rows.

## Reversal / void
Allocation reversal sets `reversedAt/By` (row kept; an accountant only their own, on the same UTC day) and recalculates; payment void only when no active allocations and no confirmed matches (otherwise reverse those first). All audited with reason.

## Adjustments
`InvoiceAdjustment` (credit note/write-off style, signed) recorded by Admin only on a payable invoice, reason mandatory, included in outstanding formula. A positive one cannot exceed the outstanding amount. Minimal in POC (P2 for richer credit-note workflow).

## Approval ≠ payment
Approving never changes `paymentStatus`; allocating never changes `approvalStatus` or approval history. "Mark as Paid" in the reference screenshot is implemented as **Record payment** opening the payment form pre-filled with outstanding amount.

## Views
Payment list (filters: vendor, date, status, allocated/unallocated), payment detail (allocations, matched bank transaction, audit), invoice detail payments panel and outstanding amount.

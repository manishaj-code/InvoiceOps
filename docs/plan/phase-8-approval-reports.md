# Phase 8 – Approvals & reports (sessions 8A, 8B)

## Session 8A – Backend
**Read:** docs/17, 03 (FR-REP), 09, contracts §5,10,11.
**Entry check:** `assertApprovable` and submit endpoint exist (5A/5B).
**From 5B:** `POST /invoices/:id/submit` (`approvals/submission.service.ts`) already resubmits a rejected invoice, but only from `reviewStatus=NEEDS_REVIEW`: reject must set that (or a correction must happen first). Approve and reject must increment `version` so a concurrent correction is refused. `PATCH /invoices/:id` returns `INVOICE_LOCKED` once approved, so reopen is the only way back.
**From 6A:** allocations and adjustments require `approvalStatus=APPROVED` and lock the invoice row (`payments/row-locks.service.ts`); reopen must lock the same row before counting active allocations. Payment rows and sums are in `payments/` (`loadSettlement`, `paymentSummary`).
**Deliverables**
1. `approvals`: `GET /approvals` (`?queue=approver|accountant`; approver = REVIEWED & PENDING; accountant = NEEDS_REVIEW), `POST /invoices/:id/approve {comment?}`, `POST /invoices/:id/reject {comment}` (required), `POST /invoices/:id/reopen` (admin; blocked if active allocations), resubmit after rejection. Single-tx conditional `UPDATE … WHERE approvalStatus='PENDING' AND version=?`; `Idempotency-Key` + repeat-approve returns existing decision (no duplicate Approval row); conflicting action → 409; segregation-of-duties (`SEGREGATION_OF_DUTIES`, admin override audited); approval never touches paymentStatus; rejected not payable (assert in payment tests). Review-count endpoint `GET /approvals/count` for sidebar badge.
2. `reports`: 10 reports (invoice summary, vendor summary, outstanding, paid, unpaid, duplicates, tax summary, payment summary, reconciliation summary, unmatched transactions) with filters (date, vendor, status, payment status), JSON + CSV + XLSX (`exceljs`), CSV/XLSX formula-injection neutralisation, role limits (approver: invoice & approval only), audit `report.export`, DB queries only, Decimal-string money.
3. Tests: TC-APP-01..08, concurrency (two approvers), idempotency, report totals equal seed-derived expected values, export injection, isolation across every report.
**Verification:** `npm run test:backend`.

## Session 8B – Frontend
**From 8A:** routes and shapes are in docs/09 "Approvals" and "Reports". Build the report picker and filters from `GET /reports` (it is already role-limited). Send the invoice `version` and an `Idempotency-Key` with approve/reject/reopen; `GET /invoices/:id` now returns `submittedById` for the disabled-with-reason state (an admin may approve their own submission). Reopen requires a comment. The sidebar badge is `GET /approvals/count` `total`. Downloads need an authorized fetch; the file name is in `Content-Disposition`.
**Read:** docs/19 (screens 12, 20), docs/17.
**Deliverables:** Review Queue page (+ sidebar badge from count endpoint), Approve/Reject dialogs on invoice detail (comment, disabled-with-reason states, segregation message), approval history in Activity tab, Reopen (admin), Reports page (report picker, filters, table preview, CSV/Excel download via authorized fetch), notification bell showing actionable counts only.
**Verification:** component tests; manual demo steps 14–16, 24–25; `npm run build`.

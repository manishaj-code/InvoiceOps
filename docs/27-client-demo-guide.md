# 27 – Client Demo Guide

## Honesty panel (present at the start)
| Capability | Status now |
|---|---|
| Upload, extraction, validation, duplicates, correction, approval, payments, reconciliation, reports | **Implemented & tested**: automated unit/integration/component suites plus a Playwright run of these 25 steps on the demo adapter (`npm run test:e2e`) |
| Live AWS Textract / Bedrock | **Live-verified on 7 generated demo PDFs only** (64 of 64 labelled values exact, docs/04). Not tried on real supplier invoices, scans or rotated pages; the 25 steps were run on the demo adapter, not live. The demo adapter is labelled in the UI |
| Supabase DB/Storage | **Live-verified**: every development and test run uses the real project (private bucket, append-only audit table) |
| Docker images | **Not built or run** (no Docker daemon was available) |
| Sign-up | Open to anyone who can reach the API; whether to restrict it is an undecided client question (docs/20) |
| Bank connectivity, GST portal, accounting sync | **Not implemented** (out of scope) |
This table is updated to actual results before any client session.

## Demo accounts (seeded, fictional)
admin@demo.invoiceops.test · accountant@demo… · approver@demo… (passwords in seed script output, demo only).

Files: upload `demo/invoices/SUM-2026-00432.pdf`, then `...-rescan.pdf` for the duplicate (step 12), `CL-7902-wrong-total.pdf` for the correction (step 13) and `demo/bank/demo-bank-statement.csv` (step 18).

**Before step 18** the bank rows need payments to match; the seed deliberately does not create them (they are PAYMENTS[4..7] in database/seed/banking.ts). Record them on the Payments screen first, or the matching run suggests nothing: Indigo Print Works INR 10,620.00 ref NEFT-DEMO-1005 (2026-11-25), Northwind Facility Care USD 1,000.00 ref ACH-DEMO-1006 (2026-11-20), Harbor Cloud Services USD 600.00 ref ACH-DEMO-1007 (2026-11-27), Saffron Tech INR 50,000.00 ref NEFT-DEMO-1008 (2026-11-30). The Playwright run creates them through the API. The matching run then classified the CSV rows as one exact (Indigo), one probable (Northwind), one partial (Harbor, 350.00 against 600.00), one amount mismatch (Saffron, 50,500.00 against 50,000.00), one unmatched card purchase and one money-in row to review (observed in the 2026-12-18 E2E run).

## Script (25 steps, master prompt §14)
1 Login as Accountant → 2 Dashboard (point out "Demo data" flag) → 3 Upload `demo-invoices/SUM-2026-00432.pdf` → 4 Show it in private storage (document opened via authorized endpoint; bucket not public) → 5 Processing Status timeline (**state live vs demo**) → 6 Extracted fields → 7 Bedrock normalisation panel (model ID, transformations, flagged fields; or "unavailable") → 8 Line items → 9 Confidence (only provider values) → 10 Click Invoice number → page + highlight → 11 Validation results (tax math with Decimal) → 12 Upload a re-scan/duplicate → duplicate banner with reasons → 13 Correct an erroneous field (e.g. total) → revalidate → 14 Submit for approval → 15 Login as Approver → 16 Approve (note: payment status still Unpaid) → 17 Payments: record partial payment, allocate → 18 Upload `demo-bank-statement.csv` with mapping → 19 Run reconciliation → 20 Matched (exact) with reasons → 21 Partial and unmatched, amount-mismatch examples → 22 Manually confirm one match → 23 Show payment allocation and invoice outstanding/PARTIALLY_PAID → 24 Reports → 25 Export reconciliation report (CSV/XLSX).

## AI Assistant script (Admin or Accountant)
On freshly seeded data. Statement file (save as `assistant-statement.csv`):

```
Date,Description,Reference,Debit,Credit,Currency
2026-12-20,Payment HCS-10190 Harbor Cloud Services,REF-AST-1,1674.00,,USD
2026-12-21,Office rent,REF-AST-2,900.00,,USD
```

1 Open **AI Assistant** and say how questions are read (the screen states it) → 2 Drop `demo/invoices/HCS-10190-two-pages.pdf` and the CSV, **Start processing** → 3 Show the extracted details and the match *proposal* (nothing is confirmed) → 4 **Submit for approval**, confirm on the card → 5 "What is the total amount of HCS-10190?", then "Who is the vendor?" (follows the same invoice) → 6 "What is the total outgoing amount in the uploaded statement?" → 7 **Show** the 900.00 row, ask "Reconcile this transaction with CL-7810" → 8 **Record payment**, confirm (CL-7810 is partly paid) → 9 "Unmatch this transaction", give a reason (the payment stays recorded) → 10 "Compare this month's expenses with last month" → 11 "Approve HCS-10190": an Accountant is told why not → 12 **Download Excel**.

Do not claim the assistant moves money, understands any wording, or has been checked with a live model on these questions.
## Keyboard tips for the demo
Ctrl/Cmd+K opens search (pages, actions, invoices, vendors). `g` then `i` / `r` / `v` / `p` / `c` / `e` jumps to Invoices, Review queue, Vendors, Payments, Reconciliation, Reports, and `g` then `t` opens Daily Operations; `?` lists every shortcut for the signed-in role. Step 24 opens Reports from its card list (`/reports`), then the Invoices report for the CSV export.

## Talking points
Evidence-backed extraction, human-in-the-loop, deterministic financials, audit trail. Never say "100% accurate". Say what is demo-only.

## Reset
`npm run seed:reset` restores deterministic dataset (flagged demo).

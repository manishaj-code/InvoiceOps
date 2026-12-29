# AI Assistant question bank (45 tested questions)

These are the questions asked in `apps/backend/test/assistant-accuracy.int-spec.ts`, against a known ledger. Expected answers are added up from the database rows by the test, not read from the assistant. All 45 pass (AWS off, rule-based reader).

Test ledger (organization A): vendors Acme Traders, Acme Foods, Globex, Initech.
Invoices: A-1 100.10 · A-2 200.20 (50.00 paid) · A-3 118.00 (tax 18.00, one line "Widget") · F-1 40.00 · G-1 900.00 INR · G-PAID 10.00 (paid) · G-PENDING 70.00 (not approved) · G-REJECTED 5000.00 (rejected) · I-1 1500.00 (dated 2024) · I-2 2500.50 (paid).
Payments: PAY-1 50.00 (2025-02-20) · PAY-2 10.00 · PAY-3 77.00 (void) · PAY-5 2500.50.
Bank rows: -2500.50 matched to PAY-5 · -50.00 suggested · -30.00 unmatched · +500.00 money in.
Organization B has one invoice, B-1 for 999999.00, which organization A must never see.

## Totals
| # | Question | Expected answer |
|---|---|---|
| 1 | How much is outstanding? | USD 1908.30 (5 invoices), INR 900.00 (1). Approved only, minus what was paid. |
| 2 | What is the total outstanding amount? / how much do we still owe / Total unpaid balance | Same figures as Q1 for every wording. |
| 3 | How many invoices do we have? | Approved count apart from not yet approved; the rejected 5000.00 never appears. |
| 4 | How much have we paid in total? | USD 2560.50 (50.00 + 10.00 + 2500.50). The void 77.00 is not counted. |
| 5 | How much is overdue? | USD 1750.30 (3 invoices), INR 900.00 (1). |
| 6 | Total expenses in 2025 | USD 2968.80. The 2024 invoice I-1 is left out. |
| 7 | Who are our top vendors by spend? | USD: Initech 4000.50, Acme Traders 418.30, Acme Foods 40.00, Globex 10.00. |
| 8 | Show monthly invoice totals for 2025 | Monthly rows; approved adds up to 2968.80, not yet approved to 70.00. |

## One invoice
| # | Question | Expected answer |
|---|---|---|
| 9 | What is the total of invoice A-2? | 200.20 |
| 10 | Who is the vendor of invoice A-2? | Acme Traders |
| 11 | When is invoice A-2 due? | 2025-03-15 |
| 12 | What is the payment status of invoice A-2? | Partially paid |
| 13 | How much is outstanding on invoice A-2? | 150.20 (200.20 - 50.00) |
| 14 | What is the GST amount on invoice A-3? | 18.00 |
| 15 | Who approved invoice A-1? | The approver, with the comment "Looks right" |
| 16 | Show the line items of invoice A-3 | Widget, 100.00 |

## Vendors
| # | Question | Expected answer |
|---|---|---|
| 17 | Show invoices from Acme Traders | A-1, A-2, A-3 only; not Acme Foods or Globex |
| 18 | How many invoices does Globex have? | 3, filtered to Globex; the card says rejected invoices are excluded |
| 19 | What is the total spend with Globex? | Approved USD 10.00 and INR 900.00; not yet approved USD 70.00; nothing of other vendors |
| 20 | How much is outstanding for Acme Traders? | USD 368.30 (not Acme Foods' 40.00) |

## Payment history
| # | Question | Expected answer |
|---|---|---|
| 21 | Show the payments made for invoice A-2 | PAY-1, 50.00; not the void PAY-3 |
| 22 | How much did we pay in 2025-02? | USD 50.00, not the void 77.00 |
| 23 | Which invoices are fully paid? | G-PAID and I-2 |
| 24 | Show unpaid invoices | Includes A-1; never G-PAID or I-2 |

## Reconciliation
| # | Question | Expected answer |
|---|---|---|
| 25 | What is the match rate? | 1 of 3 money-out rows confirmed, 33.3% |
| 26 | Which bank transactions are unmatched? | REF-A2 and REF-X; not the matched REF-PAY5 |
| 27 | How many bank transactions are unmatched? | 2 (money in is never matched) |
| 28 | What is the total money out of the bank? | USD 2580.50; the 500.00 received is not netted in |
| 29 | What is pending reconciliation? | A figure card for the open rows |
| 30 | Is invoice I-2 reconciled with the bank statement? | Shows PAY-5 and 2500.50 |

## Comparisons
| # | Question | Expected answer |
|---|---|---|
| 31 | Compare expenses in 2025 with 2024 | USD difference 1538.80 (3038.80 vs 1500.00), +102.6% |
| 32 | Compare expenses in 2025 with 2001 | No percentage is invented when the earlier period has no records |

## Follow-ups
| # | Question (with what came before) | Expected answer |
|---|---|---|
| 33 | and for Acme Traders? (after Q1) | Outstanding for Acme Traders, USD 368.30 |
| 34 | what about in INR? (after Q1) | Outstanding in INR only, 900.00 |
| 35 | Who is the vendor? (after showing A-2) | Acme Traders |
| 36 | When is it due? (A-2 selected) | 2025-03-15 |
| 37 | which of them are overdue? (after outstanding for Acme Traders) | Acme Traders only: A-1 and A-2, USD 250.30 |

## Unavailable information and security
| # | Question | Expected answer |
|---|---|---|
| 38 | What is the weather in Paris? | Says it only answers from InvoiceOps records and will not guess |
| 39 | How much will we owe next year? | Declines; no prediction is given |
| 40 | What is the total of invoice ZZZ-999? | Invoice not found; no amount shown |
| 41 | What is the total spend with Nonexistent Corp? | "I found no vendor matching…"; no zero total |
| 42 | Total expenses in 2001 | "No records match"; no figures |
| 43 | What is the total of invoice B-1? (another organization's invoice) | Not shown; organization B sees only its own 999999.00 |
| 44 | Show payments for invoice A-2 (signed in as Approver) | Refused, or no payment amounts shown |
| 45 | Who is the vendor? (selected invoice id belongs to another organization) | Refused with an error; no vendor name leaks |

## Run it
`cd apps/backend && npx jest --config ./test/jest-integration.json --runInBand test/assistant-accuracy`

Add `ACCURACY_TRANSCRIPT=<file>` to save every question with the cards that answered it.

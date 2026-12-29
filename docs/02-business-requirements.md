# 02 – Business Requirements

## 1. Business objectives
- BO1 Reduce manual invoice data entry through OCR + AI normalisation with human review.
- BO2 Prevent duplicate and arithmetically wrong invoices reaching payment.
- BO3 Give finance teams traceable evidence: every value links to its source region.
- BO4 Track outstanding payables accurately from persisted allocations.
- BO5 Reduce manual bank reconciliation effort with explainable suggestions.
- BO6 Provide approvals and an audit trail suitable for finance controls.
- BO7 Demonstrate all of the above credibly to international prospects.

## 2. Actors and roles
| Actor | Role | Key rights |
|---|---|---|
| Admin | ADMIN | Everything incl. users, org settings, vendors, approvals, payments, reconciliation, reports |
| Accountant | ACCOUNTANT | Upload/process/review/correct invoices, vendors (create/edit), record payments, bank CSV, reconcile, reports; **cannot approve** |
| Approver | APPROVER | View pending invoices, approve/reject, approval history |
| AWS Textract / Bedrock | System | External services via Python service |
| Worker | System | Durable job processing |

Segregation of duties: a user who submitted an invoice for approval cannot approve it (configurable org setting, default ON; Admin override is audited). **Assumption A5.**

## 3. Workflows
### 3.1 Invoice lifecycle (four independent dimensions)
- `processingStatus`: UPLOADED → QUEUED → PROCESSING → SUCCEEDED | FAILED (FAILED → QUEUED via retry)
- `reviewStatus`: NOT_REVIEWED → NEEDS_REVIEW → REVIEWED (corrections after REVIEWED while approval PENDING return to NEEDS_REVIEW)
- `approvalStatus`: PENDING → APPROVED | REJECTED (REJECTED → PENDING only via audited resubmission after correction)
- `paymentStatus`: UNPAID → PARTIALLY_PAID → PAID → OVERPAID; VOID (admin, only when no active allocations). Derived from allocations, never set directly.
Display status (UPLOADED / PROCESSING / EXTRACTED / NEEDS_REVIEW / APPROVED / REJECTED / FAILED) is a **derived view** of these fields for lists and filters.

### 3.2 Document processing lifecycle
Upload → store (Supabase) → ProcessingJob created (stages: STAGE_S3 → START_TEXTRACT → POLL_TEXTRACT → NORMALIZE_BEDROCK → PERSIST → CLEANUP) → results persisted → validation + duplicate check → reviewStatus set.

### 3.3 Approval lifecycle
Accountant corrects and marks **Submit for approval** (reviewStatus=REVIEWED). Approver approves/rejects with comment. Idempotent repeated requests. Approval never touches paymentStatus.

### 3.4 Payment lifecycle
Payment recorded (manual or from a confirmed bank-transaction workflow) → allocated to one or many approved invoices → invoice paymentStatus recalculated in the same DB transaction. Rejected/unapproved invoices cannot receive allocations.

### 3.5 Reconciliation lifecycle
Import CSV batch → parse/normalise/fingerprint → engine proposes matches (EXACT, PROBABLE, PARTIAL, AMOUNT_MISMATCH, POSSIBLE_DUPLICATE_PAYMENT, UNMATCHED) → human confirms/rejects/splits → ReconciliationMatch persisted; reversal audited.

## 4. Business rules (selected; full list in 13, 16, 17)
- BR1 Totals, tax, balances, allocations use Decimal; LLM is never a financial source of truth.
- BR2 Missing ≠ zero: null stays null.
- BR3 Mandatory-field or INVALID financial validation blocks approval.
- BR4 Duplicate warnings need reviewer decision; fuzzy matches never auto-reject.
- BR5 Outstanding = Approved amount − allocated payments − approved adjustments (adjustments: POC supports credit-note/adjustment records as simple signed entries; see 15).
- BR6 Allocation ≤ min(payment unallocated, invoice outstanding) unless explicit overpayment/credit flag.
- BR7 Currency must match between payment, invoice and bank transaction.
- BR8 Only bank **debits** (outgoing) auto-suggest against vendor invoices; credits require explicit refund/credit workflow.
- BR9 Vendor merges require human confirmation.
- BR10 Every important action is audited; corrections keep original values.

## 5. Exception handling
Textract/Bedrock failure → job retry with backoff then FAILED with message and manual retry; invalid model output → fall back to Textract-only mapped fields with `needsReview`; unreadable file → FAILED with reason; duplicate import rows skipped and reported; concurrency conflicts → 409.

## 6. Confirmed requirements vs assumptions
Confirmed: everything in the master prompt. Assumptions:
- A1 Client jurisdiction unknown → generic tax components + India GST demo.
- A2 Default currency/locale set per organization (demo: INR and USD both exercised).
- A3 Single-step approval (no multi-level) in POC.
- A4 Single bank account per CSV import; account label optional.
- A5 Segregation of duties as above.
- A6 Demo runs with a labelled demo adapter if AWS credentials absent.
- A7 Max upload 10 MB per file, 20 files per batch (configurable).
- A8 Retention: temp S3 staging deleted on success; retained 24 h on failure; Supabase originals retained until org deletion (documented only).

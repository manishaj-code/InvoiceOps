# 08 – Database ER Diagram

```mermaid
erDiagram
  Organization ||--o{ OrganizationMember : has
  User ||--o{ OrganizationMember : joins
  Organization ||--o{ Vendor : owns
  Organization ||--o{ Customer : owns
  Organization ||--o{ Invoice : owns
  Vendor ||--o{ Invoice : issues
  Customer ||--o{ Invoice : billed
  Invoice ||--|| InvoiceDocument : "original file"
  Invoice ||--o{ InvoiceExtraction : attempts
  InvoiceExtraction ||--o{ InvoiceField : yields
  InvoiceField ||--o{ FieldCorrection : "corrected by"
  Invoice ||--o{ InvoiceLineItem : contains
  Invoice ||--o{ InvoiceTax : "tax components"
  Invoice ||--o{ InvoiceValidation : validated
  Invoice ||--o{ DuplicateDetection : "flagged as"
  Invoice ||--o{ Approval : decisions
  Invoice ||--o{ InvoiceAdjustment : adjusted
  Invoice ||--o{ ProcessingJob : processed
  Invoice ||--o{ PaymentAllocation : settled
  Payment ||--o{ PaymentAllocation : allocates
  Vendor ||--o{ Payment : paid
  Organization ||--o{ BankStatement : imports
  BankStatement ||--o{ BankTransaction : rows
  BankStatement ||--o{ Reconciliation : runs
  BankTransaction ||--o{ ReconciliationMatch : matched
  Payment ||--o{ ReconciliationMatch : matched
  Reconciliation ||--o{ ReconciliationMatch : produces
  Organization ||--o{ AuditLog : records
  User ||--o{ AuditLog : acts
```

Key separation: **BankTransaction ↔ Payment** (ReconciliationMatch) is independent of **Payment ↔ Invoice** (PaymentAllocation).

# 07 – Database Design

Supabase PostgreSQL, Prisma 6, UUID PKs (`@default(uuid())`), `createdAt/updatedAt` on all tables, money `Decimal @db.Decimal(18,2)` (rates/qty/unit price `(18,4)`), every business table carries `organizationId` with an index and org-scoped uniqueness.

## Enums
`Role{ADMIN,ACCOUNTANT,APPROVER}` · `ProcessingStatus{UPLOADED,QUEUED,PROCESSING,SUCCEEDED,FAILED}` · `ReviewStatus{NOT_REVIEWED,NEEDS_REVIEW,REVIEWED}` · `ApprovalStatus{PENDING,APPROVED,REJECTED}` · `PaymentStatus{UNPAID,PARTIALLY_PAID,PAID,OVERPAID,VOID}` · `ValidationStatus{VALID,WARNING,INVALID,NEEDS_REVIEW}` · `JobStatus{PENDING,RUNNING,WAITING,SUCCEEDED,FAILED,DEAD}` · `JobStage{STAGE_S3,START_TEXTRACT,POLL_TEXTRACT,NORMALIZE,PERSIST,CLEANUP}` · `DuplicateKind{EXACT_DOCUMENT,EXACT_INVOICE,POTENTIAL}` · `DuplicateDecision{PENDING,CONFIRMED_DUPLICATE,DISMISSED}` · `FieldSource{TEXTRACT,BEDROCK,MANUAL}` · `PaymentMethod{BANK_TRANSFER,CHEQUE,CARD,CASH,OTHER}` · `MatchClass{EXACT_MATCH,PROBABLE_MATCH,PARTIAL_MATCH,UNMATCHED,AMOUNT_MISMATCH,POSSIBLE_DUPLICATE_PAYMENT}` · `MatchStatus{SUGGESTED,CONFIRMED,REJECTED,REVERSED}` · `ProviderMode{LIVE,DEMO}` · `InvoiceSource{MANUAL,EMAIL}` · `MailSecurity{TLS,STARTTLS}` · `EmailMessageStatus{PENDING,IMPORTED,HELD,FAILED,REJECTED,IGNORED}` · `EmailAttachmentStatus{PENDING,STORED,IMPORTED,IGNORED,FAILED}`.

## Entities
| Entity | Purpose / key columns | Constraints & indexes |
|---|---|---|
| Organization | name, baseCurrency, locale, `moneyScale`, `roundingTolerance`, `confidenceHigh/Low`, `dateToleranceDays`, `requireSegregation`, `isDemo` | |
| User | email (unique), passwordHash, name, isActive, failedLogins, lastFailedLoginAt, lockedUntil | unique(email) |
| OrganizationMember | userId, organizationId, role | unique(userId, organizationId) — POC: one org per user |
| Vendor | name, normalizedName, address, email, phone, gstin, taxRegNo, isActive, mergedIntoId | unique(orgId, gstin) partial where not null; idx(orgId, normalizedName) |
| Customer | bill-to parties seen on invoices (name, address, gstin, taxId) | idx(orgId, normalizedName) |
| Invoice | vendorId?, customerId?, invoiceNumber, invoiceDate, dueDate, currency, poNumber, paymentTerms, invoiceType, subtotal, discount, taxableAmount, taxTotal, shipping, totalAmount, amountPaidStated, balanceDueStated, `processingStatus, reviewStatus, approvalStatus, paymentStatus`, `allocatedAmount` (derived cache), `isDemo`, `submittedById`, `version` (optimistic lock) | idx(orgId, processingStatus…), idx(orgId, vendorId, invoiceNumber), **unique(orgId, vendorId, invoiceNumberNorm) not enforced** (duplicates must be *stored and flagged*); |
| InvoiceTax | invoiceId, kind(CGST/SGST/IGST/VAT/OTHER), rate, amount, label | generic tax components |
| InvoiceDocument | invoiceId, storageKey, fileName, mimeType, sizeBytes, sha256, pageCount, `s3StagingKey`, `s3DeletedAt` | idx(orgId, sha256) |
| InvoiceExtraction | invoiceId, attempt, provider(TEXTRACT), providerMode, providerJobId, operation, rawResponseRef/JSON, pagesComplete, warnings, bedrockModelId, bedrockRegion, promptVersion, normalizedJson, normalizeState, timestamps | unique(invoiceId, attempt) |
| InvoiceField | extractionId/invoiceId, `fieldKey` (e.g. `invoice.number`), `group`, `rawText`, `extractedValue`, `normalizedValue`, `currentValue`, `source`(FieldSource), `confidence` (Decimal?, Textract only), `page`, `bbox` (JSON {left,top,width,height} normalised, or null), `polygon` JSON?, `evidence` JSON (block ids), `reviewRequired`, `correctedById`, `correctedAt`, `reviewedById`, `reviewedAt` (a person confirmed the reading as it stands; migration `20261223120000_invoice_field_reviewed`, additive) | unique(invoiceId, fieldKey) |
| FieldCorrection | fieldId, previousValue, newValue, userId, reason, at | append-only |
| InvoiceLineItem | invoiceId, lineNo, description, quantity, unit, unitPrice, discount, taxRate, taxAmount, lineTotal, page, bbox, confidence | unique(invoiceId, lineNo) |
| InvoiceValidation | invoiceId, runAt, status, `results` JSON [{code,severity,message,field,expected,actual}] | idx(invoiceId, runAt) |
| DuplicateDetection | invoiceId, matchedInvoiceId, kind, score, reasons JSON, decision, decidedById, decidedAt | unique(invoiceId, matchedInvoiceId, kind) |
| Payment | paymentNumber, vendorId, paymentDate, amount, currency, reference, method, bankTxnRef, status(RECORDED/VOID), notes, `idempotencyKey`, createdById, `isDemo` | unique(orgId, paymentNumber), unique(orgId, idempotencyKey) |
| PaymentAllocation | paymentId, invoiceId, amount, isOverpaymentCredit, createdById, reversedAt?, reversedById? | check(amount>0); idx(invoiceId), idx(paymentId) |
| InvoiceAdjustment | invoiceId, amount(signed), reason, approvedById | feeds outstanding |
| BankStatement | `source` CSV or MANUAL. CSV: an import batch with fileName, storageKey, sha256, columnMapping JSON (all three null for MANUAL). MANUAL: the one statement per account (`accountLabel`) that holds hand-entered rows, named "Manual entries · <account>". Also accountLabel, currency, rowCount, importedRows, skippedRows, importedById | unique(orgId, sha256); partial unique(orgId, COALESCE(accountLabel,'')) WHERE source = 'MANUAL' (raw SQL) |
| BankTransaction | statementId, externalTxnId?, rowFingerprint, rowNumber, txnDate, description, reference, debit?, credit?, `signedAmount` (= credit − debit), currency, `rawRow` JSON, reconState | **unique(orgId, externalTxnId)** where not null; **unique(orgId, rowFingerprint)** |
| Reconciliation | run record per statement: runAt, params, summary counts | |
| ReconciliationMatch | bankTransactionId, paymentId, status, class, score, `reasons` JSON, matchedAmount, notes, decidedById, decidedAt, reversedAt | unique active (bankTransactionId, paymentId) |
| Approval | invoiceId, action(SUBMITTED/APPROVED/REJECTED/RESUBMITTED), userId, comment, at, idempotencyKey | unique(invoiceId, idempotencyKey) |
| AuditLog | orgId, actorId, action, entityType, entityId, before JSON, after JSON, correlationId, ip, at | append-only (no update/delete grants for app role where practical); idx(orgId, entityType, entityId) |
| ProcessingJob | invoiceId, kind, status, stage, attempts, maxAttempts, nextRunAt, leaseUntil, lockedBy, providerJobId, providerMode, startedAt, deadlineAt, lastError | idx(status, nextRunAt); unique(invoiceId, kind, attempt) |
| EmailMailbox | one IMAP mailbox per organisation: host, port, security, emailAddress, `passwordEncrypted` (AES-256-GCM), folder, intervalMinutes, allowedSenders, enabled, testedAt, last check and error, checkpoint (`uidValidity`, `lastUid`), check lease | unique(orgId) |
| EmailMessage | an email seen by intake: messageKey, sender, subject, receivedAt, status, reason, attempts, `dmarcFailed`, who decided. No link to the mailbox, so history survives Disconnect | unique(orgId, messageKey); idx(orgId, status, receivedAt) |
| EmailAttachment | emailMessageId, partId, fileName, mimeType, sizeBytes, sha256, storageKey, status, reason, invoiceId | unique(invoiceId) |

`Invoice.source` (InvoiceSource, default MANUAL) says how the document arrived. Migrations `20261228120000_email_mailbox` and `20261228130000_email_messages`.

## Derived money rules (NestJS, Decimal)
- `allocatedAmount(invoice) = Σ active allocations`.
- `outstanding = totalAmount − allocatedAmount − Σ approved adjustments` (only meaningful when approved).
- `paymentStatus`: UNPAID if allocated=0; PARTIALLY_PAID if 0<outstanding; PAID if outstanding=0; OVERPAID if outstanding<0 (only via explicit overpayment credit). Recalculated in the same transaction as any allocation change.

## Transactions & concurrency
- Approval: `SERIALIZABLE`-equivalent via `UPDATE invoices SET … WHERE id=? AND approvalStatus='PENDING' AND version=?`; row count 0 → idempotent read.
- Allocation: lock payment and invoice rows (`SELECT … FOR UPDATE`, ordered by id to avoid deadlocks), recheck remaining amounts, insert allocation, update cache.
- Match confirm: lock bank transaction and payment; unique partial index prevents double matching.
- CSV import: single transaction per batch with `createMany skipDuplicates` on fingerprint/externalId.

## Multi-tenancy / RLS
All NestJS queries go through a `TenantPrisma` helper that injects `organizationId`. Supabase RLS is **not** relied upon for tenant isolation (Prisma connects as the table owner and bypasses it). RLS is however **enabled with no policies on every table**, which denies Supabase's public REST roles (`anon`, `authenticated`) all access. Every migration that creates a table must enable RLS on it; `test/db-constraints.int-spec.ts` fails otherwise. Documented in 20.

## Constraints added in raw SQL (`migrations/20261216000000_init`)
Partial unique: `BankTransaction(organizationId, externalTxnId)` where not null; `ReconciliationMatch(bankTransactionId, paymentId)` where status is SUGGESTED/CONFIRMED; `Vendor(organizationId, gstin)` for live (not deleted, not merged) vendors. Checks: `PaymentAllocation.amount > 0`; `BankTransaction.signedAmount = credit - debit` when either column is present. Trigger: `AuditLog` rejects UPDATE and DELETE.

## Connections
`DATABASE_URL` = pooled (Supavisor) string for runtime; `DIRECT_URL` = direct or session-mode string for `prisma migrate`. Exact host/port/params copied from the Supabase dashboard – not invented here. Soft deletion: `deletedAt` on Vendor, Invoice, Payment (void instead of delete); financial rows never hard-deleted.

## Hot decision: duplicates are stored
Because duplicates must be flagged rather than silently rejected, there is intentionally **no** unique constraint on (vendor, invoiceNumber). "Prevent duplicate financial records" is enforced at payment-allocation level (an invoice flagged CONFIRMED_DUPLICATE cannot be approved) and via the unique constraints on documents (sha256 → warning), bank transactions, and approvals.

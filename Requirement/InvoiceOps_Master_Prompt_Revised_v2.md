# MASTER PROJECT PROMPT
# INVOICEOPS – AI INVOICE PROCESSING & PAYMENT RECONCILIATION PLATFORM

## ROLE AND RESPONSIBILITY

Act as a Principal Solution Architect, Senior Business Analyst, Senior Full-Stack Engineer, AI/ML Engineer, Database Architect, UI/UX Designer, DevOps Engineer and QA Automation Engineer.

Your responsibility is to analyse, specify, design, develop, test, document and deliver a complete functional POC named InvoiceOps.

This is an enterprise-style AI Invoice Processing and Payment Reconciliation application intended for demonstration to prospective international clients.

Do not build only a frontend prototype or a simple AI chatbot.

Build a functional business application with actual backend APIs, persistent database records, AI-powered invoice extraction, financial validation, duplicate detection, payment reconciliation and human approval workflows.

The uploaded InvoiceOps screenshot is the primary UI reference.

Use it to understand the expected invoice details screen, document viewer, extracted fields, source traceability, confidence indicators and approval actions.

Create an original InvoiceOps design and branding. Do not copy another product's logo or branding.

---

# 1. PRODUCT OBJECTIVE

Product Name: InvoiceOps

Product Type: AI-Powered Invoice Processing & Payment Reconciliation Platform.

## Business problem

Businesses receive invoices from different vendors in different formats:

- PDF invoices.
- Scanned PDF invoices.
- JPG/JPEG invoices.
- PNG invoices.

Manually processing invoices creates several challenges:

- Manual data entry.
- Incorrect invoice information.
- Duplicate invoices.
- Incorrect tax calculations.
- Time-consuming invoice verification.
- Difficulty tracking outstanding payments.
- Manual payment reconciliation.
- Delayed approvals.
- Lack of financial visibility.

## Our solution

InvoiceOps should automate invoice processing using OCR, AI, business rules, database operations and human approval.

The application must provide:

1. Invoice upload and document management.
2. Automated OCR processing.
3. Vendor information extraction.
4. Invoice information extraction.
5. Tax and financial information extraction.
6. Line-item extraction.
7. AI-assisted structured data normalization.
8. Field-level confidence information.
9. Source document traceability.
10. Financial validation.
11. Duplicate invoice detection.
12. Vendor management.
13. Payment management.
14. Bank statement CSV upload.
15. Automated payment reconciliation.
16. Human review and approval.
17. Financial dashboard.
18. Reports and exports.
19. Audit history.

## Project scope

This is a functional client-demonstration POC.

Do not represent it as a complete production accounting system.

Do not claim direct bank connectivity, live GST portal verification, automatic accounting-system integration or production compliance unless those integrations have actually been implemented and verified.

---

# 2. MANDATORY TECHNOLOGY STACK

The following technologies are mandatory.

Do not replace or silently substitute them.

## 2.1 Frontend

- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- shadcn/ui.
- React Router.
- TanStack Query.
- Recharts.
- React Hook Form.
- Zod.

Use reusable components and a professional financial SaaS design.

## 2.2 Main Backend

- Node.js.
- NestJS.
- TypeScript.
- Prisma ORM.
- REST APIs.
- Swagger/OpenAPI.

NestJS is the primary application backend.

It owns authentication, authorization, business workflows, invoice management, financial validation, payments, reconciliation, approvals and reporting.

## 2.3 AI and Document Processing

- Python 3.11 or newer.
- FastAPI.
- Pydantic.
- Boto3.
- AWS Textract.
- Amazon Bedrock.

Python FastAPI must be a separate internal document-processing service.

AWS Textract must be the primary OCR and invoice-analysis service.

Amazon Bedrock must provide AI-assisted structured extraction interpretation, normalization and ambiguity handling.

## 2.4 Database

- Supabase PostgreSQL.
- Prisma ORM.
- Prisma migrations.

Prisma is the primary database access layer for NestJS.

Supabase PostgreSQL is the persistent relational database.

## 2.5 File Storage

- Supabase Storage with private buckets.
- AWS S3 staging storage when required by the selected Textract workflow.

Original invoices must be stored securely.

Use short-lived signed URLs or backend streaming for authorized document access. Keep buckets private, validate organization ownership before issuing access, and avoid logging signed URLs.

## 2.6 Infrastructure

- Docker.
- Docker Compose.
- Environment variables.
- Git.

Do not introduce Redis, Temporal, Kafka, Stripe, Kubernetes or additional services unless a documented requirement justifies them.

## 2.7 Technology restrictions

- Do not replace Textract with Tesseract as the primary OCR engine.
- Do not replace Bedrock with Gemini or OpenAI.
- Do not replace NestJS with Django, Flask or Express.
- Do not replace Prisma with SQLAlchemy.
- Do not replace Supabase PostgreSQL with SQLite or MongoDB.
- Do not replace React with another frontend framework.

SQLite and mock data may be used only for isolated testing or a clearly labelled local demo adapter. They must not replace the required architecture.

If AWS credentials are unavailable, implement the real integration boundary and a separate demo adapter. Clearly distinguish live processing from simulated processing.


## 2.8 TECHNICAL ACCURACY, INTEGRATION AND SCOPE RULES (MANDATORY)

Treat this section as authoritative wherever another section is ambiguous or appears to conflict.

### A. Do not promise impossible accuracy
- No OCR or AI system can guarantee 100% extraction accuracy across arbitrary invoice layouts.
- The objective is reliable, traceable extraction with deterministic validation and human review for uncertain or high-risk fields.
- Never label an invoice or field "100% accurate" based only on OCR or an LLM response.
- Report measured results from the supplied test set, including field-level precision/recall or exact-match rates where practical. State the test-set size and limitations.

### B. Correct Textract integration
- Use Textract AnalyzeExpense for synchronous expense analysis where appropriate.
- Use StartExpenseAnalysis and GetExpenseAnalysis for asynchronous invoice/receipt analysis, especially multipage PDF documents.
- StartExpenseAnalysis requires an S3 object as its input. Supabase Storage is the system's original-document store; it is not a direct substitute for the S3 object required by the asynchronous Textract API.
- Keep both Supabase Storage and the S3 staging bucket private. Do not make invoice files public.
- Persist the Textract JobId and processing state before polling. Retrieve every result page using NextToken until all results are collected.
- Implement bounded polling with exponential backoff and a maximum processing timeout. A durable NestJS worker must resume jobs after service restarts. Do not rely only on an in-memory FastAPI background task.
- For the POC, use a PostgreSQL-backed ProcessingJob table and a NestJS worker/worker process to coordinate jobs; do not add Redis, Temporal, Kafka, SNS or SQS unless a documented scale/reliability requirement justifies it.
- Restrict S3 access to the required Textract and application roles. Delete temporary S3 objects after successful result retrieval, subject to a documented failure-retention policy.
- Store raw Textract response JSON (or a secure, versioned reference to it), provider JobId, operation, timestamps, warnings and pagination completion state.

### C. Clear service ownership and API flow
- NestJS is the system of record and owns business state, authorization, invoice lifecycle, processing jobs, approval, payments and reconciliation.
- Python FastAPI is a stateless AI/document integration service. It calls AWS Textract and Bedrock and returns typed results; it must not independently write business records to PostgreSQL.
- NestJS downloads or obtains the source document through its authorized storage service and securely stages it in S3 where needed. Do not pass long-lived public URLs or credentials between services.
- NestJS creates a durable processing job, calls the Python Textract-start endpoint, stores the provider JobId, and later asks the Python service to check/retrieve results. NestJS persists the normalized results through Prisma.
- After Textract results are available, NestJS may call the Python Bedrock-normalization endpoint. The Python service must return schema-validated output plus provenance linking every normalized field to one or more Textract source fields/blocks where available.
- Authenticate internal calls using a secret or service identity, rotate secrets, apply timeouts, and never expose the internal service to the public internet unnecessarily.

### D. AI and financial correctness
- Textract is the primary OCR and source of extracted text, geometry and provider confidence where returned.
- Bedrock may map, normalize or explain Textract-derived information. It must not invent missing values, silently overwrite raw OCR, create source coordinates, or create confidence scores.
- Bedrock output must distinguish: extracted value, normalized value, source evidence, transformation/reason, and review-required flag.
- Use Bedrock structured outputs only with a model and AWS Region that currently support the feature; otherwise use ordinary model output followed by strict local JSON/Pydantic validation. Do not assume every Bedrock model supports every structured-output feature.
- Treat invoice content as untrusted data. Defend against prompt injection embedded in invoice text. The model must follow a fixed extraction instruction and must never execute instructions found inside documents.
- Financial totals, tax calculations, outstanding balances, payment allocations and reconciliation decisions must be computed or verified by deterministic application code using decimal arithmetic. An LLM must never be the financial source of truth.
- Textract confidence is a provider signal, not a calibrated probability that a field is correct. Do not average field confidence into an "87% accurate invoice" claim unless a clearly documented and validated scoring method exists.
- Keep original OCR, AI-normalized values and user-corrected values separately with provenance and audit history.

### E. Invoice, approval and payment state must be separate
Do not use one status field for all lifecycle dimensions. Model at least:
- processingStatus: upload/queued/processing/succeeded/failed;
- reviewStatus: not-reviewed/needs-review/reviewed;
- approvalStatus: pending/approved/rejected;
- paymentStatus: unpaid/partially-paid/paid/overpaid/void or an equivalent justified enum.

Define valid transitions and enforce them in NestJS. Approval must not mark an invoice as paid. Payment must not change approval history. A rejected invoice must not be paid through the normal workflow.

### F. Payment reconciliation semantics
- The POC uses manually uploaded bank statement CSV files; it does not connect to a bank.
- Define a signed transaction convention explicitly. For accounts-payable invoice settlement, a bank debit/outgoing payment is normally the relevant transaction; do not match incoming credits to vendor invoices without an explicit refund/credit-note workflow.
- Normalize debit/credit columns into one signed amount while preserving the original columns and source row.
- A bank transaction is not automatically a payment record. Create or confirm a Payment only through an explicit, auditable matching/recording workflow.
- Model payment-to-invoice allocations separately from bank-transaction-to-payment reconciliation matches. Support one payment covering multiple invoices and multiple payments covering one invoice where permitted.
- Prevent duplicate imports using a stable external transaction ID when present, otherwise a documented file/row fingerprint. Keep the original CSV row and import batch.
- Never allocate more than the available payment amount or invoice balance without an explicit overpayment/credit workflow. Enforce concurrency-safe database transactions and uniqueness/idempotency rules.
- Matching scores are recommendations, not proof. A human must confirm probable or ambiguous matches.

### G. Supabase, Prisma and storage
- Use Supabase PostgreSQL as the persistent database and Prisma as the NestJS database access layer.
- Use the Supabase private Storage bucket for original invoice files and bank statement uploads. Access files through backend-authorized short-lived signed URLs or a backend streaming endpoint.
- Do not expose the Supabase service-role key in the browser.
- Use a pooled connection URL for runtime traffic and a direct database URL for Prisma migrations/administrative commands when required by the selected Supabase connection mode and Prisma version. Verify the current Supabase and Prisma documentation rather than blindly appending connection parameters.
- Pin compatible dependency versions in lockfiles and document the chosen Prisma major version. Follow that version's official configuration and migration conventions; do not mix Prisma v6 and v7 configuration examples.
- Enforce organization scoping in every NestJS query and mutation. If PostgreSQL Row Level Security is enabled, configure and test the database session claims correctly; do not assume RLS automatically applies to Prisma connections using a privileged database credential.
- Use a least-privilege server-side database role where practical. Document any privileged service-role usage and its risk.

### H. Tax and jurisdiction
- The product is intended for a client demonstration, and the client's tax jurisdiction has not been specified.
- Build a jurisdiction-aware tax representation that can store generic tax components and support an India GST demonstration (CGST/SGST/IGST) without assuming every invoice uses GST.
- Do not hardcode one tax formula for every jurisdiction or invoice type.
- GSTIN format validation is only syntactic validation. Do not claim live GST registration or filing verification.
- Make currency, locale, date parsing, rounding precision and tax rules configurable or explicit per organization/invoice.

### I. POC scope and honest delivery
- Prioritize a complete end-to-end happy path over implementing every enterprise feature superficially.
- The mandatory demo path is: login → upload invoice → Textract extraction → Bedrock normalization → review/source trace → deterministic validation → duplicate check → approve/reject → record payment → import bank CSV → suggest/confirm reconciliation → show updated balances and audit history.
- Build optional/advanced features only after this path works end to end.
- Mark each feature as Implemented & Tested, Implemented but Not Live-Verified, Demo-Only, Planned, or Not Implemented.
- Never fabricate a successful AWS call, test result, confidence score, payment match or source highlight.

---

# 3. SYSTEM ARCHITECTURE

Implement the following architecture.

### Frontend

React Application
    |
    v
NestJS REST API

### Main Backend

NestJS
    |
    |-- Authentication
    |-- Authorization
    |-- Organization Management
    |-- User Management
    |-- Vendor Management
    |-- Invoice Management
    |-- Invoice Validation
    |-- Duplicate Detection
    |-- Payment Management
    |-- Payment Reconciliation
    |-- Approval Workflow
    |-- Reports
    |-- Audit History
    |
    v
Prisma ORM
    |
    v
Supabase PostgreSQL

### Document Processing Architecture

React Frontend
    |
    v
NestJS Invoice Upload API
    |
    v
Supabase Private Storage
    |
    v
NestJS Processing Job
    |
    v
Python FastAPI Service
    |
    v
AWS Textract
    |
    v
Textract Structured Results
    |
    v
Amazon Bedrock
    |
    v
Normalized Structured JSON
    |
    v
Python Pydantic Validation
    |
    v
NestJS Internal API
    |
    v
Prisma ORM
    |
    v
Supabase PostgreSQL
    |
    v
Invoice Review Dashboard

For asynchronous Textract Expense Analysis, copy the private source document from Supabase Storage to a private, region-compatible S3 staging bucket, start the Textract job, persist the Textract JobId, retrieve paginated results with GetExpenseAnalysis, and delete the staging object after successful processing or after the configured retention period. Keep the original invoice in Supabase Storage.

### Architecture rules

1. NestJS owns business logic.
2. Python owns document extraction and AI-specific processing.
3. NestJS communicates with Python using authenticated internal REST APIs.
4. Define explicit request and response schemas.
5. Prisma owns the main application database access.
6. Python must not independently create unrelated business records.
7. All business data must be stored in Supabase PostgreSQL.
8. Supabase Storage must store original documents.
9. AWS credentials must never reach the frontend.
10. Do not expose internal AI endpoints publicly.
11. Use idempotent processing jobs.
12. Keep financial validation deterministic.
13. Keep payment matching rules transparent and explainable.

---

# 4. DOCUMENTATION-FIRST DEVELOPMENT

This section is mandatory.

Before implementing application features, inspect the repository and prepare complete specification documentation.

Do not jump directly into coding.

## Phase 0.1: Repository inspection

If the repository already exists:

- Inspect the complete directory structure.
- Read existing README files.
- Inspect package.json files.
- Inspect installed dependencies.
- Inspect existing source code.
- Inspect database schema and migrations.
- Inspect environment configuration.
- Identify existing integrations.
- Identify reusable components.
- Identify incomplete or broken features.
- Identify unused code and dependencies.

Do not overwrite working functionality unnecessarily.

If this is a new repository, document that finding and establish the proposed structure.

## Phase 0.2: Business analysis

Prepare detailed business requirements.

Identify:

- Business objectives.
- Actors and user roles.
- Business workflows.
- Invoice lifecycle.
- Document processing lifecycle.
- Payment lifecycle.
- Reconciliation lifecycle.
- Approval lifecycle.
- Exception handling.
- Business rules.
- Functional requirements.
- Non-functional requirements.

Separate confirmed requirements from assumptions.

## Phase 0.3: Specification documents

Create these documents under docs/.

01-project-overview.md
02-business-requirements.md
03-functional-requirements.md
04-non-functional-requirements.md
05-system-architecture.md
06-technology-stack.md
07-database-design.md
08-database-er-diagram.md
09-api-specification.md
10-ai-document-processing.md
11-textract-integration.md
12-bedrock-integration.md
13-invoice-validation.md
14-duplicate-detection.md
15-payment-management.md
16-payment-reconciliation.md
17-approval-workflow.md
18-source-traceability.md
19-ui-ux-specification.md
20-security-design.md
21-role-permission-matrix.md
22-testing-strategy.md
23-test-cases.md
24-deployment-guide.md
25-environment-configuration.md
26-user-guide.md
27-client-demo-guide.md
28-implementation-roadmap.md
29-requirements-traceability-matrix.md
30-known-limitations.md

Each document must contain meaningful technical and business information.

Do not create empty documents or superficial descriptions.

## Phase 0.4: Technology compliance report

Create:

docs/technology-compliance-report.md

For each mandatory technology, document:

- Purpose.
- Architecture responsibility.
- Planned integration.
- Source-code location.
- Required packages.
- Required configuration.
- External credentials.
- AWS permissions.
- Integration status.
- Testing status.

Verify:

- React frontend.
- NestJS backend.
- Python FastAPI service.
- AWS Textract.
- Amazon Bedrock.
- Prisma ORM.
- Supabase PostgreSQL.
- Supabase Storage.

Identify any deviations.

Do not claim live AWS integration unless actual service calls have been successfully tested.

## Phase 0.5: Specification review

Review all documents for:

- Missing requirements.
- Contradictions.
- Incomplete workflows.
- Database design problems.
- API inconsistencies.
- Security gaps.
- Unclear business rules.
- Missing acceptance criteria.
- Incorrect technology assumptions.

Prepare:

docs/specification-review-report.md

Resolve identified gaps before implementation.

---

# 5. FUNCTIONAL MODULES

## MODULE 1: Authentication and Organization Management

Implement:

- Login.
- Logout.
- JWT authentication.
- Password hashing.
- User profile.
- Organization/workspace management.
- Role-based access control.
- Organization-level data isolation.

User roles:

ADMIN:
- Manage users.
- Manage vendors.
- View invoices.
- Approve/reject invoices.
- Manage payments.
- Perform reconciliation.
- View reports.
- Manage organization settings.

ACCOUNTANT:
- Upload invoices.
- Process invoices.
- Review extracted information.
- Correct invoice data.
- Upload bank statements.
- Perform reconciliation.
- View reports.

APPROVER:
- View pending invoices.
- Review invoice information.
- Approve invoices.
- Reject invoices.
- View approval history.

All business data must be organization-scoped.

Validate organization access on the backend.

Do not trust organization IDs supplied by frontend requests.

For the POC, authentication can be implemented using NestJS JWT and securely hashed passwords. Do not introduce an additional identity provider without justification.

## MODULE 2: Dashboard

Create a professional financial dashboard.

### KPI Cards

- Total Invoices.
- Total Invoice Amount.
- Pending Review.
- Approved Invoices.
- Paid Invoices.
- Unpaid Invoices.
- Duplicate Invoices.
- Reconciliation Exceptions.

### Charts

- Monthly Invoice Volume.
- Monthly Invoice Amount.
- Paid vs Unpaid.
- Invoice Status Distribution.
- Vendor-wise Invoice Amount.
- Reconciliation Summary.

### Filters

- Date Range.
- Vendor.
- Invoice Status.
- Payment Status.

All figures must come from real database queries.

Demo data must be clearly identified.

## MODULE 3: Invoice Upload and Management

Support:

- PDF.
- Scanned PDF.
- JPG.
- JPEG.
- PNG.

Features:

- Drag-and-drop upload.
- Multiple invoice uploads.
- File size validation.
- File type validation.
- Upload progress.
- Secure file storage.
- Processing status.
- Retry failed processing.
- Search.
- Filtering.
- Sorting.
- Invoice preview.
- Document download.
- Invoice history.

Invoice statuses:

- UPLOADED.
- PROCESSING.
- EXTRACTED.
- NEEDS_REVIEW.
- APPROVED.
- REJECTED.
- FAILED.

Keep invoice approval status separate from payment status.

## MODULE 4: AWS TEXTRACT INVOICE OCR

Use AWS Textract AnalyzeExpense / StartExpenseAnalysis + GetExpenseAnalysis as the primary invoice and receipt analysis operations.

For a predictable POC implementation, use the asynchronous StartExpenseAnalysis + GetExpenseAnalysis flow for PDF invoices (including multipage PDFs) and for any document that must be processed asynchronously. StartExpenseAnalysis requires the input document to be in an Amazon S3 bucket. Use AnalyzeExpense synchronously only for supported small/single-page inputs when the implementation deliberately chooses that path. Do not assume a Supabase Storage URL can be passed directly to Textract; stage the file in the configured S3 bucket when required, then clean up staging objects according to the documented retention policy.

Implement the actual AWS SDK integration using Boto3.

Document the required AWS region, permissions, S3 configuration and service limits.

Extract available:

### Invoice Information

- Invoice Number.
- Invoice Date.
- Due Date.
- Currency.
- Purchase Order Number.
- Payment Terms.
- Invoice Type.

### Vendor Information

- Vendor Name.
- Vendor Address.
- Vendor Email.
- Vendor Phone.
- GSTIN.
- Tax Registration Number.

### Customer Information

- Customer Name.
- Billing Address.
- Customer GSTIN.
- Customer Tax ID.
- Contact Information.

### Financial Information

- Subtotal.
- Discount.
- Taxable Amount.
- CGST.
- SGST.
- IGST.
- VAT.
- Other Taxes.
- Shipping Charges.
- Total Tax.
- Total Amount.
- Amount Paid.
- Balance Due.

### Line Items

For every line item:

- Description.
- Quantity.
- Unit.
- Unit Price.
- Discount.
- Tax Rate.
- Tax Amount.
- Line Total.

Important implementation requirements:

1. Map actual Textract response structures into a normalized internal schema.
2. Preserve original OCR text.
3. Preserve normalized field values separately.
4. Store source page information.
5. Store available source bounding boxes.
6. Store available field confidence values.
7. Handle missing fields using null.
8. Handle multiple pages.
9. Handle different invoice layouts.
10. Handle OCR failures.
11. Handle AWS service errors.
12. Never fabricate extracted values.

Do not assume Textract extracts every requested field.

Do not assume all fields have confidence scores or bounding boxes.

Preserve the distinction between missing information and an actual zero value.

## MODULE 5: AMAZON BEDROCK AI EXTRACTION

Use Amazon Bedrock for AI-assisted extraction interpretation and normalization.

Its responsibilities include:

- Normalize extracted vendor names.
- Interpret ambiguous field labels.
- Standardize date formats.
- Normalize currency representation.
- Interpret tax field labels.
- Structure line items.
- Resolve field mapping ambiguity.
- Generate structured JSON.
- Identify uncertain fields.
- Explain extraction warnings.

Use a configurable Bedrock model ID.

Use structured JSON output and validate responses.

Requirements:

- Define extraction prompts.
- Define JSON schemas.
- Validate responses using Pydantic.
- Handle invalid model output.
- Handle timeout and throttling.
- Implement controlled retries.
- Preserve original Textract results.
- Store normalized Bedrock results separately.
- Record model ID and processing metadata.

AI must not invent missing financial information.

If a value is missing or ambiguous, return null or mark it for manual review.

IMPORTANT:

Bedrock must not replace Textract's primary OCR responsibility.

Bedrock must not independently calculate or finalize invoice financial values.

Financial calculations must use deterministic application logic.

## MODULE 6: INVOICE SOURCE TRACEABILITY

This is one of the most important features.

Follow the supplied reference screenshot.

Create a split-screen invoice detail page.

LEFT PANEL:
- Original invoice viewer.
- PDF page navigation.
- Zoom controls.
- Document download.
- Source bounding-box highlighting.

RIGHT PANEL:
- Extracted Fields.
- Line Items.
- Activity.
- Confidence.

When a user clicks an extracted field:

- Navigate to its source page.
- Highlight the source region.
- Display the extracted value.
- Display confidence where available.
- Show the extraction source.
- Indicate whether the value was manually corrected.

Traceability requirements:

- Store page numbers.
- Store available Textract bounding boxes.
- Map field identifiers to source geometry.
- Preserve original coordinates.
- Convert coordinates correctly to viewer dimensions.
- Support multiple pages.
- Handle fields without source coordinates.

Never invent coordinates or claim a field is traceable if its source geometry is unavailable.

For manually corrected fields, retain the original extracted value and manual correction history.

## MODULE 7: INVOICE CONFIDENCE AND REVIEW

Display Textract-provided confidence only where the provider returns it. Preserve the raw provider score and its source. Do not display a fabricated Bedrock confidence score or a misleading invoice-wide accuracy percentage.

Use configurable review thresholds against Textract-provided field confidence only. Confidence may be absent. Do not treat it as a calibrated probability of correctness.

Suggested defaults:

- High: 90% or above.
- Medium: 70% to below 90%.
- Low: below 70%.

These thresholds are application review rules, not guarantees of actual accuracy.

For fields without confidence values, show Not Available.

Do not generate artificial confidence scores through Bedrock.

Review conditions:

- Low confidence requires manual verification.
- Missing mandatory fields require correction.
- Financial validation failures block approval.
- Duplicate warnings require reviewer attention.
- All corrections must be recorded.

## MODULE 8: INVOICE VALIDATION

Implement deterministic financial and business validation.

### Mandatory checks

- Invoice Number.
- Invoice Date.
- Vendor.
- Currency.
- Total Amount.
- Required Line Items where applicable.

### Financial checks

- Line item total.
- Subtotal.
- Discount.
- Taxable amount.
- Tax calculation.
- Total amount.
- Currency consistency.
- Amount paid.
- Balance due.

Use Decimal/Numeric arithmetic.

Never use JavaScript or Python floating-point arithmetic for monetary calculations.

Support configurable rounding tolerance.

### Tax validation

Support relevant tax fields including:

- CGST.
- SGST.
- IGST.
- VAT.
- Other taxes.

Provide GSTIN format validation for Indian invoices.

Do not claim live GST registration verification without an authorized external integration.

Validation statuses:

- VALID.
- WARNING.
- INVALID.
- NEEDS_REVIEW.

Store validation results, messages and timestamps.

## MODULE 9: DUPLICATE INVOICE DETECTION

Implement exact and potential duplicate detection.

Use:

- Organization ID.
- Vendor identity.
- Invoice number.
- Invoice date.
- Total amount.
- Document checksum.

Duplicate categories:

- Exact Document Duplicate.
- Exact Invoice Duplicate.
- Potential Invoice Duplicate.

Display:

- Original invoice.
- Suspected duplicate.
- Matching reasons.
- Similarity information.
- Reviewer decision.

Do not automatically reject a fuzzy match.

Allow authorized users to confirm or dismiss suspected duplicates.

Use database constraints and idempotency to prevent duplicate financial records.

## MODULE 10: VENDOR MANAGEMENT

Features:

- Create vendor.
- Edit vendor.
- View vendor.
- Deactivate vendor.
- Vendor contact details.
- Vendor address.
- GSTIN/tax registration.
- Vendor invoice history.
- Total invoice amount.
- Outstanding amount.
- Payment history.

Support matching AI-extracted vendor details with existing vendors.

Require human confirmation before merging similar vendor records.

## MODULE 11: PAYMENT MANAGEMENT

Implement actual payment records.

Fields:

- Payment ID.
- Invoice ID where allocated.
- Payment Date.
- Payment Amount.
- Currency.
- Payment Reference.
- Payment Method.
- Bank Transaction Reference.
- Payment Status.
- Notes.

Support:

- Full payments.
- Partial payments.
- Multiple payments against one invoice.
- Unallocated payments.
- Overpayments.

Use a PaymentAllocation model to associate payments and invoices. Separately model ReconciliationMatch to associate imported bank transactions with recorded payments. Do not conflate a bank transaction, a payment record and an invoice allocation.

Calculate:

Outstanding Amount = Approved Invoice Amount - Allocated Payments - Approved Adjustments.

Ensure allocations are currency-consistent.

Do not mark invoices as paid merely because they are approved.

## MODULE 12: PAYMENT RECONCILIATION

Build a functional reconciliation engine.

The initial POC must use uploaded bank statement CSV files.

Do not claim direct bank connectivity.

### Bank CSV upload

Support:

- Transaction ID.
- Transaction Date.
- Description.
- Reference Number.
- Debit.
- Credit.
- Amount.
- Currency.

Implement CSV parsing, validation, column mapping and duplicate transaction detection. Preserve the original row and import batch, normalize debit/credit into a documented signed amount, and treat outgoing debits as the normal accounts-payable settlement direction.

### Matching engine

Match bank transactions with payment records using:

1. Exact payment reference.
2. Exact invoice reference.
3. Exact amount.
4. Currency.
5. Vendor/customer information.
6. Transaction date.
7. Configurable date tolerance.
8. Partial payment allocation.

Use deterministic, weighted matching rules.

Display the reasons behind each suggested match.

Matching results:

- EXACT_MATCH.
- PROBABLE_MATCH.
- PARTIAL_MATCH.
- UNMATCHED.
- AMOUNT_MISMATCH.
- POSSIBLE_DUPLICATE_PAYMENT.

Do not let AI independently finalize financial matches.

### Manual reconciliation

Allow accountants to:

- Confirm a match.
- Reject a suggested match.
- Select a payment manually.
- Allocate a partial payment.
- Split payment allocations.
- Leave transactions unmatched.
- Add reconciliation notes.

Ensure:

- No transaction is allocated twice accidentally.
- No allocation exceeds the remaining allocatable amount without explicit overpayment handling.
- Currency mismatches are blocked.
- Reversals and corrections are audited.
- Reconciliation results are persisted.

## MODULE 13: HUMAN APPROVAL WORKFLOW

Invoice lifecycle:

UPLOADED
    |
    v
PROCESSING
    |
    v
EXTRACTED
    |
    v
NEEDS_REVIEW
    |
    v
APPROVED / REJECTED

Features:

- Review extracted information.
- Edit incorrect fields.
- View original invoice.
- Review confidence.
- Review validation.
- Review duplicate warnings.
- Approve.
- Reject.
- Add comments.
- View reviewer history.

Approval requirements:

- Only authorized users can approve.
- Mandatory validation failures block approval.
- Approval requires the invoice to be in an eligible state.
- Repeated approval requests must be idempotent.
- Every important action must be audited.

## MODULE 14: REPORTS AND ANALYTICS

Implement:

- Invoice Summary.
- Vendor Summary.
- Outstanding Invoice Report.
- Paid Invoice Report.
- Unpaid Invoice Report.
- Duplicate Invoice Report.
- Tax Summary.
- Payment Summary.
- Reconciliation Summary.
- Unmatched Transaction Report.

Features:

- Date filters.
- Vendor filters.
- Invoice status filters.
- Payment status filters.
- CSV export.
- Excel export.

Reports must be based on database queries.

---

# 6. DATABASE DESIGN

Use Supabase PostgreSQL and Prisma ORM.

Design a normalized relational schema.

Evaluate and implement the required entities:

1. Organization.
2. User.
3. OrganizationMember.
4. Vendor.
5. Customer.
6. Invoice.
7. InvoiceDocument.
8. InvoiceExtraction.
9. InvoiceField.
10. InvoiceLineItem.
11. InvoiceValidation.
12. DuplicateDetection.
13. Payment.
14. PaymentAllocation.
15. BankStatement.
16. BankTransaction.
17. Reconciliation.
18. ReconciliationMatch.
19. Approval.
20. AuditLog.
21. ProcessingJob.

Define:

- Primary keys.
- Foreign keys.
- Unique constraints.
- Organization-scoped constraints.
- Indexes.
- Relations.
- Status enums.
- Decimal precision.
- Timestamps.
- Soft deletion where justified.

Use PostgreSQL NUMERIC/DECIMAL for all financial values.

Use UUIDs where appropriate.

Define suitable transaction boundaries for invoice approval, payment allocation and reconciliation.

Use Prisma migrations. Keep runtime pooled and migration direct database connection settings separate where required by the selected Supabase connection mode and Prisma major version. Verify the actual connection strings in the Supabase dashboard; do not invent hostnames, ports or query parameters.

Generate a Mermaid ER diagram.

Do not create unnecessary tables.

Do not use an unrelated Python database schema.

Prisma must remain the primary database access layer.

---

# 7. API DESIGN

Implement REST APIs using NestJS.

Organize the application into modules.

Suggested API structure:

AUTH:
- POST /api/auth/login
- POST /api/auth/logout
- GET /api/auth/me

DASHBOARD:
- GET /api/dashboard/summary
- GET /api/dashboard/trends

INVOICES:
- POST /api/invoices/upload
- GET /api/invoices
- GET /api/invoices/:id
- PATCH /api/invoices/:id
- POST /api/invoices/:id/process
- POST /api/invoices/:id/retry
- GET /api/invoices/:id/extraction
- GET /api/invoices/:id/validation
- GET /api/invoices/:id/activity

VENDORS:
- GET /api/vendors
- POST /api/vendors
- GET /api/vendors/:id
- PATCH /api/vendors/:id

APPROVALS:
- GET /api/approvals
- POST /api/invoices/:id/approve
- POST /api/invoices/:id/reject

PAYMENTS:
- GET /api/payments
- POST /api/payments
- GET /api/payments/:id

RECONCILIATION:
- POST /api/reconciliation/upload
- GET /api/reconciliation
- GET /api/reconciliation/:id
- POST /api/reconciliation/:id/match
- POST /api/reconciliation/:id/reject-match

REPORTS:
- GET /api/reports/invoices
- GET /api/reports/payments
- GET /api/reports/reconciliation

Python internal service:

- POST /internal/textract/expense-jobs (start an OCR job; return provider JobId and initial status)
- GET /internal/textract/expense-jobs/{provider_job_id} (check status and retrieve all paginated results when complete)
- POST /internal/bedrock/normalize (accept normalized Textract-derived input and return schema-validated normalization output)
- GET /health

These are suggested routes. Refine them as necessary while preserving the business requirements.

Implement:

- DTO validation.
- Pagination.
- Filtering.
- Sorting.
- Standard API response format.
- Error handling.
- Authentication guards.
- Role authorization.
- Organization authorization.
- Swagger/OpenAPI.

All internal service calls must be authenticated.

Do not expose internal document-processing APIs publicly.

---

# 8. UI/UX REQUIREMENTS

Use the uploaded InvoiceOps screenshot as the primary visual reference.

Build a polished modern financial SaaS application.

Design characteristics:

- Clean white interface.
- Professional navy and blue.
- Subtle green success indicators.
- Amber warnings.
- Red errors.
- Consistent typography.
- Professional data tables.
- Responsive layout.
- Accessible interactions.

## Main sidebar

1. Dashboard.
2. Invoices.
3. Reviews.
4. Vendors.
5. Payments.
6. Reconciliation.
7. Reports.
8. Settings.

## Required screens

1. Login.
2. Dashboard.
3. Invoice List.
4. Invoice Upload.
5. Processing Status.
6. Invoice Details.
7. PDF Viewer.
8. Extracted Fields.
9. Line Items.
10. Activity History.
11. Confidence Details.
12. Review Queue.
13. Vendor List.
14. Vendor Details.
15. Payment List.
16. Payment Details.
17. Bank Statement Upload.
18. Reconciliation Dashboard.
19. Reconciliation Details.
20. Reports.
21. User Management.
22. Organization Settings.
23. Profile Settings.

## Invoice details screen

Reproduce the functional layout shown in the reference screenshot:

HEADER:
- Back to invoices.
- Invoice filename.
- Review status.
- Overall extraction summary, if meaningful.
- Approval action.
- Payment action when applicable.
- More actions.

LEFT PANEL:
- PDF document viewer.
- Page navigation.
- Zoom controls.
- Download.
- Highlighted source regions.

RIGHT PANEL:
- Extracted Fields tab.
- Line Items tab.
- Activity tab.
- Confidence tab.

EXTRACTED FIELDS:

Group fields under:

- Invoice.
- Vendor.
- Bill To.
- Financial Information.
- Tax Information.

Display:

- Field label.
- Extracted value.
- Confidence where available.
- Validation indicator.
- Source traceability indicator.

When clicking a field, highlight its source bounding box in the PDF viewer if available.

Display a clear message when source traceability is unavailable.

Do not use hardcoded extraction results as live AI data.

Do not create buttons without functional actions.

---

# 9. SECURITY REQUIREMENTS

Implement:

- Secure JWT authentication.
- Password hashing.
- Role-based access control.
- Organization-level data isolation.
- Private document storage.
- Signed URLs.
- File size validation.
- MIME type and content validation.
- API request validation.
- Rate limiting.
- Audit logging.
- Secret management.
- Secure internal service communication.

Never expose:

- AWS access keys.
- AWS secret keys.
- Supabase service-role keys.
- JWT signing secrets.
- Internal service secrets.

Keep secrets server-side.

Never commit .env files.

Document data-processing and retention assumptions.

---

# 10. PROJECT FOLDER STRUCTURE

Use a professional monorepo structure.

invoiceops/
|
|-- apps/
|   |-- frontend/
|   |   |-- src/
|   |       |-- components/
|   |       |-- pages/
|   |       |-- layouts/
|   |       |-- features/
|   |       |-- hooks/
|   |       |-- services/
|   |       |-- types/
|   |       |-- utils/
|   |       |-- routes/
|   |-- backend/
|       |-- src/
|           |-- auth/
|           |-- organizations/
|           |-- users/
|           |-- invoices/
|           |-- vendors/
|           |-- extraction/
|           |-- validation/
|           |-- duplicates/
|           |-- payments/
|           |-- reconciliation/
|           |-- approvals/
|           |-- reports/
|           |-- audit/
|           |-- storage/
|           |-- common/
|
|-- services/
|   |-- ai-document-service/
|       |-- app/
|       |   |-- api/
|       |   |-- services/
|       |   |-- extractors/
|       |   |-- normalizers/
|       |   |-- validators/
|       |   |-- schemas/
|       |   |-- core/
|       |-- tests/
|       |-- requirements.txt
|
|-- database/
|   |-- prisma/
|   |   |-- schema.prisma
|   |   |-- migrations/
|   |-- seed/
|
|-- docs/
|
|-- infrastructure/
|
|-- scripts/
|
|-- docker-compose.yml
|-- .env.example
|-- .gitignore
|-- README.md

Refine where necessary but maintain clean module boundaries.

---

# 11. ENVIRONMENT CONFIGURATION

Create a complete .env.example.

Frontend:

VITE_API_BASE_URL

NestJS:

NODE_ENV
PORT
DATABASE_URL
DIRECT_URL
JWT_SECRET
JWT_EXPIRES_IN
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
SUPABASE_STORAGE_BUCKET
AI_SERVICE_URL
INTERNAL_SERVICE_SECRET

Python:

AWS_REGION
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
AWS_SESSION_TOKEN
TEXTRACT_S3_BUCKET
BEDROCK_MODEL_ID
INTERNAL_SERVICE_SECRET

Include additional variables only when required.

Explain each variable.

Use IAM roles or temporary credentials in deployed AWS environments.

Document required AWS permissions for:

- Textract.
- Bedrock.
- S3.

Do not assume the services are configured.

Verify account access and model availability where credentials are provided.

Use the appropriate Prisma connection configuration for Supabase PostgreSQL and its pooling/direct connection requirements.

Never expose private credentials to React.

---

# 12. DEMO DATA

Create realistic fictional data.

Include:

- At least 5 vendors.
- At least 15 invoices.
- Different invoice formats.
- Multiple line items.
- Different invoice statuses.
- Correct invoices.
- Incorrect invoices.
- Duplicate invoices.
- Partial payment.
- Full payment.
- Unpaid invoice.
- Matching bank transactions.
- Unmatched bank transactions.
- Amount mismatch examples.

Create sample PDF invoices and a sample bank transaction CSV.

Use fictional businesses and fictional tax identifiers.

Label all generated sample records as demo data.

Where possible, provide a deterministic fixture dataset so the demo can be repeated consistently.

---

# 13. TESTING STRATEGY

Create automated tests.

## OCR tests

- Digital PDF.
- Scanned PDF.
- Image invoice.
- Multipage invoice.
- Missing fields.
- Low-confidence extraction.
- Textract failure.
- Invalid model response.

## Financial validation tests

- Correct totals.
- Incorrect totals.
- Tax calculations.
- GST calculations.
- Invalid GSTIN format.
- Currency mismatch.
- Missing mandatory values.
- Rounding tolerance.

## Duplicate tests

- Same file checksum.
- Same invoice number.
- Different amount.
- Similar vendor names.
- Similar but valid different invoices.

## Payment tests

- Full payment.
- Partial payment.
- Multiple payments.
- Overpayment.
- Unallocated payment.
- Currency mismatch.

## Reconciliation tests

- Exact match.
- Probable match.
- Partial match.
- Unmatched transaction.
- Amount mismatch.
- Duplicate payment.
- Manual match.
- Rejected match.
- Reconciliation correction.

## Security tests

- Unauthorized access.
- Invalid JWT.
- Cross-organization access.
- Unauthorized approval.
- Invalid document upload.
- Private document access.

Do not claim tests passed unless they were actually executed.

---

# 14. CLIENT DEMONSTRATION WORKFLOW

The complete client demo must follow this scenario.

1. Login as an Accountant.
2. Open the InvoiceOps dashboard.
3. Upload a PDF invoice.
4. Show document storage.
5. Trigger actual AWS Textract processing.
6. Show extracted invoice information.
7. Show Bedrock-assisted normalization.
8. Show line items.
9. Show confidence values where provided.
10. Click invoice number and highlight the source in the PDF.
11. Show tax and financial validation.
12. Demonstrate duplicate invoice detection.
13. Correct an incorrect extracted field.
14. Submit invoice for approval.
15. Login as an Approver.
16. Review and approve the invoice.
17. Open Payment Management.
18. Upload a bank transaction CSV.
19. Run reconciliation.
20. Show matched transactions.
21. Show partial and unmatched transactions.
22. Confirm a manual match.
23. Show updated payment allocation and invoice balance.
24. Open financial reports.
25. Export the reconciliation report.

Every step must use working application features and actual persisted data.

When external AWS credentials are unavailable, use the clearly labelled demo adapter and explain that live AWS processing has not been verified.

---

# 15. IMPLEMENTATION PHASES

After Phase 0 documentation and architecture review, implement the application in the following sequence.

PHASE 0 – Analysis and Specifications
- Inspect repository.
- Analyse business requirements.
- Create specifications.
- Finalize architecture.
- Design database.
- Define APIs.
- Complete technology compliance report.
- Review gaps.

PHASE 1 – Project Foundation
- Monorepo.
- React application.
- NestJS application.
- Python FastAPI service.
- Prisma setup.
- Supabase PostgreSQL.
- Supabase Storage.
- Environment configuration.
- Docker setup.

PHASE 2 – Authentication and Dashboard
- Authentication.
- Roles.
- Organization management.
- Dashboard.
- Demo seed data.

PHASE 3 – Invoice Management
- Upload.
- Storage.
- Invoice list.
- Invoice details.
- PDF viewer.
- Processing jobs.

PHASE 4 – AI and OCR
- Textract integration.
- Bedrock integration.
- Extraction schema.
- Structured JSON.
- Field confidence.
- Source traceability.
- Processing error handling.

PHASE 5 – Invoice Validation
- Mandatory field validation.
- Financial calculations.
- Tax validation.
- Duplicate detection.
- Manual correction.

PHASE 6 – Vendor and Payment Management
- Vendor management.
- Payment records.
- Partial payments.
- Outstanding balances.
- Payment allocation.

PHASE 7 – Reconciliation
- Bank CSV upload.
- CSV parsing.
- Matching engine.
- Manual matching.
- Partial allocation.
- Exception handling.
- Reconciliation audit history.

PHASE 8 – Approval and Reporting
- Review queue.
- Approval workflow.
- Rejection workflow.
- Audit history.
- Reports.
- CSV/Excel export.

PHASE 9 – Testing and Client Demo
- Unit tests.
- Integration tests.
- API tests.
- Frontend tests.
- End-to-end tests.
- Security review.
- Documentation verification.
- Demo preparation.

Keep the application runnable after every phase.

---

# 16. DEVELOPMENT STANDARDS

Follow these rules strictly.

1. Use modular architecture.
2. Use clean code.
3. Use meaningful naming conventions.
4. Avoid oversized source files.
5. Use reusable components.
6. Use strict TypeScript.
7. Use Python type hints.
8. Use Pydantic schemas.
9. Use NestJS DTOs.
10. Use Prisma migrations. Keep runtime pooled and migration direct database connection settings separate where required by the selected Supabase connection mode and Prisma major version. Verify the actual connection strings in the Supabase dashboard; do not invent hostnames, ports or query parameters.
11. Use Decimal-safe financial calculations.
12. Use structured logging.
13. Handle exceptions properly.
14. Avoid duplicate business logic.
15. Avoid unnecessary dependencies.
16. Remove unused code.
17. Do not hardcode credentials.
18. Do not hardcode financial dashboard figures.
19. Do not fabricate AI responses.
20. Do not fabricate confidence values.
21. Do not fabricate source coordinates.
22. Do not claim untested integrations.
23. Implement meaningful error messages.
24. Keep frontend, backend and AI service responsibilities separate.
25. Update specifications when implementation changes.
26. Do not leave required core functionality as TODO placeholders.
27. Maintain a development checklist.
28. Document technical decisions.
29. Never sacrifice correctness for visual appearance.
30. Do not claim production readiness for an untested POC.

---

# 17. FINAL DELIVERABLES

Deliver:

1. Complete source code.
2. React frontend.
3. NestJS backend.
4. Python FastAPI service.
5. AWS Textract integration.
6. Amazon Bedrock integration.
7. Prisma schema.
8. PostgreSQL migrations.
9. Supabase Storage integration.
10. Invoice upload and management.
11. OCR and AI extraction.
12. Source traceability.
13. Financial validation.
14. Duplicate detection.
15. Vendor management.
16. Payment management.
17. Payment reconciliation.
18. Approval workflow.
19. Dashboard and reports.
20. Demo invoices.
21. Demo bank CSV.
22. Demo dataset.
23. Automated test suite.
24. Docker configuration.
25. .env.example.
26. Complete specification documents.
27. Architecture diagram.
28. Database ER diagram.
29. API documentation.
30. Deployment guide.
31. User guide.
32. Client demo script.
33. Final verification report.
34. Known limitations report.

---

# 18. POC ACCEPTANCE CRITERIA AND PRIORITY

The POC is accepted only when the following end-to-end scenario works with persistent data:

1. An authorized user logs in.
2. The user uploads a supported PDF invoice and it is stored in a private Supabase Storage bucket.
3. NestJS creates a durable processing job.
4. The Python service starts Textract expense analysis using the correct synchronous/asynchronous API and S3 staging flow.
5. The job status survives a NestJS or Python service restart.
6. All Textract result pages are retrieved and raw evidence is retained.
7. Bedrock normalization is called only when configured and returns schema-validated output; otherwise the UI clearly shows the demo/unavailable state.
8. Each displayed extracted field shows its source evidence and geometry when actually available.
9. Deterministic validation checks line totals, tax components and invoice totals using decimal arithmetic and documented rounding rules.
10. Duplicate detection explains the matching signals and does not silently reject uncertain matches.
11. An authorized reviewer can correct fields, approve or reject, and the changes are audited.
12. An accountant can record a payment and allocate it to an approved invoice.
13. A user can import a bank CSV, inspect parsed transactions, see suggested matches and confirm a match.
14. The application recalculates payment status and outstanding balance from persisted allocations.
15. Organization isolation is tested across invoice, vendor, payment, document, bank transaction and report endpoints.
16. Automated tests cover the core business calculations and state transitions.
17. The client demo guide clearly identifies live AWS features, demo adapters, assumptions and limitations.

Priority:
- P0: Authentication, invoice upload/storage, Textract, extraction review, source traceability, deterministic validation, approval, payment record/allocation, CSV reconciliation, audit trail.
- P1: Vendor management, dashboard charts, reports/export, advanced duplicate matching, richer filters.
- P2: Multi-user approval policies, advanced tax configuration, more bank CSV formats, advanced analytics and integrations.

Do not claim the full product is complete if only P0 is implemented. Report each P0/P1/P2 item separately.

---

# 19. FINAL EXECUTION INSTRUCTIONS

Work systematically and autonomously.

FIRST:
Inspect the existing repository.

SECOND:
Prepare the initial repository analysis.

THIRD:
Create all specification documents.

FOURTH:
Review specifications for gaps, contradictions and missing requirements.

FIFTH:
Produce the technology compliance report.

SIXTH:
Finalize architecture, database schema and API contracts.

SEVENTH:
Implement the application phase by phase.

EIGHTH:
Run tests after each major phase.

NINTH:
Verify the end-to-end client demonstration workflow.

TENTH:
Update documentation based on actual implementation.

ELEVENTH:
Prepare the final verification report.

Do not stop after creating documentation.

Do not begin implementation before Phase 0 is completed.

Do not ask for confirmation for every small implementation decision.

Ask questions only when a genuine blocking business decision or missing credential prevents progress.

If credentials are unavailable:

- Keep the mandatory integration architecture.
- Implement real service clients.
- Create a clearly separated demo adapter.
- Document required configuration.
- Do not pretend external services were tested.

At the end of every phase, report:

- Completed tasks.
- Files created.
- Files modified.
- Tests executed.
- Test results.
- Outstanding issues.
- Next phase.

The ultimate goal is a professional, functional InvoiceOps AI Invoice Processing & Payment Reconciliation POC that can be demonstrated confidently to prospective international clients. Accuracy means evidence-backed extraction, deterministic financial checks, tested workflows and transparent limitations—not a promise of perfect OCR.

START WITH PHASE 0.

Inspect the repository first. Do not modify existing application code until the initial analysis is complete.

Then create the specification documents, review them, finalize the architecture and proceed with the implementation phases.


## OFFICIAL TECHNICAL REFERENCES TO VERIFY DURING IMPLEMENTATION

Use current official documentation and verify model/API/region availability at implementation time:

- AWS Textract AnalyzeExpense: https://docs.aws.amazon.com/textract/latest/APIReference/API_AnalyzeExpense.html
- AWS Textract StartExpenseAnalysis: https://docs.aws.amazon.com/textract/latest/APIReference/API_StartExpenseAnalysis.html
- AWS Textract GetExpenseAnalysis: https://docs.aws.amazon.com/textract/latest/APIReference/API_GetExpenseAnalysis.html
- AWS Textract asynchronous processing: https://docs.aws.amazon.com/textract/latest/dg/api-async.html
- Amazon Bedrock structured outputs: https://docs.aws.amazon.com/bedrock/latest/userguide/structured-output.html
- Supabase database connection management: https://supabase.com/docs/guides/database/connection-management
- Prisma with Supabase: https://www.prisma.io/docs/orm/v6/overview/databases/supabase

Do not assume an API, model, feature, region, IAM permission or SDK behavior from memory. Verify the selected model's current Bedrock feature support and the selected AWS Region before implementing live calls.

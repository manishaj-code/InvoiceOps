# InvoiceOps – Intelligent AI Assistant: Complete Analysis, Enhancement & Implementation

Act as a Senior AI Architect, Agentic AI Engineer, Backend Architect, Financial Automation Specialist, and Senior UI/UX Engineer.

I want to make the existing InvoiceOps AI Assistant the central intelligent workspace of the application.

The AI Assistant must support invoice processing, document extraction, bank statement analysis, invoice queries, payment tracking, approval workflows, payment reconciliation, and business KPI analytics through a single conversational interface.

**Do not create another chatbot or a separate AI module. Analyze and enhance the existing AI Assistant. Reuse existing functionality wherever possible and implement whatever is missing.**

# 1. FIRST: Audit the Existing Application

Before changing any code, thoroughly inspect:

- Existing AI Assistant frontend and components.
- Chat APIs, controllers, services, and conversation handling.
- NestJS backend architecture.
- Python FastAPI AI/document-processing service.
- Prisma schema and Supabase PostgreSQL database.
- Invoice upload, extraction, validation, and duplicate detection.
- Bank statement upload and transaction extraction.
- Payment records and reconciliation services.
- Approval and authorization workflows.
- Existing AI model integration and prompts.
- Existing audit logs and background job processing.
- Existing AWS-live and local/non-AWS processing modes.

Identify which capabilities are already implemented, partially implemented, or missing.

Do not duplicate existing functionality. Do not assume that an API or feature exists without inspecting its implementation.

Prepare an implementation gap report before making changes.

# 2. AI ASSISTANT – ONE CENTRAL PLACE

The AI Assistant should become the primary conversational interface for InvoiceOps.

Users should not need to navigate through multiple modules for common operations.

The assistant must understand:

- Current uploaded invoices.
- Previously uploaded invoices.
- Current uploaded bank statements.
- Historical bank statements and transactions.
- Invoice extraction results.
- Validation errors and warnings.
- Duplicate invoice information.
- Approval status and history.
- Payment status and outstanding balances.
- Reconciliation results and unmatched transactions.
- Business KPIs and financial summaries.

The assistant must understand natural-language questions, identify the relevant records, retrieve actual database information, and provide accurate answers.

# 3. DOCUMENT UPLOAD AND AI EXTRACTION

Users must be able to upload invoices and bank statements directly inside the AI Assistant.

Support the existing document formats and processing capabilities implemented by the application.

When an invoice is uploaded:

1. Identify the uploaded document.
2. Process it through the existing OCR and AI extraction pipeline.
3. Extract all supported invoice fields.
4. Display the extracted information directly in the AI Assistant.
5. Show the original document preview where supported.
6. Show validation results and missing or uncertain fields.
7. Detect potential duplicate invoices.
8. Show the current processing status.
9. Provide links or actions to inspect the complete invoice record.

Display all available extracted fields, including:

- Vendor name and details.
- Invoice number.
- Invoice date.
- Due date.
- Purchase order number, if available.
- Currency.
- Subtotal.
- Tax details and tax amounts.
- Total invoice amount.
- Line items and quantities, when extracted.
- Payment terms.
- Billing and shipping details, when available.
- Extraction confidence and source evidence, when available.

Do not invent missing fields or confidence scores.

When a bank statement is uploaded:

1. Identify and process the document.
2. Extract available bank account and statement information.
3. Extract individual transactions.
4. Show transaction date, description, reference, debit, credit, and balance where available.
5. Identify outgoing payments and incoming transactions.
6. Display imported transaction details in the AI Assistant.
7. Identify possible invoice payment matches.
8. Show matched, partially matched, unmatched, and ambiguous transactions.
9. Allow users to inspect the source statement and transaction details.

Initially preserve the application's supported bank statement import formats. Do not introduce unsupported file formats without implementing and testing their processing.

IMPORTANT:
The assistant must not simply say "Document uploaded successfully." It must show meaningful processing results and the actual extracted information.

# 4. COMPLETE INVOICE QUESTION-ANSWERING CAPABILITY

Users must be able to ask questions about any invoice using natural language.

Examples:

- Has invoice INV-0432 been uploaded?
- Is INV-0432 successfully extracted?
- Show me all extracted details of INV-0432.
- What is the total amount of INV-0432?
- What is the GST amount?
- Who is the vendor?
- What is the invoice due date?
- Has this invoice been approved?
- Who approved this invoice?
- What is the payment status?
- Has this invoice been paid?
- Is this invoice a duplicate?
- Is this invoice fully or partially reconciled?
- How much is outstanding?
- Show me the invoice document.
- Which invoices are pending approval?
- Which invoices are overdue?
- Show all invoices from Acme Industrial Supplies.
- Find invoices with an amount greater than ₹50,000.
- Show invoices uploaded this month.

The assistant must support questions about any invoice, not only the currently uploaded invoice.

When the user mentions an invoice number, resolve the correct invoice and retrieve its actual details.

If multiple records match, ask the user to select the correct one.

If no invoice exists, clearly state that no matching invoice was found.

# 5. BANK STATEMENT AND PAYMENT QUESTIONS

The assistant must understand bank transactions and payment information.

Example questions:

- Show details of the uploaded bank statement.
- How many transactions were imported?
- Which payments are unmatched?
- Which bank transactions match INV-0432?
- Has the payment for INV-0432 been received or recorded?
- Which invoices are partially paid?
- Show all unmatched debit transactions.
- What is the total outgoing payment amount?
- Which transactions have no invoice match?
- Show the payment reference for this invoice.
- Find transactions with the same payment reference.
- Show the reconciliation history.

The assistant must distinguish between:

- Bank transactions.
- Recorded payments.
- Invoice payment allocations.
- Reconciliation status.

Never assume that a bank transaction automatically means an invoice has been paid.

# 6. KPI AND BUSINESS ANALYTICS THROUGH AI

The AI Assistant must answer business questions using actual database information.

Example questions:

- What is the total invoice amount?
- How many invoices have been uploaded?
- How many invoices are pending approval?
- How many invoices are approved?
- How many invoices are rejected?
- What is the total outstanding amount?
- What is the total paid amount?
- How many invoices are overdue?
- What is the total amount pending reconciliation?
- How many bank transactions are unmatched?
- What is our monthly invoice volume?
- Show total expenses by vendor.
- Which vendor has the highest invoice value?
- Compare this month's expenses with last month.
- Show monthly payment trends.
- What percentage of invoices have been reconciled?

Support date ranges, currencies, vendors, invoice statuses, and other relevant filters.

For example:

"Show total invoice value for December 2026."

"Compare November and December expenses."

"How much do we owe Acme Industrial Supplies?"

"Show outstanding invoices in INR only."

IMPORTANT ACCURACY REQUIREMENTS:

- Calculate KPIs using deterministic database queries and business logic.
- Never ask the LLM to guess or independently calculate financial totals from incomplete conversational context.
- Respect invoice, payment, and reconciliation statuses.
- Avoid double-counting payments and invoice allocations.
- Support INR and USD separately.
- Never combine different currencies into one total without a clearly defined conversion rate and conversion policy.
- Clearly identify the date range and filters used.
- Distinguish between zero, unavailable, and no matching records.
- Provide a clear explanation of how the result was derived.

When appropriate, show the underlying invoices or transactions supporting the answer.

# 7. APPROVAL THROUGH AI ASSISTANT

Users should be able to complete permitted invoice approval actions directly from the AI Assistant.

Example conversation:

User:
"Show invoices pending approval."

AI Assistant:
"Three invoices are pending approval."

Display an interactive list with:

- Invoice number.
- Vendor.
- Invoice amount.
- Invoice date.
- Validation status.
- Duplicate status.
- Approval status.

User:
"Show me details of INV-0432."

AI Assistant:
Display the complete invoice details, extraction information, validation results, and document preview.

User:
"Approve this invoice."

AI Assistant:
"Please confirm that you want to approve INV-0432 for ₹1,24,500.00."

Show an interactive confirmation card.

Actions:
- Confirm Approval.
- Cancel.

After explicit confirmation:

1. Call the existing backend approval API.
2. Enforce existing authorization and approval policies.
3. Record the actual approving user and timestamp.
4. Update the invoice status.
5. Return the actual backend result.
6. Display the updated invoice status in the conversation.

If approval fails, explain the actual reason.

IMPORTANT:
- Never approve an invoice merely because the user asks about it.
- Require explicit confirmation before executing an approval.
- Do not bypass validation, duplicate detection, segregation-of-duties, or existing approval rules.
- An Admin must not bypass requireSegregation.
- If the current user is not authorized, explain why the action cannot be performed.
- Never claim approval succeeded before the backend confirms it.

# 8. PAYMENT RECONCILIATION THROUGH AI ASSISTANT

Users must be able to perform permitted reconciliation actions through the conversational interface.

Example conversation:

User:
"Show unmatched bank transactions."

AI Assistant:
Display the unmatched transaction list.

User:
"Find the matching invoice for this payment."

AI Assistant:
Show suggested invoice matches with:

- Invoice number.
- Vendor.
- Invoice amount.
- Payment amount.
- Currency.
- Payment reference.
- Amount difference.
- Matching reasons.
- Existing payment allocations.
- Suggested reconciliation status.

Support:

- Full payment matching.
- Partial payment matching.
- Multiple payments against one invoice, where supported.
- Multiple invoice allocations from one payment, where supported.
- Unmatched transactions.
- Ambiguous matches.
- Overpayments.
- Manual match and unmatch operations.

Example:

User:
"Reconcile this transaction with INV-0432."

AI Assistant:
Display the invoice and bank transaction side by side.

Show:

- Invoice amount.
- Payment amount.
- Previously allocated amount.
- Remaining outstanding amount.
- Proposed allocation.
- Currency and reference comparison.

Ask for explicit confirmation before writing the reconciliation.

After confirmation:

1. Call the existing reconciliation backend service.
2. Validate currency, amount, allocation, and transaction constraints.
3. Enforce existing business rules and authorization.
4. Save the reconciliation through the existing service.
5. Record the audit history.
6. Return the actual result.
7. Show updated invoice and payment statuses.

Do not automatically reconcile ambiguous matches.

Never mark an invoice paid simply because an AI model suggested a match.

The backend must remain the authority for all financial state changes.

# 9. INTELLIGENT CONVERSATION AND CONTEXT

The assistant should understand follow-up questions.

Example:

User:
"Show details of INV-0432."

AI:
Displays invoice information.

User:
"Has it been approved?"

AI:
Understands that "it" refers to INV-0432.

User:
"What is its payment status?"

AI:
Retrieves payment information for the same invoice.

User:
"Show the matching bank transaction."

AI:
Retrieves relevant transaction and reconciliation details.

Support contextual references such as:

- This invoice.
- That payment.
- The uploaded statement.
- These transactions.
- The previous invoice.
- The same vendor.

Do not lose context unnecessarily.

However, when a new conversation starts or the user refers to an ambiguous record, resolve the correct entity instead of assuming.

# 10. AI ASSISTANT UI/UX – A MAJOR PRODUCT FEATURE

The AI Assistant is one of the most important attraction points of InvoiceOps.

Its UI must look premium, modern, intelligent, and professional.

Use the existing InvoiceOps design system and visual language.

Recommended experience:

A dedicated, full-height AI Assistant workspace with:

LEFT / MAIN CONVERSATION AREA:
- Clear conversation history.
- User and AI messages.
- File upload through drag and drop.
- Document processing progress.
- Structured invoice detail cards.
- Bank transaction tables.
- KPI summary cards.
- Approval confirmation cards.
- Reconciliation comparison cards.
- Interactive action buttons.
- Source invoice and bank statement references.
- Copy response and relevant record links.
- Clear error and retry states.

CHAT INPUT AREA:
- Large, comfortable message input.
- Attachment button.
- Send button.
- Enter-to-send behavior.
- Suggested prompts.
- Context-aware placeholder.
- Clear indication of supported file uploads.
- Loading and processing indicators.

OPTIONAL CONTEXT PANEL:
When useful, show the currently selected invoice, uploaded statement, or relevant transaction in a side panel.

Do not make the interface cluttered.

STRUCTURED AI RESPONSES:

Do not display everything as plain text.

Use appropriate reusable components:

1. Invoice details card.
2. Invoice extraction result card.
3. Bank statement summary card.
4. Transaction table.
5. KPI summary card.
6. Approval request card.
7. Reconciliation suggestion card.
8. Reconciliation confirmation card.
9. Processing progress component.
10. Validation and duplicate warning component.

Cards must be visually clear, compact, and interactive.

Use appropriate icons and semantic status chips.

For long tables, support scrolling, pagination, and record navigation.

The assistant should feel like an intelligent financial operations workspace rather than a generic chatbot.

# 11. AI RESPONSE QUALITY AND ACCURACY

The assistant must follow these rules:

- Retrieve actual information from existing application APIs and database services.
- Use structured tool/function calls for invoice search, invoice details, bank transactions, payments, reconciliation, approval, and KPI queries.
- Validate tool inputs and outputs.
- Use LLM reasoning to understand the user's intent and explain retrieved results.
- Use deterministic business logic for financial calculations.
- Never hallucinate invoice numbers, amounts, payment status, approval status, or transaction references.
- Never fabricate successful actions.
- Display source references for important financial answers.
- Distinguish extracted values from validated values.
- Distinguish suggested actions from completed actions.
- Ask clarification when a request is ambiguous.
- Explain why an action is blocked.
- Handle missing, incomplete, and conflicting information gracefully.

For every financial answer, make it clear which invoice, payment, transaction, currency, and date range the answer refers to.

# 12. SECURITY AND BUSINESS CONTROL

The AI Assistant must not become a way to bypass existing application security.

- Follow existing authenticated-user identity.
- Enforce role permissions on the backend.
- Restrict assistant access to Admin and Accountant, consistent with the existing approved role policy.
- Never trust a role or user ID supplied by the LLM.
- Never expose credentials, private document URLs, or unauthorized financial records.
- Apply existing organization/data-access boundaries where implemented.
- Require explicit confirmation for financial write operations.
- Keep audit history for approvals, reconciliation, unmatching, and other financial actions.
- Protect against prompt injection contained in uploaded documents.
- Do not execute arbitrary SQL generated by the LLM.
- Use allowlisted backend tools with validated arguments.
- Enforce idempotency and duplicate-action protection for financial writes.
- Do not allow an AI response to bypass requireSegregation.

# 13. AWS LIVE AND LOCAL PROCESSING MODES

Preserve both existing execution modes:

AWS_live = YES:
- Use the existing AWS Textract and Bedrock integration.

AWS_live = NO:
- Use the existing local/non-AWS processing adapters.

The AI Assistant must retain the same core user experience and available business workflows in both modes.

Clearly identify demo or simulated processing in the UI.

Never display simulated extraction or AI results as actual production AI results.

# 14. TECHNICAL IMPLEMENTATION REQUIREMENTS

Preserve the existing architecture:

- React + TypeScript + Vite + Tailwind CSS.
- NestJS as the primary backend.
- Python FastAPI as the document-processing and AI microservice.
- Prisma ORM.
- Supabase PostgreSQL.
- Existing Textract and Bedrock integrations where configured.

Before adding new APIs, tools, tables, or services, inspect existing implementations.

Prefer extending existing services and contracts.

Do not duplicate business logic in the frontend or LLM prompts.

Do not introduce unnecessary frameworks, libraries, databases, or architectural changes.

Chat history should follow the existing persistence design; if the current POC uses browser-only chat history, preserve that behavior unless an approved change is necessary.

Initially prioritize the existing CSV bank statement workflow.

# 15. TESTING AND ACCEPTANCE CRITERIA

Create comprehensive automated tests for the following scenarios:

A. Invoice upload:
- Upload a valid invoice.
- Display extracted details.
- Handle incomplete extraction.
- Handle failed extraction.
- Detect exact duplicates.
- Detect potential duplicates.

B. Invoice questions:
- Find INV-0432.
- Show extracted details.
- Show invoice amount and tax.
- Show approval status.
- Show payment status.
- Show outstanding amount.
- Handle nonexistent invoices.
- Handle ambiguous invoice references.

C. Bank statements:
- Upload a supported statement.
- Display extracted/imported transactions.
- Show unmatched transactions.
- Identify possible invoice matches.
- Handle invalid statements and duplicate imports.

D. KPIs:
- Calculate invoice count and total.
- Calculate outstanding amount.
- Calculate paid amount.
- Calculate overdue invoices.
- Calculate reconciliation totals.
- Filter by date range and currency.
- Verify that different currencies are not incorrectly combined.

E. Approval:
- Show pending approval requests.
- Confirm approval through chat.
- Cancel approval.
- Reject unauthorized approval.
- Enforce segregation of duties.
- Verify audit history.

F. Reconciliation:
- Find a suggested match.
- Confirm reconciliation.
- Cancel reconciliation.
- Handle partial payments.
- Handle ambiguous matches.
- Prevent invalid or duplicate allocations.
- Verify audit history and updated balances.

G. Conversation:
- Follow-up questions maintain the correct invoice context.
- Context switching works correctly.
- Ambiguous references request clarification.
- Tool failures are explained accurately.

H. UI:
- Test file upload.
- Test structured response cards.
- Test confirmation dialogs.
- Test tables and action buttons.
- Test loading, error, empty, and success states.
- Test responsive layouts.
- Test accessibility and keyboard interaction.

Run the existing backend and frontend test suites, type checking, and linting. Do not suppress failures.

# 16. IMPLEMENTATION APPROACH

Work in controlled phases:

Phase A – Existing AI Assistant audit and capability gap analysis.

Phase B – Final AI Assistant architecture, tool contracts, and conversation workflow specification.

Phase C – Invoice and bank statement context retrieval and structured response support.

Phase D – Invoice, payment, transaction, and KPI question-answering.

Phase E – Approval actions through the assistant.

Phase F – Reconciliation actions through the assistant.

Phase G – Premium AI Assistant UI and reusable interactive components.

Phase H – Security, integration, and end-to-end testing.

Phase I – Documentation, acceptance review, and demo scenarios.

First prepare the detailed gap analysis, technical specification, affected-file list, and implementation plan.

Then implement missing capabilities incrementally using the existing architecture. Do not rewrite working functionality.

Before major schema changes, architectural changes, or changes to financial authorization rules, stop and present the proposal for approval.

Keep each phase testable and report:
- What was already implemented.
- What was missing.
- What you changed.
- Files affected.
- APIs and services reused or added.
- Tests executed and results.
- Remaining limitations.

# FINAL PRODUCT EXPECTATION

I want a genuinely intelligent InvoiceOps AI Assistant that acts as a unified financial operations assistant.

A user should be able to upload an invoice or bank statement, see all extracted information, ask any question about current or historical invoices, understand payments and reconciliation, get accurate financial KPIs, request invoice approval, and perform permitted reconciliation actions without leaving the AI Assistant.

The AI Assistant should understand context, retrieve accurate data, explain its findings, and execute permitted actions through secure backend services.

**The AI Assistant must be accurate, context-aware, action-capable, auditable, and extremely user-friendly. It must not be a simple chatbot with hardcoded answers or fake action buttons.**
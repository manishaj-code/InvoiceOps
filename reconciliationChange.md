Act as a Senior Fintech Software Architect, Financial Reconciliation Expert, Backend Engineer, and Enterprise UI/UX Designer.

Review my existing **Invoice and Payment Reconciliation Application** and improve the complete reconciliation workflow to make it accurate, reliable, explainable, and visually modern.

### 1. Reconciliation Matching
- Accurately match bank transactions with corresponding invoices and recorded payments.
- Consider invoice number, payment reference, vendor, amount, transaction date, partial payments, and multiple payments against one invoice.
- Support one-to-one, one-to-many, and many-to-one matching wherever the existing business rules allow.
- Prevent duplicate matching and incorrect allocations.
- Suggest potential matches when exact matching is not possible.

### 2. Explainable Matching
For every reconciliation result, clearly explain:
- Which invoice and payment matched with which bank transaction.
- Why the system selected that particular match.
- Which fields matched and which differed.
- Exact amount differences and date differences.
- Reasons for partial, unmatched, or mismatched transactions.
- Matching confidence score and factors contributing to it.

Never show unexplained matching results or misleading confidence scores.

### 3. Difference & Exception Management
Identify and clearly categorize:
- Exact matches.
- Partial payments.
- Amount mismatches.
- Date mismatches.
- Duplicate transactions.
- Missing invoices or payments.
- Unmatched bank transactions.
- Multiple possible matches.

Show the exact difference amount, reason, and recommended resolution for each exception.

### 4. Modern Reconciliation UI
Design a professional, modern, enterprise-grade reconciliation workspace.

Include:
- Reconciliation overview with meaningful KPI cards.
- Detailed transaction-to-invoice matching table.
- Side-by-side comparison of bank transactions, invoices, and payments.
- Clear visual indicators for matched, partially matched, mismatched, and unmatched records.
- Expandable match details with explanations.
- Filters, search, sorting, and status-based views.
- Suggested matches with confidence indicators.
- Review, confirm, reject, and manual matching actions.
- Clear exception details and resolution history.

Use tables for detailed financial records, cards for summary metrics, and visual indicators wherever they improve understanding. Avoid unnecessary clutter.

### 5. Accuracy, Stability & Validation
- Review existing backend matching algorithms and business rules before modifying them.
- Ensure financial calculations use appropriate decimal precision.
- Validate payment allocations and prevent over-allocation.
- Maintain data consistency across invoices, payments, and bank transactions.
- Handle duplicate records, missing data, invalid references, and edge cases.
- Ensure all reconciliation actions are auditable.
- Add appropriate error handling and automated tests.

### 6. Implementation Rules
- First inspect the existing codebase, architecture, database schema, APIs, and UI.
- Identify existing issues and explain the proposed improvements.
- Reuse existing components and functionality wherever possible.
- Do not introduce duplicate features or unnecessary architectural changes.
- Do not break existing workflows or modify unrelated modules.
- Do not use mock data to represent actual reconciliation results.
- Never automatically confirm uncertain matches.
- Preserve existing data and follow safe database migration practices.

### Expected Outcome
Deliver a stable, accurate, explainable, and modern invoice and payment reconciliation system.

A user should be able to immediately understand:

1. Which bank transaction matches which invoice and payment?
2. Why did the system select this match?
3. What amount or date differences exist?
4. Why did a transaction remain unmatched?
5. What action should the user take to resolve the issue?

**Important:** Prioritize financial correctness and reconciliation reliability over visual appearance. Make changes based on actual codebase findings, implement them carefully, and test the complete workflow before declaring it complete.
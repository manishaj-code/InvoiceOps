# Feature: Global Field Dictionary & Custom Field Mapping

Act as a Senior Product Architect, Backend Architect, AI Document Processing Engineer, and UI/UX Engineer.

I want to introduce a **Global Field Dictionary** in InvoiceOps Settings to improve document extraction accuracy, standardize field identification, and allow users to define custom field mappings without modifying application code.

## 1. Objective

Different vendors and document formats use different labels for the same information.

For example, an invoice may contain:

- Invoice Number
- Invoice No
- Invoice #
- Inv Number
- Inv. No.
- Bill Number
- Bill No.

Although these labels are different, they represent the same standardized field: `invoice_number`.

InvoiceOps should intelligently recognize these variations and map them to the correct standardized field using a centrally maintained dictionary.

The same approach should work for all supported invoice and bank statement fields.

## 2. Global Field Dictionary in Settings

Add a new section under:

**Settings → Global Field Dictionary**

Users should be able to manage standardized fields and their alternative names from one central location.

Each dictionary entry should support:

- Standard field name.
- Display name.
- Field category or module.
- Field description.
- Multiple alternative names / synonyms.
- Data type.
- Active/inactive status.
- System-defined or user-defined indicator.

Example:

| Standard Field | Alternative Names |
|---|---|
| Invoice Number | Invoice No, Invoice #, Inv No, Bill Number, Bill No |
| Invoice Date | Inv Date, Bill Date, Date of Invoice |
| Due Date | Payment Due Date, Due On, Last Payment Date |
| Vendor Name | Supplier Name, Seller Name, Merchant Name |
| Purchase Order Number | PO Number, PO No, Order Reference |
| Subtotal | Taxable Amount, Net Amount, Sub Total |
| Tax Amount | GST Amount, Total Tax, VAT Amount |
| Total Amount | Grand Total, Invoice Total, Amount Due, Total Payable |
| Tax Identification Number | GSTIN, GST Number, VAT Number, Tax ID |

These are initial examples, not an exhaustive list. Verify synonyms carefully because some terms can have different meanings depending on context.

## 3. Cover All Relevant Document Fields

The dictionary should support field categories such as:

### A. Invoice Fields
- Invoice number
- Invoice date
- Due date
- Vendor name
- Vendor address
- Vendor tax ID
- Customer name
- Customer address
- Customer tax ID
- Purchase order number
- Currency
- Subtotal
- Discount
- Taxable amount
- CGST
- SGST
- IGST
- VAT
- Tax amount
- Total amount
- Amount payable
- Payment terms
- Billing details
- Shipping details

### B. Invoice Line-Item Fields
- Item description
- Product name
- Product code
- SKU
- HSN/SAC code
- Quantity
- Unit
- Unit price
- Discount
- Tax rate
- Tax amount
- Line total

### C. Bank Statement Fields
- Transaction date
- Value date
- Transaction description
- Transaction reference
- UTR number
- UPI reference
- Cheque number
- Debit amount
- Credit amount
- Transaction amount
- Account balance
- Account number
- Account holder name
- Bank name
- Statement start date
- Statement end date

The dictionary should be extensible so new document categories and fields can be added later.

## 4. Add Custom Field or Custom Synonym

Users must be able to extend the dictionary independently.

Support two different operations:

**Option A – Add an alternative name to an existing field**

Example:

The system already has the standardized field `invoice_number`.

A user encounters the label `Document Ref No` on a vendor invoice.

They can add `Document Ref No` as another alternative name for `Invoice Number`.

The new synonym should be available for future document processing.

**Option B – Create a completely new custom field**

If a required field does not exist in the dictionary, users should be able to create a new field.

For example:

- Standard field: `project_reference`
- Display name: Project Reference
- Category: Invoice
- Alternative names: Project Code, Project ID, Job Reference
- Data type: Text
- Description: Reference to the internal project associated with the invoice.

Allow the user to configure the field and save it for future extraction.

## 5. Integration with AI Extraction

The Global Field Dictionary must be integrated with the existing document extraction pipeline.

When processing an invoice or bank statement:

1. Extract the available document text using the existing OCR pipeline.
2. Identify field labels and their surrounding values.
3. Consult the Global Field Dictionary.
4. Recognize alternative names and synonyms.
5. Map recognized labels to standardized field names.
6. Extract the associated values.
7. Validate the values using the existing field validation rules.
8. Display the standardized results in InvoiceOps.

For example:

Document label: `Inv #`

Dictionary mapping: `invoice_number`

Extracted value: `INV-2026-1042`

The final result must be stored and displayed using the standardized field `invoice_number`, while retaining the original document label and source evidence where available.

### Important extraction rules

- Use dictionary matching as an additional recognition mechanism, not as a replacement for OCR or AI extraction.
- Consider surrounding text, document category, data type, and field context.
- Do not blindly map ambiguous labels.
- If multiple fields are plausible, flag the result for human review.
- Never fabricate a value when a label exists but its value cannot be reliably extracted.
- Preserve the original extracted text and source evidence.
- Do not silently overwrite an existing extracted value with a conflicting dictionary match.

## 6. Custom Fields in Invoice Processing and Review

If a custom field is defined in the Global Field Dictionary, the existing invoice processing and review workflow should be able to recognize and display it.

The system should:

- Display applicable custom fields in invoice extraction results.
- Show extracted values where available.
- Identify missing or uncertain values.
- Allow authorized users to correct extracted values.
- Preserve extraction and correction history.
- Make custom fields available to relevant invoice search and filtering functionality where supported.

Do not assume every custom field is mandatory. Support configurable required/optional behavior where appropriate.

Custom fields must also be handled consistently by the backend, database, API contracts, and frontend. Do not store them only in frontend state.

## 7. Dictionary Management UI

Create a clean and user-friendly management interface under Settings.

Include:

- Search dictionary fields.
- Filter by category.
- View standard and custom fields.
- View all alternative names.
- Add a new synonym.
- Create a custom field.
- Edit field descriptions and supported metadata.
- Activate/deactivate fields.
- Remove user-defined synonyms where safe.
- Prevent accidental deletion of system-defined fields.
- Detect duplicate or conflicting synonyms.
- Display where a field is used, where feasible.

Use a clear distinction between system-defined and user-defined fields.

Before removing a synonym or custom field that is already used by historical records or extraction workflows, check its dependencies and preserve historical data.

## 8. Dictionary Matching and Conflict Handling

Implement reliable matching rules.

Recommended priority:

1. Exact standardized field match.
2. Exact alternative-name match.
3. Normalized label match (case, punctuation, spacing).
4. Context-aware matching using document category and surrounding text.
5. AI-assisted interpretation when deterministic matching is insufficient.

If two standardized fields have the same synonym within the same document category, prevent the conflict or require an explicit resolution.

For ambiguous matches, send the result to the existing human review workflow rather than making an unsupported assumption.

Do not use unrestricted fuzzy matching that can silently assign incorrect financial values.

## 9. Global Reusability

The dictionary must be centrally managed and reusable across:

- Invoice OCR and AI extraction.
- Invoice validation.
- Invoice review.
- Bank statement processing.
- Transaction extraction.
- AI Assistant document queries.
- Custom field search and filtering.
- Future document-processing modules.

A dictionary change should become available to subsequent processing jobs without requiring application code changes or redeployment.

Do not automatically rewrite historical extracted records when a dictionary entry changes. Preserve existing results unless an explicit, auditable reprocessing operation is implemented.

## 10. Technical and Security Requirements

Before implementation:

- Audit the existing Settings architecture.
- Inspect the current invoice and bank statement extraction schemas.
- Inspect Prisma models and database relationships.
- Inspect Python extraction services and NestJS APIs.
- Identify how standardized extraction fields are currently represented.

Extend the existing architecture rather than introducing duplicate dictionary services.

Ensure:

- Proper organization-level access and scope according to existing multi-tenant policies.
- Backend validation and authorization.
- Unique and conflict-safe synonym management.
- Audit history for dictionary changes.
- Safe database migrations.
- Reusable dictionary APIs.
- Consistent frontend and backend types.
- Backward compatibility with existing invoice and statement records.

Determine whether dictionary entries should be global system defaults, organization-specific overrides, or both. Preserve tenant isolation and prevent one organization's custom mappings from unintentionally affecting another organization's extraction.

## 11. Testing Requirements

Test the following:

1. Recognize `Invoice #` as Invoice Number.
2. Recognize `Inv No` as Invoice Number.
3. Recognize a newly added synonym.
4. Extract a custom field.
5. Handle unknown field labels.
6. Handle ambiguous synonyms.
7. Prevent conflicting synonym mappings.
8. Handle inactive dictionary entries.
9. Validate field data types.
10. Process invoice and bank statement fields correctly.
11. Verify organization-level dictionary isolation.
12. Confirm existing extraction workflows continue working.
13. Confirm dictionary changes apply to future processing.
14. Verify historical records are not silently modified.

## 12. Implementation Instructions

First audit the existing application and identify the best integration points.

Prepare a gap analysis and implementation plan with affected files, database changes, API changes, extraction pipeline changes, and UI changes.

Then implement the feature using the existing architecture.

Do not create a separate document-processing engine or duplicate existing extraction functionality.

Do not stop after preparing documentation or a plan. Complete implementation and testing, except where a major architectural or destructive database decision requires my approval.

Provide a final report containing:

- Existing functionality reused.
- New dictionary functionality implemented.
- Database and API changes.
- Extraction integration details.
- Files created and modified.
- Tests executed and results.
- Manual testing instructions.

**Final expectation:** InvoiceOps should have a centrally managed, extensible Global Field Dictionary that understands different vendor-specific field labels, maps them to standardized fields, and allows users to add synonyms or completely new custom fields without requiring code changes.
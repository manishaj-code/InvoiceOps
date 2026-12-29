# Phase 5 – Validation, duplicates, corrections (sessions 5A, 5B)

## Session 5A – Backend validation engine + duplicate detection
**Read:** docs/13, 14, contracts §7,8,10.
**Entry check:** pipeline persists extraction (4C) and emits `InvoiceProcessedEvent`.
**Deliverables**
1. `validation/rules/*.ts` – one pure function per rule code in docs/13 (M001–M007, D001, F001–F008, T001–T004, R001) over `Money`; SKIPPED when inputs null; GSTIN validator (length, state code, PAN pattern, 13th entity char, 'Z', mod-36 checksum) with test vectors; aggregate status logic; org tolerance/scale/regime/requireLineItems from Organization.
2. `ValidationService.run(invoiceId)` → inserts `InvoiceValidation` (results JSON `{code,severity,status,message,fieldKey?,expected?,actual?}`), audit `invoice.validated`; subscribes to `InvoiceProcessedEvent` and re-run hooks. Endpoints: `GET /invoices/:id/validation` (latest + history), `POST /invoices/:id/validate`.
3. `duplicates`: normalisers, scoring per docs/14, `DuplicateService.detect(invoiceId)` (idempotent upsert, ignores dismissed pairs), runs on processed event; endpoints `GET /invoices/:id/duplicates` (with matched invoice summary + reasons), `POST /duplicates/:id/decision`. Approval gate helper `assertApprovable(invoice)` (used by 8A): processing SUCCEEDED, reviewStatus REVIEWED, validation not INVALID, no PENDING EXACT_* duplicate decisions, no CONFIRMED_DUPLICATE, mandatory fieldKeys present → throws `VALIDATION_BLOCKS_APPROVAL` / `DUPLICATE_BLOCKS_APPROVAL`.
   Seeded invoices have no validation rows: extend `database/seed` to run `ValidationService` over them (never hand-written results). Reuse `common/normalize` in duplicate scoring.
4. Tests: all TC-VAL-*, TC-DUP-* from docs/23 plus rounding/large values/decimal exactness; isolation; idempotency.
**Verification:** `npm run test:backend` green; run validation on seeded wrong-total invoice → INVALID with F005 expected/actual.

**From 4C:** subscribe with `InvoiceEvents.onProcessed` (exported by `ExtractionModule`); listeners must be rerun-safe, their errors retry the job, and the invoice is still PROCESSING when they run. The seven demo-organization uploads processed on 2026-12-16 have no validation rows: include them in the seeded-validation step or re-emit.

## Session 5B – Corrections + validation/duplicate UI
**From 5A:** after a correction, call `DuplicateService.detect` then `ValidationService.run` (both exported; context `{actorId, correlationId, ip}`), after the correction transaction commits. Submit uses `loadGateSnapshot` + `assertSubmittable` from `approvals/approval-gate.ts` inside its transaction. A run that is INVALID already returns a REVIEWED, pending invoice to NEEDS_REVIEW. Response shapes are in docs/09 "Validation and duplicates". Line rule results use `fieldKey` `lineItems.<lineNo>.lineTotal`.
**Read:** docs/18, 19, 17 (edit rules).
**Deliverables**
1. Backend `PATCH /invoices/:id` `{fields:[{fieldKey,value,reason?}], lineItems?:[…]}`: Zod/DTO validation per field type, blocked if approvalStatus APPROVED (422), writes `FieldCorrection` rows (previous/new/user/reason), sets `InvoiceField.currentValue/source=MANUAL/correctedBy/At` while **retaining extractedValue/bbox**, re-projects invoice columns, re-runs validation + duplicates, sets reviewStatus back to `NEEDS_REVIEW` if it was REVIEWED, audit `invoice.field_corrected` with before/after, optimistic `version` check (409 on conflict). Line-item edit/add/remove with renumbering rules and audit. `POST /invoices/:id/submit` (docs/17 preconditions; `Approval` SUBMITTED; reviewStatus REVIEWED; audit). Tests incl. audit before/after, retained originals, re-validation after correction, submit gating.
   **From 4C:** after a correction call `InvoiceProjectionService.project(tx, orgId, invoiceId)` in the same transaction; it rebuilds all projected columns and tax rows from the fields, so run `npm run seed` first (adds the `amount.taxable` rows seed records lacked). Use the parsers in `extraction/persistence/value-parsers.ts` to validate typed input.
2. Frontend: inline field editing (RHF+Zod, reason prompt for low-confidence/mandatory fields), "Corrected" marker + correction history popover, line-item editor, Validation panel (per-rule results, expected vs actual, links to field), Duplicate panel (side-by-side invoices, reasons, similarity, confirm/dismiss), **Submit for approval** button (state/permission aware), revalidate button.
**From 4D:** inline editing goes in `features/extraction/FieldsTab.tsx` and `LineItemsTab.tsx`; the extraction query is `useExtraction` (key `['invoices','extraction',id,status]`, so invalidating `invoiceKeys.all` refreshes it). Add the validation status to the summary in `ExtractionSummary.tsx` and the per-field validation icon.

**Verification:** tests (backend above; frontend edit form + validation panel rendering); manual demo steps 11–14 with the wrong-total invoice.

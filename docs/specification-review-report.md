# Specification Review Report (Phase 0.5)

Review of docs 00–30 against the master prompt (§2.8 authoritative). Each finding lists the resolution already applied in the specs.

| # | Category | Finding | Resolution |
|---|---|---|---|
| 1 | Contradiction | Prompt Module 3 lists a single status list (UPLOADED…FAILED) while §2.8E requires separate dimensions | Four independent enums; the legacy list is a **derived display status** (doc 02 §3.1, 17) |
| 2 | Contradiction | Prompt says "Do not create unnecessary tables" vs required 21 entities | Added only InvoiceTax, FieldCorrection, InvoiceAdjustment (needed for generic tax, correction history, adjustments in outstanding formula) – justified in 07 |
| 3 | Gap | Outstanding formula includes "approved adjustments" but no adjustment entity | Added `InvoiceAdjustment`, Admin-only (15) |
| 4 | Gap | FastAPI is stateless yet async Textract needs S3 and a durable worker | NestJS sends bytes to FastAPI start endpoint; FastAPI stages to S3; NestJS persists JobId; DELETE staging endpoint added (05, 09, 11) |
| 5 | Gap | Idempotent start of Textract job after crash between Start and persist | `ClientRequestToken`=job token makes Start idempotent; JobId persisted before polling (05, 11) |
| 6 | Conflict | Duplicate detection vs unique constraints ("prevent duplicate financial records") | No unique on vendor+invoice number; duplicates stored and flagged; gating at approval/allocation (07, 14) |
| 7 | Gap | Bank row fingerprint could wrongly drop genuine identical rows | Fingerprint includes occurrence index within file; external ID preferred (16) |
| 8 | Ambiguity | Sign convention for bank amounts | Defined: signed = credit − debit; debits are AP settlement candidates; credits never auto-matched; mapping option for single-amount CSVs (16) |
| 9 | Security gap | Logout with stateless JWT | Short expiry, audit event, documented limitation (20, 30) |
| 10 | Security gap | Prisma bypasses Supabase RLS | App-layer TenantPrisma + tests; RLS optional and only with tested claims (07, 20) |
| 11 | Role ambiguity | Master prompt gives payment management to ADMIN only but demo step requires Accountant | Assumption A9: ACCOUNTANT may record payments; flagged for confirmation (21) |
| 12 | Gap | Segregation of duties not stated | Added default-on rule with audited Admin override (02, 17) |
| 13 | Screenshot vs rules | "87% confidence/Trusted" chips would imply invented accuracy | Replaced by factual summary strip (00, 19) |
| 14 | Screenshot vs prompt | Sidebar in image duplicates "Vendors", adds "Sync", omits Payments/Reconciliation | Prompt sidebar governs (00, 19) |
| 15 | Technology assumption | Bedrock structured-output support varies by model/region | Capability probe + fallback to plain JSON with strict validation (12) |
| 16 | Technology assumption | Textract limits/regions/IAM details | Not hardcoded from memory; verify against listed AWS docs at implementation; IAM includes S3 read for caller (11) |
| 17 | Technology assumption | Prisma + Supabase pooling params | Pin Prisma 6; copy strings from dashboard; document in 24 |
| 18 | Gap | Prompt injection through invoice text | Fixed prompt, untrusted-data framing, grounding verification, numeric re-parse check (12, 20) |
| 19 | Gap | Approval after edits / reopen semantics | Edits blocked after approval; Admin reopen blocked if allocations exist (17) |
| 20 | Gap | CSV/Excel export injection | Formula neutralisation (20) |
| 21 | Gap | Image rotation and bbox mapping | Same viewport transform; rotated-fixture test (18) |
| 22 | Gap | Acceptance criteria missing numerically | Test-case IDs per requirement (23) + scenario gate (§18) |
| 23 | Gap | Live vs demo ambiguity | `providerMode` persisted per extraction, UI banner, `DEMO_NO_FIXTURE` for unknown files, no silent fallback (05, 10) |

## Open items needing user input (non-blocking now)
1. Supabase project credentials. 2. AWS credentials, region, Bedrock model, S3 bucket. 3. Confirm A9 and client jurisdiction/currency default. Until supplied the build proceeds with the architecture intact, demo adapter labelled, and integrations marked **not live-verified**.

## Verdict
Specifications are internally consistent after the above resolutions; Phase 0 complete. Ready for Phase 1.

# Phase 13 - AI Assistant chat and confirmed actions (sessions 13A-13E)

**STATUS: 13A complete 2026-12-22, 13B, 13C, 13D and 13E complete 2026-12-23. Approved by the user 2026-12-22 (plan accepted; `next` taken as approval of the recommended answers below). TOP PRIORITY.**

## Goal
Turn the Phase 11 one-shot assistant into a conversation: documents and status on the left, a chat with structured result cards on the right. Users ask about the current upload and about the organization's history, and can run confirmed actions (submit, approve, record payment, allocate, confirm or reject a match) through the existing services.

## Decisions (user, 2026-12-22)
1. Writes are allowed, each after a confirmation card, with backend recheck of permission and record state, through the existing services, safe on retry. Recording a payment never moves money. Reconciling an existing payment never creates a second payment.
2. Language model: **works in both `AWS_LIVE=yes` and `AWS_LIVE=no`** (existing config name). Live: Bedrock `/internal/bedrock/interpret`. Local (and `AI_MODE=demo`): rule-based interpreter, no AWS call, no credentials. Everything after interpretation is shared code. The model interprets only; it never calculates balances, authorises actions or writes to the database. Minimum context is sent: the question, a few recent turns, resolved entity names. Never document text or bank narrations.
3. Bank statements: CSV only (existing import pipeline, both modes). PDF, image and Excel statements are a later phase.
4. Chat history: browser only, per tab. No migration. Clearing the chat never deletes business records or audit rows.
5. KPI definitions: see "KPI definitions". Currencies are never mixed.
6. Admin and Accountant only; Approver has no assistant UI or API. Admin never bypasses `requireSegregation`: such an invoice is submitted, not approved.
7. Phase number 13.

Recommended answers taken when the user typed `next`:
- Non-payment debits stay in the match-rate denominator with a visible note (no field marks them; excluding them needs a migration, deferred).
- Model-written explanations are not used: explanations are deterministic text, so answers are identical in both modes.
- History is kept in per-tab `sessionStorage`, keyed by organization and user, cleared by Clear chat and logout.
- Automated "live" tests use the fake AI service; a real Bedrock check needs the user's credentials and approval.

## Architecture
`POST /assistant/chat` -> interpreter (by `ProviderStatusService.mode()`) -> one intent from an allowlist (Zod-validated) -> read-only query or action proposal -> cards. Actions: `POST /assistant/actions/propose` (card + signed token) then `POST /assistant/actions/confirm` (token + `Idempotency-Key`).

Confirmation token: HMAC (key derived from `JWT_SECRET`), holds organization, user, action, target ids, amounts, record-state fingerprint, expiry (`ASSISTANT_ACTION_TTL_SECONDS`, default 600), nonce. Confirm rechecks the JWT org and user, the action capability, the state fingerprint (changed record -> refused as stale), validation and maker-checker. The nonce is the idempotency key for services that accept one; for the others the stale-state check makes a second confirm a no-op.

| Action | Existing service | Capability |
|---|---|---|
| Submit | `SubmissionService.submit` | `invoice.submit` |
| Approve | `DecisionService.decide` | `invoice.approve` |
| Record payment | `TransactionPaymentService.record` | `payment.write` |
| Allocate | `AllocationService.allocate` | `payment.write` |
| Confirm / reject match | `MatchDecisionService.confirm`, `confirmExact`, reject service | `recon.manage` |

## KPI definitions
- **Match rate** = distinct outgoing debit transactions with a `CONFIRMED` match / outgoing debit transactions in the period. Shows numerator and denominator; N/A when the denominator is zero. Duplicate imports cannot exist in the database (unique row fingerprint); the card reports duplicate rows skipped for the current upload only. Non-payment debits cannot be identified and stay in the denominator, with a note on the card.
- **Overdue** = approved invoices with a due date before the reporting date and a positive outstanding balance (partly paid included; paid, void, cancelled, rejected excluded).
- Amounts per currency, never converted or summed across currencies.
- Every answer shows scope (current upload or organization history), period, filters, definition, source links, freshness. Uploaded-but-unposted documents are labelled apart from recorded transactions.

## Sessions
### 13A Shell and interpreter
Entry checks first: module names to import, whether `confirm` and `reject-match` are idempotent, the existing document-preview endpoint, why local-mode invoices all arrive as "needs review".
Deliverables: contracts in `00-conventions-and-contracts.md`; `assistant/chat/` (intents, rule interpreter, Bedrock interpreter, interpreter service, context validation, chat service, cards, controller); Python `interpret` route; `AiClient.interpret`; two-panel UI (document panel, file cards, preview, remove from chat, conversation panel, scope bar, quick questions, clear chat); route-table and env additions. No actions or KPIs yet beyond the glossary and supported-questions answers.
### 13A result (2026-12-22)
Done as planned. Differences from the plan: the language-model route returns `{intent, params, clarification}` and the backend owns the intent list (sent with every question), so Python never needs to know the intents; the suggestions route also reports how questions are read; chat history is per-tab `sessionStorage`. Entry checks not done and moved: idempotency of `confirm`/`reject-match` (13C), cause of "needs review" in local mode (13E).

### 13B Invoice workflow
Invoice and duplicate-compare cards, "why review", open review, submit and approve through confirmation (propose/confirm/token), maker-checker. Also: replace the Phase 11 results table in the chat panel with invoice cards (it is cramped at 768 px).
### 13B result (2026-12-23)
Done as planned. Differences: no `Idempotency-Key` header on confirm (the token's nonce is the key, stored on the approval row, so a client cannot change it); `SubmissionService.submit` gained an optional expected version and key; eligibility also travels in `GET /assistant/results`; the reconciliation proposal is now a line on each invoice card (13C replaces it with transaction cards). The 13E question about "needs review" is answered: every successful extraction is marked `NEEDS_REVIEW` by design.

### 13C Reconciliation workflow
Statement summary, transaction cards, record payment, allocate, confirm and reject; unsupported cases routed to manual review with an explanation. Entry check: read `MatchDecisionService.confirm`/`confirmExact` and the reject service to see whether a repeated call is safe; if not, the stale-state check in the confirmation token must carry it, with a test. Also: reconciliation proposals move into cards.
### 13C result (2026-12-23)
Done. Entry check: a repeated `confirm` or `reject` in the existing services already writes nothing twice (conflict, or replay by key), and record payment and allocate replay by key; a matching run has no key, so the token's fingerprint (with the run count) refuses a repeat. Differences: a **Find matches** action was added, because a statement uploaded through the assistant has no stored suggestions until matching runs; reconciliation proposals stay as a line on the invoice card with a **Handle bank rows** button leading to the transaction cards; confirming all exact matches at once (`confirmExact`) was not built and moves to 13E.

### 13D KPI assistant
Read-only KPI service and intents with definitions, follow-up context, clarification. Also: show the reporting period in the scope bar once a question uses one.
### 13D result (2026-12-23)
Done: five read-only figures (match rate, overdue, outstanding, top vendors, invoice totals), follow-ups through `context.kpi`, period bar, clarification for unsupported periods and ambiguous vendors (contracts 15d). "What is the match rate" / "what is overdue" now answer with the figure (its definition is on the card); "how is ... calculated/defined" still gives the definition.

### 13E Hardening
`assistant.action` audit rows, confirm-all-exact from the statement card (left out of 13C), browser coverage of record payment and allocate, failure recovery, concurrency, accessibility, responsive, e2e in both modes, docs. Also: decide with the user whether more files may be added to a run that has started; make the chat rate limit an env setting if the user wants it configurable. Run the whole backend integration suite once, alone, and record the result (not completed cleanly in 13D).

### 13E result (2026-12-23)
Done: audit rows, confirm-all-exact, browser coverage of the money actions, live mode in a browser through a stand-in, one complete integration run (314 of 323; causes in the tracker). The 25-step demo script could not run under `AWS_LIVE=no`. The chat rate limit was then removed altogether (user decision, 2026-12-23). Adding files to a started run still awaits the user.

## Acceptance tests (both modes)
| Area | `AWS_LIVE=no` | `AWS_LIVE=yes` (fake AI service) |
|---|---|---|
| Extraction, validation, duplicates | local pipeline, AWS disabled | live path |
| Interpretation | every supported phrasing maps to its intent; unsupported -> clarification, nothing invented | intent from fake Bedrock; off-allowlist reply rejected; Bedrock failure falls back to rules with a notice; payload has no document text |
| Approval | Accountant offered Submit; Admin blocked by segregation; blocking issue prevents approval | same |
| CSV import | import, duplicate import, unclear columns | same |
| Payment and reconciliation | record, allocate, confirm, reject; matching an existing payment creates no second payment | same |
| KPIs | equal direct queries per currency; N/A at zero denominator | same |
| Roles, isolation | Approver 403 everywhere; foreign ids 404; token from another org or user fails | same |
| Idempotency | confirm twice gives one record; stale token refused; retried upload creates no second invoice | same |
| Audit | action audit row plus `assistant.action` | same |
| Browser | Playwright flows, accessibility, 390/768 px; run with AWS disabled | against the fake AI |

Differences stated in the UI and docs: local extraction is less accurate than Textract; local interpretation supports a fixed list of phrasings while live handles free wording; data, cards and permissions are identical.

## Constraints
No migration, no new dependency, no real bank transfer, no AWS call in local mode. Files under 400 lines. Every mutation audited, every query org-scoped from the JWT, money via `Money`. Proof against real Bedrock is out of scope until the user supplies credentials and approves.

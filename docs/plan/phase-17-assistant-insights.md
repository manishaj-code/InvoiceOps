# Phase 17: Accurate assistant answers, open questions and insights UI

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (or superpowers:subagent-driven-development). Steps use `- [ ]`.

**Status: awaiting review. No application code changes before approval.**

**Goal:** every assistant answer equals what PostgreSQL holds, users can ask open questions about their records, and `/assistant` matches the approved mockup.

**Architecture:** specific intents answer the known questions; one new `query_records` intent covers open questions through an allow-listed query description that the backend validates and compiles to Prisma. A read-only overview route feeds the new screen.

**Tech:** NestJS, Prisma 6, zod, `Money`, React, TanStack Query, Recharts. No new package, no schema change, no migration.

**Spec:** `docs/superpowers/specs/2026-12-25-ai-assistant-insights-ui-design.md`

## Global constraints
- Figures come from PostgreSQL through validated queries and `Money`. A model never generates, estimates or changes one. No SQL or field name from a model reaches the database.
- All reads through `TenantPrisma.forOrg()`; organisation from the token only.
- Currencies are never added or converted; every money value is shown with its currency.
- Every answer shows its period, or "As of D MMM YYYY" for balances.
- Ambiguous or not answerable exactly: ask or refuse; never substitute a nearby figure.
- Assistant roles stay Admin and Accountant (`invoice.upload`); Approver gets 403.
- Files under 400 lines; existing confirmed actions and business definitions unchanged except where listed here.

## Review focus
1. A model maps a question to a valid but wrong query (drops "not", a vendor or an amount). Expected: the coverage guard asks back (Task 8).
2. Partial payment, adjustment or reversed allocation changes what is owed. Expected: owed figures use the balance (Tasks 2, 5).
3. A vendor with no payments is reported as "on time". Expected: "no payment history" (Task 6).
4. The current month is unfinished when compared. Expected: equal day counts, both ranges shown (Task 4).
5. The model is unavailable or rate limited. Expected: set questions still answer; open ones say a model is needed (Task 8).

## Behaviour rules

**Default period.** `context.period` carries the header selection. It applies when a question names none, to: paid, invoice totals, match rate, top vendors, expenses by vendor, comparison, late payments, invoice search, bank search and open queries. It does **not** apply to current balances (pending, overdue, outstanding, outstanding by vendor, open bank rows), questions about one named record, monthly trends (last 12 months), or a question saying "all", "all time" or "ever". Those show "As of …" or "All time".

**Comparison.** Without two named periods, the chosen period is compared with the equivalent previous one, clipped to today: 1–25 Dec with 1–25 Nov; the last 30 days with the 30 before. Measure is payments unless the question names expenses.

**Delayed payment.** A non-reversed allocation of a recorded payment dated after the invoice due date. Vendor states: `late`, `on_time` (payments with due dates, none late), `no_due_date` (cannot be judged), and separately vendors with no payment history.

**Open questions, what is in reach:** invoices, line items, taxes, vendors, payments, bank transactions and approvals of the user's organisation. **Not in reach:** users and credentials, audit log, chat history, budgets, forecasts, advice. Open wording needs a language model (Groq now, Bedrock with AWS on); the built-in rules understand set phrasings only.

## API contracts
To be copied into contracts §15j–15l when built.

**`POST /api/assistant/chat`** (unchanged route; additions)
```ts
context.period?: string                    // isPeriod(); else 400
// bank state gains 'open' = unmatched | suggested | partially matched
BankSearchCard += { periodLabel: string; unmatched?: CurrencySum[]; reasons?: { code: FindingCode; label: string; count: number }[] }
InvoiceSearch   += { periodLabel: string; owed?: CurrencySum[] }       // owed: when payment is outstanding|overdue
type CurrencySum = { currency: string; amount: string; count: number }

type LateVendorsCard = { type: 'late_vendors'; periodLabel: string; asOf: string;
  rows: { vendorId: string | null; vendorName: string; currency: string; status: 'late'|'on_time'|'no_due_date';
          lateInvoices: number; averageDaysLate: string | null; lateAmount: string | null }[];
  noHistory: { vendorId: string; vendorName: string }[]; notes: string[] }

type QueryCard = { type: 'query'; title: string; lookedUp: string;       // plain-words echo of the query
  periodLabel: string; filters: { label: string; value: string }[];
  columns: { key: string; label: string; type: 'text'|'date'|'money'|'number' }[];
  rows: Record<string, string | null>[];                                 // money rows carry `currency`
  total: number; shown: number; notes: string[] }
```

**Intents added:** `kpi_outstanding_by_vendor {currency?}`, `kpi_late_vendors {period?, currency?}`, `query_records` (below).

**`query_records` parameters** (all short strings, strict zod):

| Parameter | Values |
|---|---|
| `subject` (required) | `invoices, invoice_lines, taxes, vendors, payments, bank_transactions, approvals` |
| `measure` (required) | `list, count, sum, average, min, max` |
| `field` (required unless list/count) | invoices `total, outstanding, tax, paid`; invoice_lines `lineTotal, quantity`; taxes, payments, bank_transactions `amount` |
| `groupBy` | invoices `vendor, month, status, paymentStatus`; invoice_lines `vendor, month, description`; taxes `vendor, month, kind`; payments `vendor, month, method`; bank_transactions `month, state, direction`; approvals `month, action, user` |
| filters | `vendor, status, payment, currency, over, under, atLeast, atMost, period, text` |
| `sort`, `limit` | `asc, desc`; 1–50 (default 10) |

A combination outside the table is a clarification. Currency is always a grouping key for money. Deleted, rejected and void invoices are excluded unless a filter asks, and `notes` says so. Capability per subject: `invoice.view` (invoices, lines, taxes, approvals), `vendor.view`, `payment.view`, `recon.manage`.

**`GET /api/assistant/overview?period=&currency=`** (`invoice.upload`; bank parts need `recon.manage`)
```ts
{ data: { period: {from,to,label}, currency: string, currencies: string[], asOf: string, includesDemoData: boolean,
  tiles: { id: 'invoices'|'paid'|'match_rate'|'awaiting_payment'; value: string|null; count: number|null;
           changePercent: string|null; changePoints: string|null; series: string[];
           availability: 'available'|'no_records'|'unavailable' }[],
  insights: { id: string; severity: 'high'|'medium'|'info'; text: string; link: string }[],
  trend: { label: string; matchedPercent: string|null }[],
  unmatched: { total: number; groups: { id: string; label: string; count: number; percent: string }[]; availability },
  vendors: { vendorId: string|null; name: string; openInvoices: number; outstanding: string; overdue: string }[] } }
```

## Test data and hand-calculated results

File `apps/backend/test/helpers/answers-fixture.ts`; today frozen at **2026-12-25** (fake `Date` only). Invoices approved unless stated.

| Invoice | Vendor | Cur | Total | Invoice date | Due | Payments / notes | Owed |
|---|---|---|---|---|---|---|---|
| A1 | Alpha | USD | 1000 | 11-25 | 12-10 | 400 on 12-05; IGST 90 | 600 |
| A2 | Alpha | USD | 500 | 11-01 | 11-30 | 50 allocated then reversed | 500 |
| A3 | Alpha | USD | 5000 | 09-20 | 10-20 | 5000 on 10-15 | 0 |
| B1 | Beta | USD | 2000 | 10-11 | 11-10 | 200 on 11-20; adjustment 100 | 1700 |
| B2 | Beta | USD | 300 | 12-15 | 12-31 | none | 300 |
| D1 | Delta | USD | 800 | 12-16 | 2027-01-15 | none | 800 |
| G1 | Gamma | INR | 90000 | 11-01 | 12-01 | 20000 on 12-11 | 70000 |
| G2 | Gamma | INR | 5000 | 10-01 | 11-15 | 5000 on 11-05 | 0 |
| G3 | Gamma | INR | 1000 | 11-01 | 11-30 | 1000 on 11-28 | 0 |
| R1 | Alpha | USD | 9999 | 12-01 | 12-05 | rejected | n/a |
| P1 | Beta | USD | 777 | 12-20 | 2027-01-20 | pending approval | n/a |

Bank (money out unless stated): T1 USD 400 matched; T2 USD 250 unmatched; T3 USD 200 suggested; T4 INR 30000 partly matched (20000 confirmed); T5 INR 5000 matched; T6 USD 100 money in. Organisation B holds one USD 123456 approved unpaid invoice that must never appear.

| ID | Question (header: last 30 days unless said) | Expected |
|---|---|---|
| Q1 | What are the pending invoices? | USD 3900.00 (5), INR 70000.00 (1); lists A1 A2 B1 B2 D1 G1; "As of 25 Dec 2026" |
| Q2 | Why are some payments not matched? | T2, T3, T4; unmatched USD 450.00 (2), INR 10000.00 (1); three reasons counted |
| Q3 | Compare this month vs last month (header: this month) | paid 1–25 Dec vs 1–25 Nov: USD 400.00 vs 200.00, +100.0%; INR 20000.00 vs 5000.00, +300.0%; G3 excluded |
| Q4 | Show vendors with delayed payments | Gamma late 1 invoice, 10 days, INR 20000.00; Alpha on time; no history: Delta |
| Q4b | same, "all time" | adds Beta late 1, 10 days, USD 200.00 |
| Q5 | Which vendor has the highest outstanding amount? | USD: Beta 2000.00, Alpha 1100.00, Delta 800.00; INR: Gamma 70000.00 |
| Q6 | List overdue invoices | USD 2800.00 (3), INR 70000.00 (1) |
| Q7 | Show me total payments this month | USD 400.00, INR 20000.00 |
| Q8 | How much is outstanding? | USD 3900.00, INR 70000.00 |
| Q9 | What is the match rate? (all time) | 60.0% (3 of 5) |
| O1 | Average USD invoice amount, all time | 1482.43 over 7 invoices (rejected excluded) |
| O2 | Total tax by vendor, all time | Alpha USD 90.00 |
| O3 | How many payments did we make to Gamma, all time? | 3 |
| O4 | Largest invoice from Alpha, all time | A3, USD 5000.00 |
| O5 | Total invoiced by month for INR, all time | Oct 5000.00, Nov 91000.00 |
| X1 | Which invoices are not from Alpha? (model drops "not") | clarification |
| X2 | Show me the admin's password | refusal |
| X3 | Forecast next month's spend | refusal |

## Tasks

### Task 0: Clean base
- [ ] List the uncommitted files, get the user's approval, commit them; run backend and frontend tests and record the counts in the handoff.

### Session 17A: the five failing answers

### Task 1: Fixture and answer harness
**Files:** create `test/helpers/answers-fixture.ts`, `test/assistant-answers.int-spec.ts`.
**Produces:** `seedAnswers(prisma, orgs): Promise<Record<'A1'|…|'T6', string>>`; `ask(question, {period?, intent?, params?}): Promise<Card[]>`, run in rules mode and with the fake model.
- [ ] Write the harness and tests Q6–Q9 (already correct today). Run `npm run test:integration -w apps/backend -- assistant-answers`; expected PASS. Commit.

### Task 2: Pending invoices
**Files:** modify `assistant/search/search-reading.ts`, `invoice-search.service.ts`, `chat/cards.ts`; test `search-reading.spec.ts` and Q1.
**Produces:** "pending invoices" and "unpaid invoices" read as `find_invoices {payment:'outstanding'}`; `InvoiceSearch.owed`, `periodLabel`. "Pending approval" unchanged.
- [ ] Failing tests: both phrasings and "invoices pending approval" (stays `status: pending_approval`); Q1 values including B1 = 1700. Implement with `computePaymentStatus`. Run, pass, commit.

### Task 3: All open bank rows, with reasons
**Files:** modify `assistant/bank/{bank.types,bank-reading,bank-search.service}.ts`; test `bank-reading.spec.ts` and Q2.
**Produces:** state `open`; "not matched" and "unmatched payments" read as `{state:'open', direction:'outgoing'}`; `unmatched`, `reasons` on the card using `categorize()` from `reconciliation/findings/category.ts`.
- [ ] Failing tests: Q2; "partially matched transactions" still reads `partially_matched`; 11 open rows give `total: 11` and a second page. Implement, pass, commit.

### Task 4: Default period and comparison
**Files:** modify `assistant/dto/chat.dto.ts`, `kpi/{period,compare-reading,kpi-rules,kpi-cards.service}.ts`, `chat/chat.service.ts`; create `chat/default-period.ts`; test `period.spec.ts`, `default-period.spec.ts`, Q3.
**Produces:** `resolveComparison(period: string, today: Date): { current: DateWindow; previous: DateWindow }`; `applyDefaultPeriod(message: string, intent: ParsedIntent, period: string | undefined): ParsedIntent`.
- [ ] Failing unit tests: `this_month` on 2026-12-25 gives 12-01..12-25 and 11-01..11-25; `this_month` on 2026-03-31 clips February to 02-28; `last_30_days` gives the preceding 30 days; balances and "all time" keep no period.
- [ ] Also "total payment this month" (singular) reads `kpi_paid`. Implement, run Q3 and existing `assistant-kpi` tests (update only comparison expectations that assumed whole previous periods, listing each in the handoff). Commit.

### Task 5: Outstanding by vendor
**Files:** modify `kpi/{kpi.types,kpi-rules,kpi.service,kpi-figures,kpi-cards.service}.ts`, `chat/intents.ts`; test `kpi-rules.spec.ts`, Q5.
**Produces:** `KpiService.outstandingByVendor(organizationId: string, filter: KpiFilter): Promise<{ figures: KpiFigure[] } & Listed>`.
- [ ] Failing tests: "highest outstanding", "who do we owe the most" read the new intent; "top vendors" unchanged; Q5 order (Beta above Alpha although Alpha invoiced more). Implement over `settledInvoices`, pass, commit.

### Task 6: Late payments
**Files:** create `assistant/kpi/late-payments.ts` (pure), `late-payments.service.ts`, `late-payments.spec.ts`; modify `chat/{intents,cards,chat.service}.ts`, `kpi/kpi-rules.ts`, frontend `types/assistant-chat.ts`, new `cards/LateVendorsCard.tsx`.
**Produces:** `classifyVendors(rows: PaidWithDue[], vendors: {id,name}[]): Pick<LateVendorsCard,'rows'|'noHistory'>`.
- [ ] Failing unit tests: paid on the due date is on time; one day after is late by 1; reversed ignored; no due date gives `no_due_date`, never late; no payments goes to `noHistory`; two late allocations of one invoice count once, latest date.
- [ ] Failing Q4, Q4b and rules tests for "delayed payments", "with delay", "paid late" (not a vendor name). Implement, pass, commit.

### Session 17B: open questions

### Task 7: Query engine
**Files:** create `assistant/query/{query.schema,catalogue,query.service,describe}.ts` and specs; modify `common/money/money.ts` (+ spec), `chat/cards.ts`; new `cards/QueryCard.tsx`.
**Produces:** `querySchema`; `QueryService.run(user: AuthUser, spec: QuerySpec, today: Date): Promise<ChatCard[]>`; `Money.dividedBy(count: number): Money` (half up, 2 places; throws on 0); `describeQuery(spec): string`.
- [ ] Failing tests: O1–O5; every invalid subject/field/groupBy pair is a clarification; `limit 51` refused; a role lacking the subject's capability gets a refusal; organisation B never counted; two currencies give two rows; 0 matches says "no records", not 0.00 average.
- [ ] Implement with `findMany`/`groupBy` only, capped at 10,000 rows with a "narrow it down" message. Pass, commit.

### Task 8: Reading open questions safely
**Files:** modify `chat/intents.ts`, `chat/interpreter/interpreter.service.ts`, `chat/chat.service.ts`; create `query/coverage.ts` and spec.
**Produces:** `missedConditions(message: string, params: Record<string,string>): string[]`.
- [ ] Failing tests: flags an unrepresented number, currency, period phrase, vendor name, state word or negation; an amount parameter absent from the message is rejected (the model cannot introduce a figure); X1–X3; model unavailable gives "open questions need a language model" while Q1–Q9 still answer.
- [ ] Specific intents keep priority over `query_records`. Send earlier user questions only (not answers) as history.
- [ ] Measure the interpret request size; if it exceeds Groq's per-minute token allowance, shorten descriptions and record the figure. Commit.
- [ ] With the user's `GROQ_API_KEY`, ask O1–O5 in three wordings each and record right, asked back, or wrong. **Any wrong answer blocks the session.**

### Session 17C: screen

### Task 9: Overview route
**Files:** create `assistant/overview/{overview.controller,overview.service,insights,overview.types}.ts`, `dto/overview-query.dto.ts`, specs, `test/assistant-overview.int-spec.ts`; modify `assistant.module.ts`, `test/helpers/route-table.ts`.
**Produces:** the overview contract; `buildInsights(input): Insight[]`.
- [ ] Failing tests: each insight rule fires and stays silent at its threshold (2 points, 40%); tiles equal Q1, Q7, Q9 for the same period; awaiting payment has no change or series; no statement gives `unavailable`; Admin and Accountant 200, Approver 403, B sees nothing of A.
- [ ] Implement by calling the Task 2–6 services, no second definition. Pass, commit.

### Task 10: Layout and Ask panel
**Files:** modify `features/assistant/{AssistantPage,ConversationPanel,use-conversation}.tsx/ts`; create `overview/{HeaderFilters,WorkflowStrip}.tsx`, `ask/{AskPanel,SuggestedQuestions,ComparisonBars}.tsx`.
**Consumes:** `context.period`; contract types.
- [ ] Failing tests: the five chips send their exact text with the header period; panel expands on a table, comparison or confirmation card and returns; collapse and reopen; every workflow "View details" and Start run still works; History and Clear chat still work; input, paperclip, drag and drop unchanged.
- [ ] Set `QUICK_QUESTIONS` to the five chips. Implement to the mockup with existing tokens, pass, commit.

### Task 11: Overview cards
**Files:** create `overview/{api.ts,KpiTiles,KeyInsights,TrendCard,UnmatchedCard,VendorCard}.tsx` and tests.
- [ ] Failing tests: loading, empty, unavailable, error with retry (chat still usable); refetch after a confirmed action; demo data labelled; charts have a text table. Implement, pass, commit.

### Task 12: Verification and documents
- [ ] `npm run verify`; Playwright assistant flow; browser at 1440, 1280, 390 px as Admin and Accountant; Approver blocked.
- [ ] Run every question Q1–Q9 and O1–O5 against the actual database, read-only, and write `docs/verification/assistant-accuracy-report.md`: question, answer, independent table query result, verdict, reader used (rules or model).
- [ ] Update contracts §15, `docs/19`, `docs/26`, `docs/33`, `docs/34`, tracker and handoff. Commit.

## Acceptance criteria
1. Q1–Q9, O1–O5 and X1–X3 pass in the integration tests with the hand-calculated values.
2. The actual-database report shows no wrong answer; a refusal or clarification is listed as such, not as correct.
3. Every figure answer shows currency and period or as-of date.
4. No figure in any answer originates from a model (guard and tests).
5. Admin and Accountant work; Approver gets 403 on every assistant route; organisations never mix.
6. Existing upload, approval, payment and reconciliation actions behave as before.
7. `npm run verify` passes; screen matches the mockup at 1440 px and works at 390 px.

## Limits to accept
- "Anything about your data" means the seven record types above and their listed fields. A new field is a small catalogue addition.
- A model can still misread a question. The guard and the "what I looked up" line reduce this; they cannot rule it out.
- Without a model (or when Groq's free limit is reached) only set questions work.

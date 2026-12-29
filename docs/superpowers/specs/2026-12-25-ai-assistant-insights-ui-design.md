# AI Assistant: insights overview and business question panel

Design, 2026-12-25. Status: **approved by the user 2026-12-25**, with these additions from the same day: users may ask open questions about their records, not only set ones (a validated `query_records` intent; the model never writes queries or figures); a comparison uses equal previous periods; delayed payments separate "no history" from "on time". Details and precedence: [`docs/plan/phase-17-assistant-insights.md`](../../plan/phase-17-assistant-insights.md). Picture: [`mockups/ai-assistant/3-overview-app-colors.png`](../../../mockups/ai-assistant/3-overview-app-colors.png); expanded chat: [`2-conversation-expanded.png`](../../../mockups/ai-assistant/2-conversation-expanded.png) (same layout, app colours).

## Intent
Make `/assistant` look like the reference image: an overview of payables and reconciliation with an "Ask Business Question" panel beside it, in the application's existing colours.

**Goals:** figures, insights and questions on one screen; every figure computed by the application from the organisation's records; every suggested question works with and without a language model; nothing the assistant does today is lost.

**Non-goals:** a separate AI Insights page or module; Approver access; model-written explanations; forecasting; currency conversion; schema changes; new packages.

**Anti-goals:** a chip or button that leads to a dead end; an invented or placeholder figure; a figure that silently disagrees with the chat's own answer.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Overview with the Ask panel at the right; the chat expands for wide answers | Matches the image and keeps every feature; two layout states to build |
| B | Exact copy, chat always narrow | Invoice tables and confirmations are squeezed |
| C | Tiles above the current screen | Least work, does not look like the image |

## Constraints
Admin and Accountant only (`invoice.upload`, unchanged). Money through `Money`; one currency at a time; organisation from the token; read-only except the existing confirmed actions. Files under 400 lines. Existing `assistant/kpi` services are reused; this is part of the assistant, so no independence rule applies.

## Screen

Top to bottom, left to right (1280 px and wider):

| Area | Content |
|---|---|
| Header | Title; period (This month, Last month, This quarter, This year, Last 30 days **default**, Last 90 days); currency (default: organisation base currency); History; Clear chat; Start run |
| Workflow strip | The five existing steps, same states, summaries and "View details" actions, laid horizontally |
| Tiles | Total invoices, Total paid, Match rate, Awaiting payment |
| Left of grid | Key AI insights, Reconciliation trend, Unmatched money out, Vendor insights |
| Right, 384 px | Ask Business Question panel, full height of the grid |

**Ask panel**, in this order: shaded header (sparkle, title, one-line description, collapse); "Try these questions" with five chips sized to their text; conversation (user bubble and avatar, assistant icon and answer card); "Selected in this chat"; attachment tray; input with paperclip and square send button. The line saying who reads questions stays.

**Chips:** What are the pending invoices? · Why are some payments not matched? · Show vendors with delayed payments · Compare this month vs last month · List overdue invoices. They replace the current quick questions (`GET /assistant/suggestions`).

**Answer card:** a comparison answer draws two bars and the change above its figures, with "Show Trend" (asks for monthly payment trends) and "View Pending" (asks for pending invoices). Other cards keep their current content.

**Expanded chat** (builder's default, please check): the panel takes the whole width, tiles shrink to one line of chips, the workflow strip stays. It opens by itself when an answer holds a record table, a bank comparison or a confirmation, and by the expand button. "Back to overview" returns. Collapse hides the panel behind an "Ask a question" button.

**Below 1280 px:** one column: workflow (vertical on a phone), Ask panel, tiles, then the cards. Keyboard operable; each chart has a text table for screen readers.

**Start run, files, preview, drag and drop, history, clear chat** behave as today.

**Theme:** existing tokens in `index.css`; no new colours.

## Figures
Window = the chosen period in UTC days; previous window = the calendar period before it, or the equal number of days before it.

| Item | Definition | Change and trend line |
|---|---|---|
| Total invoices | Not rejected, not void, by invoice date (same as the chat's invoice total) | Yes |
| Total paid | Non-reversed allocations of non-void payments, by payment date (existing) | Yes |
| Match rate | Money-out rows with a confirmed match ÷ money-out rows, by transaction date (existing) | Change in points |
| Awaiting payment | Approved, unpaid or partly paid: count and amount, **as of now** | **None.** Past balances are not stored. The mockup shows a line here; the built tile will not have one |
| Reconciliation trend | Per week (per month for "This year"): matched share and the remainder. A week with no rows is a gap, not zero | |
| Unmatched money out | Unmatched money-out rows in the window, using existing finding categories: No match, Amount mismatch, Possible duplicate, Other (all remaining, including awaiting confirmation) | |
| Vendor insights | Top five by outstanding: open invoices, outstanding, overdue; as of now. "View details" opens Vendors | |

**Key insights**, fixed sentences, only when true, most urgent first:

| Rule | Condition |
|---|---|
| Overdue count and amount | any overdue |
| Possible duplicates awaiting a decision | any pending |
| Match rate change | 2 points or more |
| Top vendor's share of outstanding | 40% or more |

With none true, say "Nothing needs attention." "View all" appears only if there are more than three.

Tiles, charts and insights follow the header filters. A typed question follows what it says; **when it names no period, a period-based figure (paid, invoice total, match rate, delayed payments) uses the header period and says so**, so a tile and an answer cannot disagree. As-of-now figures (pending, overdue, outstanding) ignore the period. The currency filter never narrows an answer: all currencies are listed separately.

## Accuracy

Every business question answer must equal what the records say. Rules:

1. Numbers come from database queries and `Money` arithmetic only; a model never supplies one.
2. Each answer states its period or "as of" date, what is counted, and each currency separately; lists state the full count when only some rows are shown.
3. A question that cannot be answered exactly is refused or asked back, never mapped to a nearby figure.
4. Each question has an **oracle test**: a seeded data set with hand-worked expected values, covering partial payments, adjustments, two currencies, void and reversed records, rejected invoices, confirmed duplicates, no due date and no statement.
5. The work is not done until each chip is also run against the demo data and compared with a direct table count.

| Question | Correct answer |
|---|---|
| Pending invoices | Every approved invoice not fully paid: count and amount owed per currency |
| Why payments are not matched | **Every** money-out row not fully matched (unmatched, suggested and partly matched), with a count per reason |
| Vendors with delayed payments | As "Delayed payment" below; "none" when there are none |
| This month vs last month | Paid per currency for both months; zero shown when a month has none |
| Overdue invoices | Approved, balance above zero, due date before today |
| Total payments this month | Non-reversed allocations of non-void payments dated this month |
| Highest outstanding vendor | Ranked by amount owed, per currency |

If a confirmed duplicate is still approved and unpaid, outstanding and overdue keep counting it (the current definition everywhere) and the answer names how much of the total it is.

Baseline, run 2026-12-25 on the demo organisation with the built-in rules: overdue, outstanding, paid this month and match rate equalled the table counts. Pending invoices and the month comparison were not understood; "why not matched" listed 1 of 3 open rows; delayed payments was read as a vendor name; highest outstanding was ranked by invoiced value.

## Question reading
Both interpreters; the rules must work with no model.

| Question | Change |
|---|---|
| What are the pending invoices? (and "pending invoices") | Reads as `find_invoices {payment: outstanding}`. "Pending approval" keeps its current meaning |
| Compare this month vs last month | With no noun named, compares **payments** (`measure: paid`) and says so |
| Show me total payment(s) this month | Both forms read as `kpi_paid` |
| Show vendors with delayed payments (and "with delay", "paid late") | New intent `kpi_late_vendors {period?, currency?}` |
| Why are some payments not matched? | Lists every money-out row not fully matched (today only the `unmatched` state), preceded by a count per reason from the finding categories |
| Which vendor has the highest outstanding amount? | Ranks by outstanding, not by invoiced value |

**Delayed payment:** a payment applied to an invoice after its due date, by payment date in the period (all time if none is asked). Per vendor and currency: invoices paid late, average days late (per invoice, from its last late payment), amount paid late. Invoices without a due date are left out and counted. Unpaid overdue invoices are not included; the answer says so and offers "List overdue invoices".

## API and data

`GET /api/assistant/overview?period=&currency=` (`invoice.upload`; match and unmatched parts also need `recon.manage`):

```
{ period{from,to,label}, currency, currencies[], asOf, includesDemoData,
  tiles[{id, value|null, count|null, changePercent|null, changePoints|null, series[], availability}],
  insights[{id, severity, text, link}],
  trend[{label, matchedPercent|null}],
  unmatched{total, groups[{id,label,count,percent}], availability},
  vendors[{vendorId|null, name, openInvoices, outstanding, overdue}] }
```

Money is a decimal string. No audit row (read-only). No schema change. The browser refetches after a confirmed action or a finished upload. If it fails, the overview shows an error with retry and the chat still works. No bank statement: match, trend and unmatched show "No bank statement imported yet". Over the existing 10,000 row cap: the affected part reports unavailable.

Code: `apps/backend/src/assistant/overview/` (controller, service, pure insight rules, DTO); `apps/frontend/src/features/assistant/overview/` and `ask/`. Charts use Recharts.

## Testing
Unit: windows and previous windows, zero base, each insight rule both ways, delay with partial and reversed payments and no due date, every chip and phrasing above in the rules. Integration: overview for Admin and Accountant, Approver refused, two organisations, two currencies, empty organisation, no statement; overview figures equal the chat's answers. Frontend: states, filters, expand and collapse, workflow strip actions, existing assistant tests (layout and text assertions will need updating; behaviour assertions stay). Browser check at 1440, 1280 and 390 px; Playwright assistant flow.

## Documents to update when built
Contracts §15, `docs/19`, `docs/33`, `docs/26`, progress tracker and a phase plan file.

## Order and dependencies
1. Uncommitted assistant work in the tree must be committed first (same files).
2. Question reading and `kpi_late_vendors`. 3. Overview endpoint. 4. New layout and Ask panel. 5. Overview cards and checks.

The open session 16H (assistant polish) is largely replaced by this work.

## Left to the builder
Component boundaries, chart styling, week boundaries (Monday start), exact sentence wording.

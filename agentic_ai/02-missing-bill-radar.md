# Agent 2: Missing Bill Radar

Free, no model. Suggestion only. Shared rules: [README.md](README.md).

## Problem

The app only knows about files someone uploaded. A bill that never arrives is invisible until there is a late fee or the month is closed without it.

## Goal of the agent

List every regular bill expected this month and say whether it has arrived.

## How it decides

1. Group each vendor's invoices by currency, using invoice dates. Leave out rejected, void, deleted and confirmed duplicates.
2. Fewer than 3 invoices: no prediction.
3. Work out the usual gap: monthly (about 30 days) or quarterly (about 91). Irregular gaps: no prediction.
4. Expected day = median of past days. Expected amount = lowest to highest of the last 6.
5. Compare with this period:

| Result | When | Suggested next step |
|---|---|---|
| Arrived | An invoice is there | If far outside the usual amount, open and check |
| Coming soon | Expected day within 7 days | None |
| Late | More than 5 days past the expected day | Copy a request message |
| Stopped | Missing for 2 periods | Ask: still expected? |

The thresholds (3 invoices, 5 days, 7 days) are configurable.

## Worked example (invented, today 25 December 2026)

Delta Power billed on the 17th, 18th or 19th in each of the last 11 months, between ₹39,800 and ₹44,100. Nothing is there for December.

Result: **"Delta Power: late by 7 days. Expected about the 18th, ₹39,800 to ₹44,100. Seen 11 of 11 months."**

Request message, fixed wording filled in by the app (copied by the user, not sent):

> Hello Delta Power team, we have not yet received your invoice for December 2026. Please send it to us. Thank you.

## Files

Reused: `apps/backend/src/vendors/vendor-history.service.ts`, `vendors/vendor.service.ts`, the dashboard module.

New:

| File | Job |
|---|---|
| `apps/backend/src/radar/recurrence.ts` | Pure pattern logic |
| `apps/backend/src/radar/radar.service.ts`, `.controller.ts`, `.module.ts` | Load history, route |
| `apps/frontend/src/features/radar/RadarPage.tsx`, `ExpectedBillList.tsx` | Calendar and list |

## API (proposed)

| Route | Capability |
|---|---|
| `GET /api/radar?month=2026-12` | `invoice.view` |
| `POST /api/radar/dismissals` (vendor, "not expected any more") | `vendor.write` |

**Database:** results are computed when the page opens. "Not expected any more" needs a small new table (`RadarDismissal`: organizationId, vendorId, currency, userId, createdAt), so it needs migration approval. New audit action: `radar.dismiss`.

## Limits

- Needs real history. With a few demo invoices it shows nothing.
- It cannot tell that a service was cancelled.
- The amount is an estimate and must be labelled so.
- Merged vendors must be followed to the surviving record.

## Tests

Monthly, quarterly, irregular, fewer than 3; month ends and February; late boundary; merged vendor; duplicates ignored; dismissal audited; other organization.

## Sessions

1. Pattern logic and route.
2. Screen, dismissal, dashboard card.
3. (Optional) assistant question "what is missing this month?".

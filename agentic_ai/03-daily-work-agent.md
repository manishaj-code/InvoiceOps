# Agent 3: Daily Work Agent

Free, no model. Suggestion only. Shared rules: [README.md](README.md).

## Problem

Work is spread over the review queue, invoices, payments and reconciliation. The user decides what matters first by looking through each screen.

## Goal of the agent

Give each user an ordered list of today's work, with the next step for every item, and keep it current.

## How it decides

1. Collect open items the user's role may act on.
2. For each, check what blocks it, and point at the blocker instead of the item.
3. Order by the levels below, then by amount within a currency, then by age. Amounts in different currencies are never compared.
4. After an action, collect again. Done items leave; newly possible steps appear.

| Level | Item | Next step |
|---|---|---|
| 1 | Approved and overdue, not paid | Record payment |
| 1 | Possible duplicate on an unpaid invoice | Compare and decide |
| 2 | Due within 7 days, not yet approved | Review, submit or approve |
| 3 | Reading failed | Retry |
| 3 | Blocked by a failed check or missing field | Fix the field |
| 4 | Unmatched bank rows | Reconcile |
| 5 | Needs review, not urgent | Review |

## Roles

| Role | Sees |
|---|---|
| Admin | Everything |
| Accountant | Review, fix, submit, retry, pay, reconcile |
| Approver | Items waiting for approval only; no payment or bank data |

## Worked example (invented)

Accountant, 25 December 2026:

1. **INV-1031** overdue by 6 days, ₹84,000, approved. *Record payment.*
2. **INV-1057** looks like INV-1019 and is unpaid. *Compare before paying.*
3. **INV-1063** due in 3 days; cannot be submitted because the total does not add up. *Fix the total.*
4. **4 bank rows** unmatched in the November statement. *Reconcile.*

After the total on INV-1063 is fixed, item 3 changes to *Submit for approval*.

## Files

Reused (under `apps/backend/src`): `approvals/queue.service.ts`, `approvals/approval-gate.ts`, `dashboard/dashboard.service.ts`, `payments/payment-status.ts`, `reconciliation/reconciliation-query.service.ts`, `common/permissions.ts`.

New:

| File | Job |
|---|---|
| `apps/backend/src/worklist/prioritise.ts` | Pure ordering and next-step rules |
| `apps/backend/src/worklist/worklist.service.ts`, `.controller.ts`, `.module.ts` | Collect by role, route |
| `apps/frontend/src/features/worklist/TodayPage.tsx` | List with action links |

## API (proposed)

| Route | Capability |
|---|---|
| `GET /api/worklist` | `dashboard.view`; content filtered by the user's other capabilities |

**Database:** no new table. The list is computed when asked. It changes nothing; actions happen on the existing screens.

## Limits

- It is close to a smarter dashboard. The difference is one ordered list, blockers and next steps.
- No reminders or e-mail.
- Long lists are capped and say how many were left out.

## Tests

Order rules; each blocker; each role; no payment or bank data for the Approver; mixed currencies; item disappears after its action; empty list; other organization.

## Sessions

1. Rules and route.
2. Screen and browser test.
3. (Optional) add findings from agents 1 and 2.

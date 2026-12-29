# 36 – Daily Work Agent ("Daily Operations")

One ordered list of the signed-in user's open work, with the next step for each item. Rule-based: no language model, no AWS call, no cost. It changes nothing; every step is taken on the existing screens. Design note: `agentic_ai/03-daily-work-agent.md`.

## Where it is
Sidebar **Daily Operations** (`/today`, or `g` then `t`). Each row shows what it is, why it is listed or what blocks it, the amount, and a button to the screen where the step is taken. The list is worked out again each time the screen is opened.

## Levels and next steps
An invoice appears once, with the first thing that applies.

| Level | Item | Next step |
|---|---|---|
| 1 Act now | Approved and overdue (due date before today) | Record payment; **Link the vendor** if none is linked |
| 1 | Unpaid, with an undecided possible duplicate | Compare and decide |
| 1 | Approved but confirmed as a duplicate (Admin) | Reopen and reject |
| 2 Due soon | Not approved, due within 7 days or overdue | Submit for approval, Approve or reject, Review, Correct it (rejected), Fix the invoice |
| 3 Failed or blocked | Reading failed | Retry reading |
| 3 | A failed check, missing field or other block | Fix the invoice, Run the checks, Ask another approver, Open and decide |
| 4 Bank rows | Unmatched money-out rows, one item per statement and currency | Reconcile |
| 5 When you have time | Not urgent | Review, Approve or reject, Reject (confirmed duplicate) |

Within a level: items are grouped by currency, larger amounts first, then the oldest (upload date, or the oldest bank row). Amounts in different currencies are never compared; items without a currency come last.

Submit and approve use the same gate as the services (`assistant/workflow/invoice-workflow`). An invoice with no validation run can be submitted (submitting runs the checks) but not approved, so it shows **Run the checks**.

## Roles
| Role | Sees |
|---|---|
| Admin | Everything |
| Accountant | Review, fix, submit, retry, pay, duplicates, reconcile |
| Approver | Submitted invoices waiting for approval only; no payment or bank data |

## Not listed
Paid and void invoices; approved invoices not yet overdue; invoices still being read or never queued; an accountant's invoices waiting for someone else's approval.

## API
`GET /api/worklist` (`dashboard.view`) → `{items[{key, kind, level, title, subtitle, reason, nextStep, href, amount, currency, dueDate, since}], total, omitted, today}`. At most 50 items; `omitted` counts the rest. "Today" is the UTC date. No new table, audit action or environment variable.

Errors: 401 when not signed in; the screen shows the message with a Retry button.

## Code
`apps/backend/src/worklist/` (`prioritise.ts` holds the pure rules; `worklist.service.ts` reads), `apps/frontend/src/features/worklist/`.

## Testing
```
cd apps/backend && npx jest src/worklist && npm run test:integration -- worklist
cd apps/frontend && npx vitest run src/features/worklist
npm run test:e2e -- e2e/worklist.e2e.ts      # read-only; needs the seed
```

## Limits
- Because the list is capped, many level 1 items (for example many copies of one invoice) push bank rows and level 5 work past the cap until they are decided.
- Copies of one invoice look alike in the list.
- Findings of the Reconciliation Investigator and the Missing Bill Radar are not shown (design session 3, optional; the Radar is not built).

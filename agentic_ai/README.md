# Free agentic features for InvoiceOps

**Status:** suggestions only, written 2026-12-25. Nothing is approved or built, and none of it is in `docs/plan/progress-tracker.md`, so `next` will not start it.
**Visual version:** `../suggested_agentic_Ai_flow.html`

"Free" means: no paid Groq, no Bedrock and no other model call. Each runs on the app's own rules and data. Hosting and database costs are unchanged.

| # | Document | Goal of the agent | Rough effort | How agent-like |
|---|---|---|---|---|
| 1 | [01-reconciliation-investigator.md](01-reconciliation-investigator.md) | Explain the money in each unmatched bank row | 3-4 sessions | Strong: chooses the next step from each result |
| 2 | [02-missing-bill-radar.md](02-missing-bill-radar.md) | Notice bills that have not arrived | 2-3 sessions | Light: mostly pattern detection |
| 3 (built, docs/36) | [03-daily-work-agent.md](03-daily-work-agent.md) | Order today's work and give each item its next step | 2-3 sessions | Medium: ranks and re-checks, does not investigate |

**Suggested order:** 1, then 2, then 3. Number 3 is most useful last, because it can list what 1 and 2 find.

## Be honest about the word "agentic"

These are rule-based agents. They work toward a goal and use what they find to decide what to do, but they do not understand free language and do not learn. Present them that way. A free model tier could later read messy bank text, but none of these needs it.

## Rules shared by all three

1. An agent never changes, approves or pays anything by itself. A person confirms.
2. Changes go through the existing services, which write the audit rows.
3. Money uses `Money` / Decimal only.
4. The organization comes from the JWT. Every query is scoped to it.
5. Each result shows why: the records used and the calculation.
6. A user sees only what their role already allows.

## Before building any of them

1. Pick the agent and give approval.
2. Ask: "Turn `agentic_ai/<file>` into a phase plan". That adds sessions to the tracker and the new routes, tables and audit actions to `docs/plan/00-conventions-and-contracts.md`.
3. Only then write code.

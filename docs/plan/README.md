# InvoiceOps – Execution Plan (read me first)

Purpose: build the POC in **separate, short sessions** with no gaps between them. Every session is self-contained: it reads a fixed small set of files, builds one slice, verifies it, and writes a handoff.

## Files
| File | Role |
|---|---|
| `00-conventions-and-contracts.md` | **Single source of truth** for names, layout, API envelope, error codes, field keys, audit actions, permissions, commands. Never contradict it; if you must change it, edit it and note in the tracker. |
| `progress-tracker.md` | Checklist of every session + **handoff log** (what exists, how it was verified, deviations, open issues). |
| `phase-1-foundation.md` … `phase-9-testing-demo.md` | Detailed work orders per phase, split into sessions (e.g. 1A, 1B). |

## Session protocol (every session, in this order)
1. Read: `master prompt` §2.8 + §16 only as needed → `docs/plan/00-conventions-and-contracts.md` → `docs/plan/progress-tracker.md` (latest handoff entries) → the phase file for your session.
2. Read only the spec docs the session lists under **Read**. Do not re-read the whole master prompt.
3. Verify the **Entry check** (commands listed in the phase file). If it fails, fix the previous session's gap first and log it.
4. Build exactly the session's **Deliverables**. Do not start the next session's scope. Do not leave TODO placeholders for in-scope work.
5. Run the session's **Verification** commands; paste real results in the handoff. Never claim a test passed unless executed.
6. Update affected spec docs if implementation differed; tick the tracker; append a **Handoff entry** (template in tracker).
7. `git add -A; git commit -m "<session id>: <summary>"` (never commit `.env`).

## Starting prompt template (paste into a new session)
```
Continue InvoiceOps. Project root: D:\Projects\Zuber Lead POC\InvoiceOps.
Execute session <ID> (e.g. 1A) following docs/plan/README.md protocol.
Read docs/plan/00-conventions-and-contracts.md, docs/plan/progress-tracker.md and docs/plan/phase-<N>-*.md first.
Do not ask for confirmation on small decisions; ask only if a credential or business decision blocks you.
```

## Phase 10 - non-AWS processing mode (gated)
`phase-10-non-aws-mode.md` (design: `docs/31`) is a separate, approval-gated programme. Its sessions are **not** part of the normal `next` order below: never start one without the user's explicit approval of the checkpoint listed in the phase file.
## Phase 16 - UI modernisation
`phase-16-ui-modernisation.md` (approved 2026-12-25): sessions 16A-16I, listed in the tracker.

## Session order
1A → 1B → 2A → 2B → 2C → 3A → 3B → 3C → 4A → 4B → 4C → 4D → 5A → 5B → 6A → 6B → 7A → 7B → 8A → 8B → 9A → 9B → 9C. Sessions must be done in order; a session may only depend on earlier ones.

## Gap-prevention rules
- Every cross-session interface (API route, DTO, type, table, enum, fieldKey, event name) is defined **once** in contracts or in the phase that owns it, and later phases reference it by name.
- Every session ends with a runnable app (`npm run build` passes for touched apps) and passing tests for what it added.
- Each feature is built vertically (DB → service → controller → UI → test) in the session that owns it; UI sessions never invent endpoints that no backend session owns (see Ownership table in contracts).
- Tracker has a **Requirements coverage** table: every master-prompt module maps to the session that completes it. Session 9C verifies none is missing.

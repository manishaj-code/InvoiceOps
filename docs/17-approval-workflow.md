# 17 – Approval Workflow

## State machines (enforced in `InvoiceStateService`)
```mermaid
stateDiagram-v2
  [*] --> UPLOADED
  UPLOADED --> QUEUED: job created
  QUEUED --> PROCESSING: worker claims
  PROCESSING --> SUCCEEDED
  PROCESSING --> FAILED
  FAILED --> QUEUED: retry
```
```mermaid
stateDiagram-v2
  [*] --> NOT_REVIEWED
  NOT_REVIEWED --> NEEDS_REVIEW: processing succeeded
  NEEDS_REVIEW --> REVIEWED: submit for approval
  REVIEWED --> NEEDS_REVIEW: field corrected / revalidation fails
```
```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> APPROVED: approve
  PENDING --> REJECTED: reject
  REJECTED --> PENDING: resubmit after correction
```
Disallowed examples: approve when processing ≠ SUCCEEDED; approve when reviewStatus ≠ REVIEWED; approve REJECTED; pay when not APPROVED; any change of paymentStatus by approval endpoints.

## Submit for approval (A, C)
Preconditions: processing SUCCEEDED; latest validation not INVALID; no pending EXACT duplicate decisions; mandatory fields present. Sets `reviewStatus=REVIEWED`, `submittedById`, Approval row `SUBMITTED`.

Validation and duplicate detection are run again as part of submitting, so the gate never judges a result older than the values. A rejected invoice is resubmitted the same way, which returns it to `approvalStatus=PENDING`.

## Approve / reject (A, P)
- Approve: preconditions above + `approvalStatus=PENDING` + (segregation) approver ≠ submitter unless Admin override (audited). Conditional UPDATE on `(id, approvalStatus='PENDING', version)`; Approval row + AuditLog in same transaction.
- Reject: comment mandatory.
- **Idempotency**: repeated approve on an already APPROVED invoice by the same action returns 200 with the existing decision (no duplicate Approval row; `Idempotency-Key` unique). A conflicting action (reject after approve) → 409.
- Editing fields after approval: blocked (422) for approved invoices (financial fields); requires Admin "reopen" (audited) that returns to PENDING/NEEDS_REVIEW and invalidates nothing already paid (reopen blocked if active allocations exist).

- Approve, reject and reopen lock the invoice row. Rejecting returns the invoice to `reviewStatus=NEEDS_REVIEW`; reopening (reason required) does the same with `approvalStatus=PENDING`. Segregation follows the organization's `requireSegregation` setting.

## Review queue
`GET /approvals`: invoices with `reviewStatus=REVIEWED & approvalStatus=PENDING` (approver view) plus a separate accountant queue for `NEEDS_REVIEW` (Reviews sidebar badge = count of items requiring the current user's action).

## History
Approval rows + AuditLog entries displayed in the Activity tab with actor, time, comment.

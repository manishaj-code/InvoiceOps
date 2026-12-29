# 08 – Interaction and Validation Specification

All behaviour below sits on the existing API, query keys and mutations. Where the current implementation already does the right thing it is marked **(keep)**.

## 1. State model for every data view

| State | Trigger | Presentation | Notes |
|---|---|---|---|
| Initial loading | no cached data | `PageSkeleton` matching the layout; `role=status aria-label="Loading …"` (**keep** the label pattern – tests query it) | Never a bare spinner for a whole page |
| Refreshing | cached data + refetch | Content stays; 2 px top progress line and "Updating…" text for filter changes (**keep** `keepPreviousData`) | No layout shift |
| Empty – first use | zero records, no filters | `EmptyState` with icon, one sentence, primary CTA if permitted | e.g. Invoices → "Upload invoices" |
| Empty – filtered | zero results, filters active | compact message + "Clear filters" | |
| All clear | queue/exception list empty | success tone, no CTA | Review queue, exceptions |
| Error – recoverable | request failed | `ErrorState`: message, request id in details, Retry | Per card/section where possible (dashboard cards, detail tabs) |
| Error – offline | `ApiError` code `NETWORK_ERROR` | "Can't reach InvoiceOps. Check your connection." + Retry; persistent banner while failing | |
| Forbidden | 403 / capability missing | Existing `RequireCapability` → `ForbiddenPage` (**keep**); inline sections hidden, never greyed-out placeholders | UI hides; backend enforces |
| Not found | 404/400 for an id | Entity-specific message + link back to list (**keep** invoice behaviour; apply to vendor/payment/statement) | |
| Partial | extraction `pagesComplete === false` or warnings | `Callout tone=warning` (**keep** the wording) | |
| Stale write | 409 version conflict on corrections/decisions | Callout "This invoice changed while you were editing" + "Reload" (invalidate detail) | Uses existing `version` flow; message from API code |

## 2. Feedback rules

| Event | Feedback |
|---|---|
| Mutation success (approve, reject, reopen, submit, record payment, void, reverse, confirm match, save settings, add/edit user, vendor create/edit/merge) | Toast naming the entity and outcome ("Invoice INV-1042 approved"); the changed UI updates through query invalidation, not optimistic writes for financial data |
| Bulk retry | Banner (dismissible) with "N queued · M not retried" and per-invoice reasons (**keep** content) |
| Upload result | Per-file chip + batch summary (doc 06 S5) |
| Import statement | Result card with imported/skipped counts, next action |
| Mutation failure | Inline `Callout tone=danger` at the form/dialog (kept open, user input preserved) **and** toast only when the dialog already closed; message = API `message`, code + request id in details |
| Background polling change (processing finished) | Subtle toast "INV-1042 finished processing" only when the user is on the list or detail of that invoice |
| Destructive/financial actions | Always a `ConfirmDialog` naming the object; **no undo promises** where none exist (approve/pay are audited, reversible only via Reopen/Reverse/Void flows that exist) |

Never show success before the API confirms. Never display a fabricated estimate. Demo/seed and demo-AI labels remain visible (docs/19, CLAUDE.md §2).

## 3. Confirmations

| Action | Dialog | Reason | Source rule |
|---|---|---|---|
| Approve | "Approve INV-1042?" impact: "The invoice becomes payable. Its payment status does not change." | optional comment (≤500) | **keep** `DIALOGS.approve` |
| Reject | "Reject INV-1042?" "It goes back for correction and can be submitted again." | **required** | keep |
| Reopen | withdraws approval | **required** | keep |
| Confirm all exact matches | count + "each confirmation is recorded and can be reversed" | – | keep |
| Reject suggestion | "This payment will not be suggested for this row again." | **required** | keep |
| Reverse match / reverse allocation / void payment | consequence sentence | **required** | keep; add amount in title |
| Deactivate vendor, merge vendors | consequence list (invoices re-pointed, source hidden) | merge: select target | keep behaviour, clearer copy |
| Leave page with unsaved edits | `beforeunload` + router blocker on dirty forms (Organization, Profile, Payment form, field editor) | – | new |

Confirm buttons: destructive tone for reject/void/reverse; primary for approve. Focus lands on the reason field when required, otherwise on the confirm button; Esc cancels; Enter submits.

## 4. Validation

Principle: **client validation is for convenience; the server is authoritative.** Reuse the existing Zod schemas (`login-schema`, `signup-schema`, `settings/schemas`, `vendors/schemas`, `review/field-schema`, `PaymentForm.headerSchema`) – no rules change.

| Rule | Behaviour |
|---|---|
| When errors appear | On blur for text fields after first touch; on submit for everything; never while the user is typing their first entry |
| Placement | Under the field, danger text with icon, `aria-describedby` + `aria-invalid`; first invalid field focused on submit; a summary `Callout` appears for forms with >6 fields (Organization, Payment) |
| Server field errors | `ApiError.details` mapped to fields when the keys match; otherwise shown in the form-level callout |
| Money | Text input, `inputMode=decimal`, right aligned; parsed with `parseCents` (BigInt-exact, **keep**); never `parseFloat`; shows formatted value on blur using org locale only for display |
| Currency | Upper-cased, 3 letters (**keep**) |
| Dates | Native date input; from/to ordering message "The 'from' date is after the 'to' date." (**keep** wording; applies to dashboard, invoices, payments, reports) |
| Passwords | Live checklist (length from `MIN_PASSWORD_LENGTH`, match); show/hide toggle; never trimmed |
| Files | Type/size/count checked before upload with the messages in `file-checks.ts` (**keep**); server rejection shown per file |
| Allocation | `allocation-math.ts` blockers shown next to the editor and in the sticky summary; submit stays enabled so the user sees the reasons (**keep** the submitted-then-show pattern) |
| Extracted field edit | Zod per `fieldKey`, reason required where the current editor requires it, optimistic UI **not** used; on success the row shows "Corrected" and appears in history (**keep**) |
| Validation findings | Rule results from `/invoices/:id/validation` are *display*; the UI never recomputes totals or tax. A failing field shows its message inline (extend the current "ValidationMarks") |

## 5. Interactive behaviours

**Tables and lists**
- Click or Enter on a row opens it; interactive children (links, checkboxes, menus) do not trigger row navigation (**keep** `closest('a, input, label')` logic; replace with a stretched anchor).
- Sorting toggles asc→desc, `aria-sort` set (**keep**). Sorting and filtering reset to page 1 (**keep**).
- Selection: shift-click range select on retryable rows; "Select all failed on this page" (**keep**); selection clears on filter change (**keep**).
- Column menu and density toggle persist in `localStorage` (`invoiceops.table.<id>`).

**Search**
- 300 ms debounce (**keep**), abort in-flight requests via `signal`, min 2 chars for palette results, highlight the match in the first column.

**Command palette / shortcuts**
- `Ctrl/⌘ K` open; `Esc` close; `↑ ↓ Enter`; results grouped; no shortcut fires inside inputs/textarea/contenteditable. Shortcut list in the palette footer and a `?` dialog.

**Invoice detail**
- Field ↔ highlight linking, tab switching and scroll-into-view **(keep, `use-reveal`)**; "Next issue" cycles `AttentionList` and selects the target through the same `select()` function.
- Document viewer: zoom steps and page nav (**keep**), `+`/`-`/`←`/`→` shortcuts when the viewer has focus; "Fit width" and "Download" buttons; selected highlight pulses once (reduced-motion safe).
- Inline edit opens in place, `Esc` cancels, `Ctrl/⌘ Enter` saves; errors keep the editor open.
- While `QUEUED/PROCESSING` the status bar shows the active stage and polls (`pollInterval`, **keep**); on `SUCCEEDED` it collapses and the data tabs refresh through invalidation.

**Upload**
- Drag-over highlight, multiple files, per-file progress from XHR (**keep**), cancel before start, retry for failed items (**keep**), `aria-live=polite` list (**keep**). Navigating away during an upload prompts a confirmation.

**Reconciliation**
- `↑/↓` moves the selected transaction; `Enter` focuses the best suggestion's Confirm button; "Confirm" and "Reject" disable while pending; idempotency key stays per pair (**keep** `useIdempotencyKey`).
- Filters (state, class) in the URL (**keep**); progress strip segments act as filters.

**Dashboard**
- Date presets and filters update the URL and refetch (`keepPreviousData`). Chart hover tooltips show exact formatted values; clicking a bar/segment navigates to the pre-filtered list where a filter exists (vendor, status) – otherwise no click behaviour is implied (cursor stays default).
- Currency segmented control only when more than one currency is present (**keep**; currencies are never summed).

**Notifications/Tooltips**
- Bell shows counts from `GET /approvals/count` (poll **keep**); tooltips explain disabled actions and icon-only buttons (delay 300 ms, `aria-describedby`).

## 6. Permissions in the UI
Hide what the role can never do; **disable with a reason** only when the action is blocked by state (e.g. approving your own submission). Capabilities come from `useProfile().capabilities`; nothing is inferred from the role name. Pages must render sensible content for the Approver role (limited dashboard, no payments/recon items) – covered by tests in doc 11.

## 7. Error taxonomy (display mapping)

| `ApiError` | Meaning | UI |
|---|---|---|
| status 0 `NETWORK_ERROR` | unreachable | offline callout + retry |
| 400 `VALIDATION_ERROR` (+details) | bad input | field errors |
| 401 | session ended (`tokenStore` cleared by `api.ts`) | redirect to `/login` with return path (**keep**) |
| 403 | capability | `ForbiddenPage` or hidden section |
| 404 | missing/other-org | not-found state |
| 409 `CONFLICT` / version | stale or duplicate | stale-write callout / specific message |
| 422 domain rules (`SEGREGATION_OF_DUTIES`, `VALIDATION_BLOCKS_APPROVAL`, `DUPLICATE_BLOCKS_APPROVAL`, allocation rules) | business rule | `Callout tone=warning` with the API message; never reworded into success |
| 429 | rate limited | "Too many attempts, try again in a moment" |
| 5xx / `UNEXPECTED_RESPONSE` | server | `ErrorState` + request id |

Code names in this table follow docs/09 and `00-conventions-and-contracts.md` §5–6 as read during planning (only `NETWORK_ERROR`, `UNEXPECTED_RESPONSE`, `SEGREGATION_OF_DUTIES`, `VALIDATION_BLOCKS_APPROVAL`, `DUPLICATE_BLOCKS_APPROVAL` were confirmed in source). UI-0 task: grep the backend error codes and make `ErrorState` map by the real list, not by this table.

## 8. Microcopy standards
Verb-first buttons ("Record payment", "Find matches"); sentence case; no exclamation marks; errors say what happened and what to do; loading labels use the noun ("Loading invoices"); empty states explain why it is empty. Provider/AI wording stays honest: "Confidence is a provider signal, not accuracy" retained on the Confidence tab.

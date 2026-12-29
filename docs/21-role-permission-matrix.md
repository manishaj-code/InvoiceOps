# 21 – Role Permission Matrix

Legend: ✔ allowed · ◐ conditional (see note) · ✘ denied. Enforced by `@Roles` guards on the backend; the UI only hides/disables, it is not the control.

| Capability | ADMIN | ACCOUNTANT | APPROVER |
|---|:-:|:-:|:-:|
| Login / view own profile | ✔ | ✔ | ✔ |
| View dashboard | ✔ | ✔ | ✔ (limited to approval-relevant KPIs) |
| Upload invoices | ✔ | ✔ | ✘ |
| Process / retry invoices | ✔ | ✔ | ✘ |
| View invoices & documents | ✔ | ✔ | ✔ |
| Correct extracted data | ✔ | ✔ | ✘ |
| Submit for approval | ✔ | ✔ | ✘ |
| Approve / reject | ✔ | ✘ | ✔ ◐ (not own submission; Admin may override, audited) |
| Reopen approved invoice | ✔ | ✘ | ✘ |
| Duplicate decisions | ✔ | ✔ | ◐ view only |
| View vendors | ✔ | ✔ | ✔ |
| Create/edit vendor | ✔ | ✔ | ✘ |
| Deactivate / merge vendor | ✔ | ✘ | ✘ |
| Record payments / allocate | ✔ | ✔ | ✘ |
| Reverse allocation / void payment | ✔ | ◐ own, same day, with reason | ✘ |
| Invoice adjustments | ✔ | ✘ | ✘ |
| Upload bank CSV | ✔ | ✔ | ✘ |
| Confirm/reject/reverse matches | ✔ | ✔ | ✘ |
| View reports / export | ✔ | ✔ | ◐ invoice, duplicate and tax reports, without payment amounts |
| Manage users | ✔ | ✘ | ✘ |
| Email intake settings (`email.manage`) | ✔ | ✘ | ✘ |
| Email imports: view, import, reject, retry | ✔ | ✔ | ✘ |
| Organization settings | ✔ | ✘ | ✘ |
| View audit log (invoice activity) | ✔ | ✔ | ✔ (approval-related) |
| Full audit log export | ✔ | ✘ | ✘ |

Spec note: master prompt assigns "Perform reconciliation" and "Manage payments" to ADMIN, and reconciliation to ACCOUNTANT; the demo flow also has the Accountant record payments, so ACCOUNTANT payment recording is included (assumption A9, flagged for client confirmation). Approver is denied payments/reconciliation.
Self-registration creates an organization whose first user is ADMIN; Accountants and Approvers are added by that admin under Settings → Users.
All roles: org scoping always applies.

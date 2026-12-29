# 26 – User Guide (draft – finalised against the implemented UI in Phase 9)

## Roles
Admin, Accountant, Approver – see 21.

## Daily workflow
1. **Create an account** (your name, organization name, email, password of 10 characters or more) to start a new organization as its Admin, or **Sign in** with your email/password. Your role determines the menu.
2. **Upload invoices** (Invoices → Upload): drag PDFs/JPG/PNG (≤10 MB). A warning appears if the same file was uploaded before.
3. **Watch processing** (Processing Status): stages Queued → Staging → Textract → Normalisation → Validation. Failed jobs show the reason and a **Retry** button. A "Demo adapter" badge means the data was not produced by live AWS.
4. **Review** (Invoice Details): click a field to see where it came from in the document. Fields with "Source location unavailable" could not be located. Confidence is shown only when the OCR provider returned it; low values are highlighted for checking – they are not guarantees.
5. **Correct** any field (edit icon, give a reason if prompted). Original values stay in the history.
6. **Check validation and duplicates.** Resolve errors; decide on duplicate warnings (confirm or dismiss).
7. **Submit for approval.** An Approver then approves or rejects (rejections need a comment).
8. **Record payment** on approved invoices (Payments → New, or from the invoice). Allocate to one or more invoices; partial payments are supported.
9. **Reconcile** (Reconciliation → Upload bank CSV): choose column mapping, import, review suggested matches and their reasons, confirm/reject, or match manually. Nothing is final until you confirm.
10. **Reports:** filter and export CSV/Excel.

## Email intake (Admin sets it up)
Email intake appears only when the server runs with `ALLOW_EMAIL_INTAKE=yes`.

1. **Settings → Email intake:** enter the IMAP server, port, security, email address, password, folder and how often to check. Gmail needs 2-step verification and an app password. Microsoft 365 mailboxes are not supported.
2. List the **allowed senders** (an address or `@domain` per line). Email from anyone else is held; with an empty list every email is held.
3. **Save**, **Test connection**, then **Turn intake on**. Only email arriving after that is imported. **Check now** reads the mailbox at once.
4. **Invoices → Email imports** shows what arrived: *Imported* (with a link to each invoice), *Held* (Import or Reject), *Failed* (Retry or Reject), *Ignored*, *Rejected* and *In progress*.
5. Imported invoices carry an **Email** mark and follow the same review and approval as uploads. **Turn intake off** stops checking; **Disconnect** removes the settings and password and keeps the history.

## Tips
Outstanding amount = approved amount − allocated payments − approved adjustments. "Paid" is derived from allocations; approval never marks an invoice paid.

## Keyboard
- **Ctrl K** (Cmd K on a Mac) opens search: pages, actions, invoices and vendors.
- **g** then a letter opens a page: **d** Dashboard, **i** Invoices, **r** Review queue, **v** Vendors, **p** Payments, **c** Reconciliation, **e** Reports, **u** Users, **o** Organization. Only the pages your role may open respond.
- **?** shows the shortcut list. Shortcuts are off while you type in a field or while a dialog is open.
- **Tab** first reaches *Skip to main content*.
- On a bank statement, **j** and **k** (or the arrow keys on a focused row) move to the next and previous bank row. Once a row is confirmed or rejected, the next open row is selected.

Settings → Users also shows a **What each role can do** panel under the user list (Admin, Accountant, Approver: what each may and may not do). It mirrors docs/21; update both together.

# Phase 18: Email invoice intake

**Status: approved 2026-12-28.** Public-schema migrations need their own approval.
**Spec:** `docs/superpowers/specs/2026-12-28-email-invoice-intake-design.md`

Each session updates contracts 00 for what it adds and ends with tests, build, handoff and commit.

## 18A Mailbox settings (backend)
- Migration with `MailSecurity` and `EmailMailbox` only (no change to existing tables, so a running API is unaffected), `imapflow`, `EMAIL_INTAKE_ENCRYPTION_KEY`, `email.manage`.
- Secret box, mail provider interface, IMAP adapter, host guard, settings, test, enable, disconnect routes, audit.
- Record the credential exception in CLAUDE.md and contracts 00.
- Tests: not set up, off, on, test failure, changed credentials, non-admin, cross-organisation, private host, password never exposed.

## 18B Intake engine (backend)
- Second migration: `EmailMessage`, `EmailAttachment`, `Invoice.source`.
- Release, reject and retry work on stored records while intake is off.
- `InvoiceUploadService.ingest()`, scheduler, lease, check, attachment filter, sender rules, retries, Check now.
- Message list, release, reject, retry; `source` and `email` on invoices.
- Tests: the remaining cases of spec section 11; manual upload tests unchanged.

## 18C UI, documentation, acceptance
- Server switch `ALLOW_EMAIL_INTAKE` (added at the user's request): off hides and disables email intake and changes nothing else.
- Settings section, imported/held/failed list, source and sender on invoices.
- Docs: 07, 09, 20, 21, 25, 26, 30, `.env.example`.
- Carried from 18B: run the full backend integration suite (18B ran the 14 affected suites only).
- Browser check; live check with a real mailbox whose app password the user enters in the UI. Report LIVE only if a real email was received and processed.
- Done 2026-12-29. Browser spec: `e2e/email-intake.e2e.ts`. Live check passed with a real Gmail mailbox (handoff 18C).

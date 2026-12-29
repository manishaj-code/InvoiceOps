# Email invoice intake: design

**Status: approved 2026-12-28 with clarifications (included below). Implementation: docs/plan/phase-18-email-intake.md.**

## 1. Intent
Invoices sent to an organisation's mailbox arrive in InvoiceOps without anyone uploading them, and then follow the same pipeline and human review as a manual upload.

**Core rule.** A scheduled or manual import runs only when the mailbox has passed a connection test **and** the intake switch is on. Test connection is the one action that connects while intake is off.

**Not in scope:** download links, invoices typed in the body, sending replies, OAuth, Gmail API and Microsoft Graph adapters, deleting or marking mail.

## 2. Approaches
| | Approach | Trade-off |
|---|---|---|
| **A (recommended)** | Held email: store the accepted attachments, create **no** invoice until a person releases it | No OCR or model cost for unknown senders; nothing unreviewed reaches totals, search or duplicate checks. Held files are not yet read, so the list shows file names only |
| B | Create the invoice at once with a new "held" state | Every query, total and approval gate must learn to exclude it |
| C | Create and process it, mark Needs review | Simple, but strangers can spend OCR money and fill the invoice list |

Mailbox library: `imapflow` (recommended, maintained, promises, downloads single MIME parts) over `node-imap` (unmaintained) or a hand-written client.

## 3. Flow
```
scheduler tick / Check now
  -> claim the mailbox (lease row; one check at a time)
  -> open the folder read-only; list messages after the stored UID
  -> per message: record it (unique per organisation), filter attachments
       unknown sender -> store files, HELD
       known sender   -> InvoiceUploadService.ingest() per file -> IMPORTED
       failure        -> retry (max 3), then FAILED with a reason
  -> move the stored UID, release the lease
```

- **One pipeline.** `InvoiceUploadService.store()` becomes `ingest(organizationId, actorId | null, file, context, afterCreate(tx, invoiceId))`. Manual upload calls it unchanged in behaviour. Email passes `actorId = null` (system) and marks the attachment row imported inside the same transaction, so a restart cannot import it twice.
- **Never twice.** Unique `(organizationId, messageKey)`, where the key is a hash of the Message-ID, or of sender + date + subject + attachment sizes when there is none. The lease stops two checks at once. The existing exact and invoice duplicate detection still applies.
- **Organisation** comes from the mailbox row only. Subject, sender and file names are stored as text and never interpreted. The body is never read.
- **Isolation.** Each mailbox is checked in its own try/catch with a time limit.

### Attachments
Accepted by the existing `checkUpload` (PDF, JPG, PNG, size, encrypted and scripted PDF). Ignored, with a reason on the record: inline parts referenced by the HTML body, and images under 20 KB or with a side under 300 px. At most 20 files per email and 25 emails per check.

### Sender rules
Allowed senders are addresses or `@domain`. An **empty list holds everything**. A message whose `Authentication-Results` shows a DMARC failure is held even if listed. The From address can be forged, so the list reduces noise and is not proof of identity; approval stays manual.

## 4. Settings behaviour
- **Fields:** host, port, security (SSL/TLS or STARTTLS; no plain text), email address, password or app password (write-only), folder (default `INBOX`), check interval (5 to 1440 minutes, default 15), allowed senders.
- **Status:** `NOT_SET_UP` (also saved but untested, with a hint), `READY_OFF`, `ON`, `ERROR` (reason), plus the last successful check.
- Changing host, port, security, address, password or folder clears the test result and turns intake off. Interval and senders do not.
- A later failed check shows `ERROR` and imports nothing. The configuration and switch are kept, and the check is tried again at the next interval; once it connects, import resumes from the checkpoint.
- Changing host, port, security or address requires the password to be entered again, so a stored password is never sent to a new server.
- **Turning on** connects, reads `UIDVALIDITY` and `UIDNEXT`, and stores them as the checkpoint. Mail up to that point, including everything received while off, is never imported. If `UIDVALIDITY` changes later, the checkpoint is reset to the newest UID and nothing older is imported. If the connection fails, intake stays off.
- **Turning off** stops mailbox polling and new imports; a message being imported finishes. Release, reject and retry of records whose files are already stored keep working while off. A retry that would need the mailbox is refused with the reason until intake is on.
- **Disconnect** deletes the connection settings and password and turns intake off. Email history, held files and invoices stay.

## 5. Security
- Password encrypted with AES-256-GCM, organisation id as additional data, key `EMAIL_INTAKE_ENCRYPTION_KEY` (32 bytes, base64) in `.env`. Never returned, logged or audited; `hasPassword` only. Without the key the feature reports it is not configured.
- The server connects to a host typed by a user, and anyone can sign up as an admin, so: resolve the name and refuse private, loopback and link-local addresses, connect to the checked address, and allow ports 993 and 143 only.
- Connection errors are mapped to fixed messages (sign-in refused, host not found, folder missing, timeout, certificate). Server text is not passed through.
- TLS certificates are always verified.

## 6. Database (two additive migrations: 18A adds `EmailMailbox`; 18B adds the rest; test schema first)
- Enums: `InvoiceSource {MANUAL, EMAIL}`, `MailSecurity {TLS, STARTTLS}`, `EmailMessageStatus {IMPORTED, HELD, FAILED, REJECTED, IGNORED, PENDING}`, `EmailAttachmentStatus {PENDING, STORED, IMPORTED, IGNORED, FAILED}`.
- `Invoice.source InvoiceSource @default(MANUAL)`.
- `EmailMailbox` (unique `organizationId`): provider (`IMAP`), host, port, security, emailAddress, passwordEncrypted, folder, intervalMinutes, allowedSenders `String[]`, enabled (default false), testedAt, lastCheckAt, lastSuccessAt, lastError, uidValidity, lastUid, leaseUntil, lockedBy, timestamps.
- `EmailMessage`: organizationId, messageKey, messageId, uid, uidValidity, sender, subject, receivedAt, status, reason, attempts, nextRetryAt, decidedById, decidedAt, timestamps. Unique `(organizationId, messageKey)`, index `(organizationId, status, receivedAt)`. No foreign key to the mailbox, so history survives Disconnect.
- `EmailAttachment`: organizationId, emailMessageId, partId, fileName, mimeType, sizeBytes, sha256, storageKey, status, reason, invoiceId (unique).

## 7. API
| Route | Capability |
|---|---|
| `GET / PUT / DELETE /api/organization/email-intake` | `email.manage` (Admin) |
| `POST /api/organization/email-intake/test` | `email.manage` |
| `POST /api/organization/email-intake/enabled` `{enabled}` | `email.manage` |
| `POST /api/organization/email-intake/check` | `email.manage` |
| `GET /api/email-intake/messages?status=` | `invoice.upload` (Admin, Accountant) |
| `POST /api/email-intake/messages/:id/{release,reject,retry}` | `invoice.upload` |

Invoice detail and list gain `source` and `email: {sender, subject, receivedAt} | null`.

Audit: `email.settings_saved email.connection_tested email.intake_enabled email.intake_disabled email.disconnected email.check_requested email.message_imported email.message_held email.message_ignored email.message_failed email.message_released email.message_rejected email.message_retried email.check_failed` (the last only when the error changes, not on every poll). Imports have no actor (system).

## 8. Code and UI
- `apps/backend/src/email-intake/`: `settings/`, `providers/` (`mail-provider.ts` interface, `imap.provider.ts`, `host-guard.ts`), `intake/` (scheduler, check, attachment filter), `messages/`, `secret-box.ts`.
- Scheduler: the same `setTimeout` loop as `WorkerScheduler`, off when `WORKER_ENABLED=false`. No scheduling package.
- Settings section `/settings/email-intake`. List `/invoices/email` with Imported, Held, Failed and Ignored tabs. Source and sender on the invoice detail and a source mark in the list.

## 9. Dependencies and configuration
- One new runtime dependency: `imapflow` (MIT, 2.15.2 at the time of writing). No mail parser: attachments are downloaded by MIME part.
- One new env variable: `EMAIL_INTAKE_ENCRYPTION_KEY`, optional at boot.
- CLAUDE.md and contracts record the exception: mailbox passwords are per organisation, stored encrypted in the database.

## 10. Known limits
- Password sign-in only. Gmail needs 2-step verification and an app password. Microsoft 365 no longer accepts passwords over IMAP, so it needs a later Graph adapter.
- Losing the encryption key means every organisation enters its password again.
- One backend instance is assumed for timing; the lease and unique keys keep more instances correct.

## 11. Tests and acceptance
A fake `MailProvider` covers: not set up; set up but off; on; test failure; turning off; changed credentials; valid and invalid attachments; logo ignored; unknown sender; same email twice; two checks at once; restart mid-import; duplicate invoice; one failing organisation; non-admin; cross-organisation; private host refused; password absent from responses, logs and audit. The IMAP adapter is tested for its own mapping only. A live mailbox is claimed only after a real email is received and processed.

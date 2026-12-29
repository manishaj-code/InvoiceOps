// API shape of the mailbox settings. The password, encrypted or not, is never in it.
import type { EmailMailbox } from '@prisma/client';

export type IntakeStatus = 'NOT_SET_UP' | 'READY_OFF' | 'ON' | 'ERROR';

export function intakeStatus(
  mailbox: Pick<EmailMailbox, 'testedAt' | 'enabled' | 'lastError'> | null,
): IntakeStatus {
  if (!mailbox) return 'NOT_SET_UP';
  if (mailbox.lastError) return 'ERROR';
  // Saved but never tested counts as not set up yet.
  if (!mailbox.testedAt) return 'NOT_SET_UP';
  return mailbox.enabled ? 'ON' : 'READY_OFF';
}

const time = (value: Date | null | undefined) => value?.toISOString() ?? null;

export function emailSettingsView(
  mailbox: EmailMailbox | null,
  available: boolean,
) {
  return {
    /** False when the server has no encryption key, so nothing can be saved. */
    available,
    status: intakeStatus(mailbox),
    enabled: mailbox?.enabled ?? false,
    tested: Boolean(mailbox?.testedAt),
    testedAt: time(mailbox?.testedAt),
    lastCheckAt: time(mailbox?.lastCheckAt),
    lastSuccessAt: time(mailbox?.lastSuccessAt),
    lastError: mailbox?.lastError ?? null,
    settings: mailbox && {
      host: mailbox.host,
      port: mailbox.port,
      security: mailbox.security,
      emailAddress: mailbox.emailAddress,
      folder: mailbox.folder,
      intervalMinutes: mailbox.intervalMinutes,
      allowedSenders: mailbox.allowedSenders,
      hasPassword: true,
    },
  };
}

export type EmailSettingsView = ReturnType<typeof emailSettingsView>;

/** What an audit row records about the configuration. No secret is included. */
export function auditSnapshot(mailbox: EmailMailbox) {
  const { settings, enabled, tested } = emailSettingsView(mailbox, true);
  return { ...settings, enabled, tested };
}

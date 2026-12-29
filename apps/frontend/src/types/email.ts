/** Shapes returned by the email intake routes (docs/09). The password is never returned. */
import type { EmailAttachmentStatus, EmailMessageStatus, MailSecurity } from './enums';

export type IntakeStatus = 'NOT_SET_UP' | 'READY_OFF' | 'ON' | 'ERROR';

export const MAIL_PORTS = [993, 143] as const;

export interface MailSettings {
  host: string;
  port: number;
  security: MailSecurity;
  emailAddress: string;
  folder: string;
  intervalMinutes: number;
  allowedSenders: string[];
  hasPassword: boolean;
}

export interface EmailSettingsView {
  /** False when the server has no encryption key, so nothing can be saved. */
  available: boolean;
  status: IntakeStatus;
  enabled: boolean;
  tested: boolean;
  testedAt: string | null;
  lastCheckAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  settings: MailSettings | null;
}

export interface CheckNowResult extends EmailSettingsView {
  result: {
    imported: number;
    held: number;
    ignored: number;
    failed: number;
    pending: number;
  };
}

export interface EmailAttachmentView {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: EmailAttachmentStatus;
  reason: string | null;
  invoiceId: string | null;
}

export interface EmailMessageView {
  id: string;
  sender: string;
  subject: string;
  receivedAt: string;
  status: EmailMessageStatus;
  reason: string | null;
  attempts: number;
  decidedAt: string | null;
  attachments: EmailAttachmentView[];
}

/** Form rules mirroring SaveEmailSettingsDto; the API validates again. */
import { z } from 'zod';
import { MAIL_PORTS, type MailSettings } from '@/types/email';
import { MAIL_SECURITY_VALUES } from '@/types/enums';

const HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$|^[0-9A-Fa-f:]+$/;
const SENDER = /^([^\s@]+)?@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9-]+)+$/;
const MIN_INTERVAL = 5;
const MAX_INTERVAL = 1440;
const MAX_SENDERS = 100;
const DEFAULT_INTERVAL = 15;
const INTERVAL_MESSAGE = `Enter a whole number from ${MIN_INTERVAL} to ${MAX_INTERVAL}`;

/** One entry per line or comma, lower-cased, without repeats. */
export function parseSenders(text: string): string[] {
  const entries = text
    .split(/[\n,;]/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(entries)];
}

export const mailSettingsSchema = z.object({
  host: z
    .string()
    .trim()
    .min(1, 'Enter the mail server name')
    .max(253, 'The server name is too long')
    .regex(HOST, 'Enter a server name only, such as imap.example.com'),
  // The value of a select is text.
  port: z.enum(MAIL_PORTS.map(String)),
  security: z.enum(MAIL_SECURITY_VALUES),
  emailAddress: z.string().trim().pipe(z.email('Enter a valid email address')),
  password: z.string().max(512, 'Password is too long'),
  folder: z.string().trim().min(1, 'Enter a folder name').max(200, 'Folder name is too long'),
  intervalMinutes: z
    .number(INTERVAL_MESSAGE)
    .int(INTERVAL_MESSAGE)
    .min(MIN_INTERVAL, INTERVAL_MESSAGE)
    .max(MAX_INTERVAL, INTERVAL_MESSAGE),
  allowedSenders: z.string().superRefine((text, context) => {
    const senders = parseSenders(text);
    if (senders.length > MAX_SENDERS) {
      context.addIssue({ code: 'custom', message: `Use at most ${MAX_SENDERS} entries` });
    }
    const invalid = senders.find((sender) => !SENDER.test(sender));
    if (invalid) {
      context.addIssue({
        code: 'custom',
        message: `"${invalid}" is not an email address or @domain`,
      });
    }
  }),
});

export type MailSettingsValues = z.infer<typeof mailSettingsSchema>;

export function formValues(settings: MailSettings | null): MailSettingsValues {
  return {
    host: settings?.host ?? '',
    port: String(settings?.port ?? MAIL_PORTS[0]),
    security: settings?.security ?? 'TLS',
    emailAddress: settings?.emailAddress ?? '',
    password: '',
    folder: settings?.folder ?? 'INBOX',
    intervalMinutes: settings?.intervalMinutes ?? DEFAULT_INTERVAL,
    allowedSenders: settings?.allowedSenders.join('\n') ?? '',
  };
}

/** The request body. A blank password is left out, so the stored one is kept. */
export function settingsBody({ password, port, allowedSenders, ...values }: MailSettingsValues) {
  return {
    ...values,
    port: Number(port),
    allowedSenders: parseSenders(allowedSenders),
    ...(password ? { password } : {}),
  };
}

export type MailSettingsBody = ReturnType<typeof settingsBody>;

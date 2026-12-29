// What intake needs from a mail service. IMAP is the only implementation; a Microsoft
// Graph or Gmail API provider (OAuth) would implement the same interface.

export const MAIL_PROVIDER = Symbol('MAIL_PROVIDER');

export interface MailConnection {
  host: string;
  port: number;
  security: 'TLS' | 'STARTTLS';
  emailAddress: string;
  password: string;
  folder: string;
}

export interface MailFolderState {
  /** Changes when the server renumbers the folder, which voids the checkpoint. */
  uidValidity: bigint;
  /** The UID the next arriving message will get, or higher. */
  uidNext: bigint;
}

/** An attachment as the server describes it, before it is downloaded. */
export interface MailPart {
  partId: string;
  fileName: string;
  mimeType: string;
  /** Approximate decoded size. */
  sizeBytes: number;
  /** An image the HTML body shows, such as a signature logo. */
  inline: boolean;
}

/** One message. The body is never read. */
export interface MailMessage {
  uid: bigint;
  messageId: string | null;
  /** Lower case; empty when the message names no sender. */
  sender: string;
  subject: string;
  receivedAt: Date;
  dmarcFailed: boolean;
  parts: MailPart[];
}

export interface MailSession {
  state: MailFolderState;
  /** Messages above `afterUid`, oldest first. */
  list(afterUid: bigint, limit: number): Promise<MailMessage[]>;
  /** Null when the message or part is gone. Reads at most `maxBytes`. */
  download(
    uid: bigint,
    partId: string,
    maxBytes: number,
  ): Promise<Buffer | null>;
}

export interface MailProvider {
  /** Signs in and opens the folder read-only. Rejects with MailProviderError. */
  inspect(connection: MailConnection): Promise<MailFolderState>;
  /**
   * Keeps one read-only session open while `work` runs. Mail failures reject with
   * MailProviderError; an error thrown by `work` itself is passed through.
   */
  open<T>(
    connection: MailConnection,
    work: (session: MailSession) => Promise<T>,
  ): Promise<T>;
}

/** The message is fixed text that is safe to store and show; server text never is. */
export class MailProviderError extends Error {}

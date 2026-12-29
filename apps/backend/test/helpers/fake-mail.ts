// A mail server in memory: folder numbering, messages with attachments, scripted failures.
import {
  MailConnection,
  MailFolderState,
  MailMessage,
  MailProvider,
  MailProviderError,
  MailSession,
} from '../../src/email-intake/providers/mail-provider';

export interface FakeFile {
  fileName: string;
  content: Buffer;
  mimeType?: string;
  inline?: boolean;
}

export interface FakeEmail {
  uid: bigint;
  files: FakeFile[];
  sender?: string;
  subject?: string;
  messageId?: string | null;
  dmarcFailed?: boolean;
}

export class FakeMail implements MailProvider {
  calls: MailConnection[] = [];
  state: MailFolderState = { uidValidity: 111n, uidNext: 42n };
  emails: FakeEmail[] = [];
  downloads = 0;
  /** Fails the connection. */
  failure: string | null = null;
  /** Fails every download while set. */
  downloadFailure: string | null = null;
  /** Runs while the "server" is being contacted. */
  during: (() => Promise<void>) | null = null;
  /** Runs before each download. */
  beforeDownload: (() => Promise<void>) | null = null;

  reset(): void {
    this.calls = [];
    this.emails = [];
    this.downloads = 0;
    this.failure = null;
    this.downloadFailure = null;
    this.during = null;
    this.beforeDownload = null;
    this.state = { uidValidity: 111n, uidNext: 42n };
  }

  /** A new message arrives; its UID is the folder's next one. */
  deliver(email: Omit<FakeEmail, 'uid'>): FakeEmail {
    const arrived = { uid: this.state.uidNext, ...email };
    this.emails.push(arrived);
    this.state = { ...this.state, uidNext: this.state.uidNext + 1n };
    return arrived;
  }

  async inspect(connection: MailConnection) {
    await this.contact(connection);
    return this.state;
  }

  async open<T>(
    connection: MailConnection,
    work: (session: MailSession) => Promise<T>,
  ): Promise<T> {
    await this.contact(connection);
    return work({
      state: this.state,
      list: (afterUid, limit) =>
        Promise.resolve(
          this.emails
            .filter((email) => email.uid > afterUid)
            .slice(0, limit)
            .map(describeEmail),
        ),
      download: async (uid, partId, maxBytes) => {
        await this.beforeDownload?.();
        if (this.downloadFailure) {
          throw new MailProviderError(this.downloadFailure);
        }
        this.downloads += 1;
        const file = this.emails.find((email) => email.uid === uid)?.files[
          Number(partId) - 1
        ];
        return file ? file.content.subarray(0, maxBytes) : null;
      },
    });
  }

  private async contact(connection: MailConnection) {
    this.calls.push(connection);
    await this.during?.();
    if (this.failure) throw new MailProviderError(this.failure);
  }
}

function describeEmail(email: FakeEmail): MailMessage {
  return {
    uid: email.uid,
    messageId:
      email.messageId === undefined ? `<${email.uid}@mail>` : email.messageId,
    sender: email.sender ?? 'billing@vendor.com',
    subject: email.subject ?? 'Invoice',
    receivedAt: new Date(Date.UTC(2026, 11, 1, 0, Number(email.uid))),
    dmarcFailed: email.dmarcFailed ?? false,
    parts: email.files.map((file, index) => ({
      partId: String(index + 1),
      fileName: file.fileName,
      mimeType: file.mimeType ?? 'application/pdf',
      sizeBytes: file.content.length,
      inline: file.inline ?? false,
    })),
  };
}

// IMAP over a verified TLS connection, password sign-in only. Microsoft 365 no longer
// accepts passwords over IMAP; it needs a Graph OAuth provider.
import { Injectable } from '@nestjs/common';
import { ImapFlow, type ImapFlowOptions } from 'imapflow';
import { resolvePublicAddress } from './host-guard';
import { toMailMessage } from './imap-message';
import {
  MailConnection,
  MailFolderState,
  MailProvider,
  MailProviderError,
  MailSession,
} from './mail-provider';

const STEP_TIMEOUT_MS = 15_000;
const TOTAL_TIMEOUT_MS = 30_000;
/** A whole check: up to 25 emails are downloaded and stored in one session. */
const CHECK_TIMEOUT_MS = 5 * 60_000;

export function imapOptions(
  connection: MailConnection,
  address: string,
  socketTimeout = TOTAL_TIMEOUT_MS,
): ImapFlowOptions {
  const implicitTls = connection.security === 'TLS';
  return {
    host: address,
    // The certificate is checked against the name the user typed, not the address.
    servername: address === connection.host ? undefined : connection.host,
    port: connection.port,
    secure: implicitTls,
    // Never continue in plain text when the server does not offer STARTTLS.
    doSTARTTLS: implicitTls ? undefined : true,
    auth: { user: connection.emailAddress, pass: connection.password },
    // The library's logger would write the protocol, including the sign-in.
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: STEP_TIMEOUT_MS,
    greetingTimeout: STEP_TIMEOUT_MS,
    socketTimeout,
  };
}

interface ImapFailure {
  authenticationFailed?: boolean;
  mailboxMissing?: boolean;
  tlsFailed?: boolean;
  code?: string;
}

/** Turns a library error into fixed text; the original may quote the server. */
export function describeImapError(error: unknown): MailProviderError {
  if (error instanceof MailProviderError) return error;
  const failure = (error ?? {}) as ImapFailure;
  const code = failure.code ?? '';
  const fail = (message: string) => new MailProviderError(message);

  if (failure.authenticationFailed) {
    return fail(
      'The mail server refused the sign-in. Check the email address and password or app password',
    );
  }
  if (failure.mailboxMissing) return fail('The folder was not found');
  if (/CERT|SELF_SIGNED|ALTNAME|UNABLE_TO_VERIFY/.test(code)) {
    return fail("The mail server's certificate could not be verified");
  }
  if (failure.tlsFailed || /SSL|TLS|ClosedAfterConnect/.test(code)) {
    return fail(
      'A secure connection could not be made. Check the port and security setting',
    );
  }
  if (/TIMEOUT|TIMEDOUT/.test(code)) {
    return fail('The mail server did not answer in time');
  }
  if (/ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ECONNRESET/.test(code)) {
    return fail('The mail server could not be reached on that port');
  }
  return fail('The connection to the mail server failed');
}

@Injectable()
export class ImapProvider implements MailProvider {
  async inspect(connection: MailConnection): Promise<MailFolderState> {
    return this.session(connection, TOTAL_TIMEOUT_MS, (_client, state) =>
      Promise.resolve(state),
    );
  }

  open<T>(
    connection: MailConnection,
    work: (session: MailSession) => Promise<T>,
  ): Promise<T> {
    return this.session(connection, CHECK_TIMEOUT_MS, (client, state) =>
      work(imapSession(client, state)),
    );
  }

  /** Connects and opens the folder; `work` reports its own errors. */
  private async session<T>(
    connection: MailConnection,
    timeoutMs: number,
    work: (client: ImapFlow, state: MailFolderState) => Promise<T>,
  ): Promise<T> {
    const address = await resolvePublicAddress(connection.host);
    const client = new ImapFlow(imapOptions(connection, address, timeoutMs));
    // An unhandled 'error' event would stop the process; the awaited call reports it.
    client.on('error', () => undefined);
    const deadline = setTimeout(() => client.close(), timeoutMs);
    try {
      const state = await mapped(async () => {
        await client.connect();
        const box = await client.mailboxOpen(connection.folder, {
          readOnly: true,
        });
        return {
          uidValidity: BigInt(box.uidValidity),
          uidNext: BigInt(box.uidNext),
        };
      });
      const result = await work(client, state);
      await client.logout().catch(() => undefined);
      return result;
    } finally {
      clearTimeout(deadline);
      client.close();
    }
  }
}

async function mapped<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw describeImapError(error);
  }
}

export function imapSession(
  client: ImapFlow,
  state: MailFolderState,
): MailSession {
  return {
    state,
    list: (afterUid, limit) =>
      mapped(async () => {
        const found = await client.search(
          { uid: `${afterUid + 1n}:*` },
          { uid: true },
        );
        // "N:*" also returns the newest message when nothing is above N.
        const uids = (found || [])
          .filter((uid) => BigInt(uid) > afterUid)
          .sort((a, b) => a - b)
          .slice(0, limit);
        if (uids.length === 0) return [];
        const messages = await client.fetchAll(
          uids,
          {
            uid: true,
            envelope: true,
            bodyStructure: true,
            internalDate: true,
            headers: ['authentication-results'],
          },
          { uid: true },
        );
        return messages.sort((a, b) => a.uid - b.uid).map(toMailMessage);
      }),
    download: (uid, partId, maxBytes) =>
      mapped(async () => {
        const { content } = await client.download(String(uid), partId, {
          uid: true,
          maxBytes,
        });
        if (!content) return null;
        const chunks: Buffer[] = [];
        for await (const chunk of content) chunks.push(chunk as Buffer);
        return Buffer.concat(chunks);
      }),
  };
}

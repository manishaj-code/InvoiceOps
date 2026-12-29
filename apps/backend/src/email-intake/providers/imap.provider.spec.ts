// The adapter's own mapping only: no server is contacted.
import { describeImapError, imapOptions } from './imap.provider';
import { MailConnection } from './mail-provider';

const connection: MailConnection = {
  host: 'imap.example.com',
  port: 993,
  security: 'TLS',
  emailAddress: 'invoices@example.com',
  password: 'secret',
  folder: 'INBOX',
};

describe('IMAP adapter', () => {
  it('connects to the checked address and verifies the typed name', () => {
    expect(imapOptions(connection, '8.8.8.8')).toMatchObject({
      host: '8.8.8.8',
      servername: 'imap.example.com',
      secure: true,
      logger: false,
    });
  });

  it('requires STARTTLS rather than falling back to plain text', () => {
    const options = imapOptions(
      { ...connection, port: 143, security: 'STARTTLS' },
      '8.8.8.8',
    );
    expect(options).toMatchObject({ secure: false, doSTARTTLS: true });
  });

  it('never turns certificate checking off', () => {
    expect(imapOptions(connection, '8.8.8.8').tls).toBeUndefined();
  });

  it.each([
    [{ authenticationFailed: true }, 'refused the sign-in'],
    [{ mailboxMissing: true }, 'folder was not found'],
    [{ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' }, 'certificate'],
    [{ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, 'certificate'],
    [{ tlsFailed: true }, 'secure connection'],
    [{ code: 'ClosedAfterConnectText' }, 'Check the port and security'],
    [{ code: 'ETIMEDOUT' }, 'did not answer in time'],
    [{ code: 'ECONNREFUSED' }, 'could not be reached'],
    [{ code: 'SOMETHING' }, 'connection to the mail server failed'],
  ])('describes %j in fixed words', (failure, words) => {
    const error = Object.assign(new Error('server said: a1 LOGIN secret'), {
      ...failure,
    });
    const described = describeImapError(error);
    expect(described.message).toContain(words);
    expect(described.message).not.toContain('secret');
  });
});

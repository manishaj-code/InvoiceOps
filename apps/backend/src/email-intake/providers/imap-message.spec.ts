import type { FetchMessageObject, ImapFlow } from 'imapflow';
import { toMailMessage } from './imap-message';
import { imapSession } from './imap.provider';

const fetched: FetchMessageObject = {
  seq: 1,
  uid: 7,
  internalDate: new Date('2026-12-01T10:00:00Z'),
  envelope: {
    messageId: '<m1@vendor.com>',
    subject: 'Invoice\u0000 42',
    from: [{ address: 'Billing@Vendor.com' }],
  },
  headers: Buffer.from('Authentication-Results: mx; dmarc=fail (p=none)'),
  bodyStructure: {
    type: 'multipart/mixed',
    childNodes: [
      {
        part: '1',
        type: 'multipart/related',
        childNodes: [
          { part: '1.1', type: 'text/html', size: 500 },
          {
            part: '1.2',
            type: 'image/png',
            id: '<logo>',
            disposition: 'inline',
            size: 4000,
          },
        ],
      },
      {
        part: '2',
        type: 'application/pdf',
        disposition: 'attachment',
        dispositionParameters: { filename: 'inv-42.pdf' },
        encoding: 'base64',
        size: 4000,
      },
    ],
  },
};

describe('toMailMessage', () => {
  it('describes the attachments and never the body text', () => {
    const message = toMailMessage(fetched);
    expect(message).toMatchObject({
      uid: 7n,
      messageId: '<m1@vendor.com>',
      sender: 'billing@vendor.com',
      subject: 'Invoice  42',
      dmarcFailed: true,
    });
    expect(message.parts).toEqual([
      expect.objectContaining({ partId: '1.2', inline: true }),
      {
        partId: '2',
        fileName: 'inv-42.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 3000,
        inline: false,
      },
    ]);
  });
});

describe('imapSession.list', () => {
  const state = { uidValidity: 1n, uidNext: 10n };

  it('drops the newest message that "N:*" returns when nothing is new', async () => {
    const fetchAll = jest.fn();
    const client = {
      search: () => Promise.resolve([9]),
      fetchAll,
    } as unknown as ImapFlow;
    await expect(imapSession(client, state).list(9n, 25)).resolves.toEqual([]);
    expect(fetchAll).not.toHaveBeenCalled();
  });

  it('reports a library failure as fixed text', async () => {
    const client = {
      search: () => Promise.reject(new Error('* NO secret server text')),
    } as unknown as ImapFlow;
    await expect(imapSession(client, state).list(1n, 25)).rejects.toThrow(
      'The connection to the mail server failed',
    );
  });
});

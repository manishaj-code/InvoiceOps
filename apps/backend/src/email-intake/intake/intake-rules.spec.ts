import type { MailMessage, MailPart } from '../providers/mail-provider';
import {
  holdReason,
  imageSize,
  MAX_FILES_PER_EMAIL,
  messageKey,
  screenContent,
  screenParts,
} from './intake-rules';

const MB = 1024 * 1024;

const part = (over: Partial<MailPart> = {}): MailPart => ({
  partId: '1',
  fileName: 'invoice.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1000,
  inline: false,
  ...over,
});

function png(width: number, height: number, bytes: number): Buffer {
  const buffer = Buffer.alloc(bytes);
  buffer.writeUInt32BE(0x89504e47, 0);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function jpeg(width: number, height: number): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
    Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08]),
    Buffer.from([height >> 8, height & 0xff, width >> 8, width & 0xff]),
  ]);
}

describe('screenParts', () => {
  it('ignores body images, other types and oversized files with a reason', () => {
    const screened = screenParts(
      [
        part(),
        part({ fileName: 'logo.png', inline: true }),
        part({ fileName: 'terms.docx' }),
        part({ fileName: 'big.pdf', sizeBytes: 11 * MB }),
        part({ fileName: 'scan.jpg', mimeType: 'image/pjpeg' }),
      ],
      10 * MB,
    );
    expect(screened.map((item) => item.ignored !== null)).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
    expect(screened[4].mimeType).toBe('image/jpeg');
  });

  it('takes only so many files from one email', () => {
    const many = Array.from({ length: MAX_FILES_PER_EMAIL + 2 }, () => part());
    const ignored = screenParts(many, MB).filter((item) => item.ignored);
    expect(ignored).toHaveLength(2);
  });
});

describe('screenContent', () => {
  it('reads PNG and JPEG sizes', () => {
    expect(imageSize(png(640, 480, 64))).toEqual({ width: 640, height: 480 });
    expect(imageSize(jpeg(800, 600))).toEqual({ width: 800, height: 600 });
    expect(imageSize(Buffer.from('%PDF-1.7'))).toBeNull();
  });

  it.each([
    ['too few bytes', png(900, 900, 5_000), false],
    ['a narrow side', png(900, 200, 30_000), false],
    ['a page scan', png(900, 1200, 30_000), true],
  ])('treats %s accordingly', (_name, buffer, accepted) => {
    const check = screenContent('scan.png', 'image/png', buffer, MB);
    expect(check.ok).toBe(accepted);
  });

  it('applies the manual upload checks', () => {
    const scripted = Buffer.from('%PDF-1.7 /JavaScript (x)');
    const check = screenContent('a.pdf', 'application/pdf', scripted, MB);
    expect(check.ok).toBe(false);
  });
});

describe('holdReason', () => {
  const allowed = ['ap@acme.com', '@trusted.in'];

  it.each([
    ['ap@acme.com', false, null],
    ['anyone@trusted.in', false, null],
    ['other@acme.com', false, 'The sender is not on the allowed list'],
    ['x@eviltrusted.in', false, 'The sender is not on the allowed list'],
    ['', false, 'The sender is not on the allowed list'],
    ['ap@acme.com', true, "The sender's domain check (DMARC) failed"],
  ])('%s (dmarc failed: %s)', (sender, dmarc, expected) => {
    expect(holdReason(sender, dmarc, allowed)).toBe(expected);
  });

  it('holds everything when the list is empty', () => {
    expect(holdReason('ap@acme.com', false, [])).not.toBeNull();
  });
});

describe('messageKey', () => {
  const message: MailMessage = {
    uid: 1n,
    messageId: '<a@b>',
    sender: 'ap@acme.com',
    subject: 'Invoice',
    receivedAt: new Date('2026-12-01T00:00:00Z'),
    dmarcFailed: false,
    parts: [part()],
  };

  it('follows the Message-ID, else the headers and sizes', () => {
    expect(messageKey({ ...message, uid: 9n, subject: 'Re' })).toBe(
      messageKey(message),
    );
    const bare = { ...message, messageId: null };
    expect(messageKey({ ...bare, uid: 9n })).toBe(messageKey(bare));
    expect(messageKey({ ...bare, parts: [part({ sizeBytes: 2 })] })).not.toBe(
      messageKey(bare),
    );
  });
});

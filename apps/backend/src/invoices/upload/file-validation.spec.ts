import { checkUpload, sanitizeFileName } from './file-validation';

const MAX = 1024;
const pdf = (body = 'x') => Buffer.from(`%PDF-1.7\n${body}`);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

const check = (
  originalName: string,
  declaredMimeType: string,
  buffer: Buffer,
  size = buffer.length,
) => checkUpload({ originalName, declaredMimeType, buffer, size }, MAX);

describe('checkUpload', () => {
  it.each([
    ['a.pdf', 'application/pdf', pdf()],
    ['a.PDF', 'application/octet-stream', pdf()],
    ['a.png', 'image/png', PNG],
    ['a.jpg', 'image/jpeg', JPEG],
    ['a.jpeg', 'image/jpeg', JPEG],
  ])('accepts %s', (name, mime, buffer) => {
    expect(check(name, mime, buffer)).toMatchObject({ ok: true });
  });

  it.each([
    ['empty file', 'a.pdf', 'application/pdf', Buffer.alloc(0), 'empty'],
    ['bad magic', 'a.pdf', 'application/pdf', PNG, 'content'],
    ['wrong extension', 'a.exe', 'application/pdf', pdf(), 'Only PDF'],
    ['no extension', 'invoice', 'application/pdf', pdf(), 'Only PDF'],
    ['wrong declared type', 'a.pdf', 'text/html', pdf(), 'declared'],
    [
      'encrypted PDF',
      'a.pdf',
      'application/pdf',
      pdf('trailer << /Encrypt 5 0 R >>'),
      'Encrypted',
    ],
    [
      'scripted PDF',
      'a.pdf',
      'application/pdf',
      pdf('<< /S /JavaScript /JS (app.alert(1)) >>'),
      'JavaScript',
    ],
  ])('rejects a %s', (_label, name, mime, buffer, message) => {
    const result = check(name, mime, buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(message);
  });

  it.each([
    ['a Windows executable', Buffer.from('MZ\u0090\u0000\u0003')],
    ['a ZIP archive', Buffer.from('PK\u0003\u0004')],
    ['a PDF header that is not first', Buffer.from('MZ %PDF-1.7')],
  ])('TC-SEC-06 rejects %s renamed to .pdf', (_label, buffer) => {
    const result = check('invoice.pdf', 'application/pdf', buffer);
    expect(result).toMatchObject({ ok: false, code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('rejects an oversize file by its reported size', () => {
    const result = check('a.pdf', 'application/pdf', Buffer.alloc(0), MAX + 1);
    expect(result).toMatchObject({ ok: false, code: 'PAYLOAD_TOO_LARGE' });
  });
});

describe('sanitizeFileName', () => {
  it('removes paths, control characters and leading dots', () => {
    expect(sanitizeFileName('..\\..\\etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('.hidden\u0000<in>.pdf')).toBe('hiddenin.pdf');
    expect(sanitizeFileName('///')).toBe('document');
  });

  it('shortens long names and keeps the extension', () => {
    const name = sanitizeFileName(`${'a'.repeat(300)}.pdf`);
    expect(name).toHaveLength(200);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});

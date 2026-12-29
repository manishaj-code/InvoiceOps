// Upload checks (docs/20): size, extension, declared type and magic bytes must
// all agree; PDFs that are encrypted or carry JavaScript are refused.
import type { ErrorCode } from '../../common/exceptions/error-codes';

export interface UploadCandidate {
  originalName: string;
  declaredMimeType: string;
  size: number;
  /** Empty when the file exceeded the size limit and was discarded. */
  buffer: Buffer;
}

export type FileCheck =
  | { ok: true; fileName: string; mimeType: string }
  | { ok: false; fileName: string; code: ErrorCode; message: string };

const MAX_FILE_NAME = 200;
const GENERIC_MIME = 'application/octet-stream';

const TYPES = [
  {
    mimeType: 'application/pdf',
    extensions: ['pdf'],
    magic: Buffer.from('%PDF-'),
  },
  {
    mimeType: 'image/jpeg',
    extensions: ['jpg', 'jpeg'],
    magic: Buffer.from([0xff, 0xd8, 0xff]),
  },
  {
    mimeType: 'image/png',
    extensions: ['png'],
    magic: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  },
];

const ENCRYPTED_PDF = /\/Encrypt(?=[\s<\d/])/;
const SCRIPTED_PDF = /\/(JavaScript|JS)(?=[\s<[(/>])/;

/** Display name only; it is never used to build a storage path. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const clean = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/^\.+/, '')
    .trim();
  if (clean.length <= MAX_FILE_NAME) return clean || 'document';
  const dot = clean.lastIndexOf('.');
  const extension = dot > 0 ? clean.slice(dot) : '';
  return clean.slice(0, MAX_FILE_NAME - extension.length) + extension;
}

export function checkUpload(
  file: UploadCandidate,
  maxBytes: number,
): FileCheck {
  const fileName = sanitizeFileName(file.originalName);
  const reject = (code: ErrorCode, message: string): FileCheck => ({
    ok: false,
    fileName,
    code,
    message,
  });

  if (file.size === 0) return reject('VALIDATION_FAILED', 'The file is empty');
  if (file.size > maxBytes) {
    const limit = Math.floor(maxBytes / (1024 * 1024));
    return reject('PAYLOAD_TOO_LARGE', `The file is larger than ${limit} MB`);
  }

  const extension = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  const type = TYPES.find((t) => t.extensions.includes(extension));
  if (!type) {
    return reject(
      'UNSUPPORTED_MEDIA_TYPE',
      'Only PDF, JPG, JPEG and PNG files are accepted',
    );
  }
  if (!file.buffer.subarray(0, type.magic.length).equals(type.magic)) {
    return reject(
      'UNSUPPORTED_MEDIA_TYPE',
      'The file content does not match its extension',
    );
  }
  if (![type.mimeType, GENERIC_MIME].includes(file.declaredMimeType)) {
    return reject(
      'UNSUPPORTED_MEDIA_TYPE',
      'The declared content type does not match the file',
    );
  }
  if (type.mimeType === 'application/pdf') {
    const text = file.buffer.toString('latin1');
    if (ENCRYPTED_PDF.test(text)) {
      return reject(
        'UNSUPPORTED_MEDIA_TYPE',
        'Encrypted PDFs are not accepted',
      );
    }
    if (SCRIPTED_PDF.test(text)) {
      return reject(
        'UNSUPPORTED_MEDIA_TYPE',
        'PDFs containing JavaScript are not accepted',
      );
    }
  }
  return { ok: true, fileName, mimeType: type.mimeType };
}

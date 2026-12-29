// What intake takes from an email and who it trusts. Pure.
import { createHash } from 'node:crypto';
import {
  checkUpload,
  FileCheck,
  sanitizeFileName,
} from '../../invoices/upload/file-validation';
import type { MailMessage, MailPart } from '../providers/mail-provider';

export const MAX_FILES_PER_EMAIL = 20;
export const MIN_IMAGE_BYTES = 20 * 1024;
export const MIN_IMAGE_SIDE = 300;

const ACCEPTED_NAME = /\.(pdf|jpe?g|png)$/i;
/** Names some mail programs use for the accepted types. */
const MIME_ALIASES: Record<string, string> = {
  'application/x-pdf': 'application/pdf',
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
};

export interface ScreenedPart extends MailPart {
  /** Set when the part is not going to be downloaded. */
  ignored: string | null;
}

/** Decides from the description alone what is worth downloading. */
export function screenParts(
  parts: MailPart[],
  maxBytes: number,
): ScreenedPart[] {
  let taken = 0;
  return parts.map((part) => {
    const fileName = sanitizeFileName(part.fileName);
    const mimeType = MIME_ALIASES[part.mimeType] ?? part.mimeType;
    let ignored: string | null = null;
    if (part.inline) ignored = 'An image used in the email body';
    else if (!ACCEPTED_NAME.test(fileName)) {
      ignored = 'Only PDF, JPG, JPEG and PNG files are accepted';
    } else if (part.sizeBytes > maxBytes * 1.02) {
      // The size is estimated from the encoded length; the content is checked again.
      const limit = Math.floor(maxBytes / (1024 * 1024));
      ignored = `The file is larger than ${limit} MB`;
    } else if (taken >= MAX_FILES_PER_EMAIL) {
      ignored = `Only ${MAX_FILES_PER_EMAIL} files are taken from one email`;
    } else taken += 1;
    return { ...part, fileName, mimeType, ignored };
  });
}

/** Width and height of a PNG or JPEG, or null when they cannot be read. */
export function imageSize(
  buffer: Buffer,
): { width: number; height: number } | null {
  if (buffer.length >= 24 && buffer.readUInt32BE(0) === 0x89504e47) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (buffer.length < 4 || buffer.readUInt16BE(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 9 <= buffer.length && buffer[at] === 0xff) {
    const marker = buffer[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Start-of-frame markers carry the size; C4, C8 and CC are not frames.
    const frame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (frame) {
      return {
        height: buffer.readUInt16BE(at + 5),
        width: buffer.readUInt16BE(at + 7),
      };
    }
    at += 2 + buffer.readUInt16BE(at + 2);
  }
  return null;
}

/** The manual upload checks, then the logo rule for images. */
export function screenContent(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  maxBytes: number,
): FileCheck {
  const check = checkUpload(
    {
      originalName: fileName,
      declaredMimeType: mimeType,
      size: buffer.length,
      buffer,
    },
    maxBytes,
  );
  if (!check.ok || check.mimeType === 'application/pdf') return check;
  const size = imageSize(buffer);
  const small =
    buffer.length < MIN_IMAGE_BYTES ||
    (size !== null && Math.min(size.width, size.height) < MIN_IMAGE_SIDE);
  if (!small) return check;
  return {
    ok: false,
    fileName: check.fileName,
    code: 'VALIDATION_FAILED',
    message: 'The image is too small to be an invoice (a logo or signature)',
  };
}

/** Why the email waits for a person, or null when the sender is allowed. */
export function holdReason(
  sender: string,
  dmarcFailed: boolean,
  allowed: readonly string[],
): string | null {
  const domain = sender.slice(sender.lastIndexOf('@'));
  const listed =
    sender.includes('@') &&
    allowed.some((entry) => entry === sender || entry === domain);
  if (!listed) return 'The sender is not on the allowed list';
  if (dmarcFailed) return "The sender's domain check (DMARC) failed";
  return null;
}

/** Identifies an email within an organisation, so it is never imported twice. */
export function messageKey(message: MailMessage): string {
  const identity = message.messageId
    ? ['id', message.messageId]
    : [
        'headers',
        message.sender,
        message.receivedAt.toISOString(),
        message.subject,
        ...message.parts.map((part) => part.sizeBytes),
      ];
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

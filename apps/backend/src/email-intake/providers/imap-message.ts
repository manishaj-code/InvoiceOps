// Turns what IMAP says about a message into the intake's own shape. Pure.
import type { FetchMessageObject, MessageStructureObject } from 'imapflow';
import type { MailMessage, MailPart } from './mail-provider';

const MAX_TEXT = 500;
const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};
const DMARC_FAILED = /\bdmarc\s*=\s*fail\b/i;

/** Header text as stored: no control characters (PostgreSQL refuses NUL). */
function clean(value: string | undefined): string {
  return (
    (value ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .trim()
      .slice(0, MAX_TEXT)
  );
}

function toPart(
  node: MessageStructureObject,
  parentType: string,
): MailPart | null {
  const type = node.type.toLowerCase();
  const disposition = node.disposition?.toLowerCase();
  const name = node.dispositionParameters?.filename ?? node.parameters?.name;
  const isFile =
    Boolean(name) ||
    disposition === 'attachment' ||
    type === 'application/pdf' ||
    type.startsWith('image/');
  if (!isFile) return null;

  const partId = node.part ?? '1';
  const size = node.size ?? 0;
  const extension = EXTENSIONS[type];
  return {
    partId,
    fileName:
      clean(name) || `attachment-${partId}${extension ? `.${extension}` : ''}`,
    mimeType: type,
    sizeBytes:
      node.encoding?.toLowerCase() === 'base64'
        ? Math.floor((size * 3) / 4)
        : size,
    inline:
      Boolean(node.id) &&
      disposition !== 'attachment' &&
      parentType === 'multipart/related' &&
      type.startsWith('image/'),
  };
}

export function mailParts(
  node: MessageStructureObject,
  parentType = '',
): MailPart[] {
  if (node.childNodes?.length) {
    const type = node.type.toLowerCase();
    return node.childNodes.flatMap((child) => mailParts(child, type));
  }
  const part = toPart(node, parentType);
  return part ? [part] : [];
}

export function toMailMessage(fetched: FetchMessageObject): MailMessage {
  const { envelope, bodyStructure, headers } = fetched;
  return {
    uid: BigInt(fetched.uid),
    messageId: clean(envelope?.messageId) || null,
    sender: clean(envelope?.from?.[0]?.address).toLowerCase(),
    subject: clean(envelope?.subject),
    receivedAt: new Date(fetched.internalDate ?? envelope?.date ?? Date.now()),
    dmarcFailed: DMARC_FAILED.test(headers?.toString('latin1') ?? ''),
    parts: bodyStructure ? mailParts(bodyStructure) : [],
  };
}

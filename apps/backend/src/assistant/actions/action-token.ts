// The confirmation token: what a person was shown and agreed to, signed by the server. It is
// stateless (no migration): the signature stops it being changed, the expiry stops it being
// kept, and the state fingerprint stops it acting on a record that has changed since. Pure.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { AppException } from '../../common/exceptions/app.exception';
import { RECON_ACTIONS, type ReconAction } from '../recon/recon.types';
import {
  ASSISTANT_ACTIONS,
  type AssistantAction,
} from '../workflow/invoice-workflow';

const KNOWN: readonly string[] = [...ASSISTANT_ACTIONS, ...RECON_ACTIONS];

export interface ActionClaims {
  organizationId: string;
  userId: string;
  action: AssistantAction | ReconAction;
  /** The records the action is about; which ones depends on the action. */
  invoiceId?: string;
  invoiceIds?: string[];
  statementId?: string;
  transactionId?: string;
  matchId?: string;
  paymentId?: string;
  fingerprint: string;
  /** Seconds since the epoch. */
  expiresAt: number;
  /** Makes a repeated confirmation recognisable; the services store it as the key. */
  nonce: string;
}

/** A key of its own, so a confirmation token can never pass for a sign-in token. */
const keyOf = (secret: string): Buffer =>
  createHmac('sha256', secret).update('assistant-action').digest();

const signatureOf = (body: string, secret: string): Buffer =>
  createHmac('sha256', keyOf(secret)).update(body).digest();

const invalid = () =>
  new AppException(
    'VALIDATION_FAILED',
    'This confirmation is not valid. Ask again to get a new one',
  );

export function signAction(claims: ActionClaims, secret: string): string {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${signatureOf(body, secret).toString('base64url')}`;
}

export function readAction(
  token: string,
  secret: string,
  now: number = Math.floor(Date.now() / 1000),
): ActionClaims {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) throw invalid();
  const given = Buffer.from(signature, 'base64url');
  const expected = signatureOf(body, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw invalid();
  }
  // The signature matched, so this is exactly what the server wrote.
  const claims = JSON.parse(
    Buffer.from(body, 'base64url').toString('utf8'),
  ) as ActionClaims;
  if (!KNOWN.includes(claims.action)) throw invalid();
  if (claims.expiresAt <= now) {
    throw new AppException(
      'CONFLICT',
      'This confirmation has expired. Ask again to see the current values',
    );
  }
  return claims;
}

/** Changes when anything the person was shown, or the gate reads, changes. */
export function fingerprintOf(state: unknown): string {
  return createHash('sha256').update(JSON.stringify(state)).digest('base64url');
}

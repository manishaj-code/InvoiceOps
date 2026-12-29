import {
  fingerprintOf,
  readAction,
  signAction,
  type ActionClaims,
} from './action-token';

const SECRET = 'a-test-secret-of-enough-length';
const claims: ActionClaims = {
  organizationId: 'org',
  userId: 'user',
  action: 'approve',
  invoiceId: 'invoice',
  fingerprint: fingerprintOf([1, '100.00']),
  expiresAt: 2_000,
  nonce: 'n',
};

describe('action token', () => {
  it('returns exactly what was signed', () => {
    expect(readAction(signAction(claims, SECRET), SECRET, 1_000)).toEqual(
      claims,
    );
  });

  it('refuses a token that was changed, signed with another secret or cut', () => {
    const token = signAction(claims, SECRET);
    const [, signature] = token.split('.');
    const forged = `${Buffer.from(
      JSON.stringify({ ...claims, userId: 'other' }),
    ).toString('base64url')}.${signature}`;
    for (const bad of [forged, `${token}.x`, token.split('.')[0], '', 'a.b']) {
      expect(() => readAction(bad, SECRET, 1_000)).toThrow(/not valid/);
    }
    expect(() => readAction(token, `${SECRET}!`, 1_000)).toThrow(/not valid/);
  });

  it('refuses an expired token', () => {
    expect(() => readAction(signAction(claims, SECRET), SECRET, 2_000)).toThrow(
      /expired/,
    );
  });

  it('fingerprints change when the state does', () => {
    expect(fingerprintOf([1, '100.00'])).toBe(claims.fingerprint);
    expect(fingerprintOf([2, '100.00'])).not.toBe(claims.fingerprint);
  });
});

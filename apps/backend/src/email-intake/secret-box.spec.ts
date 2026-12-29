import { randomBytes } from 'node:crypto';
import { decryptSecret, encryptSecret } from './secret-box';

const key = randomBytes(32);

describe('secret box', () => {
  it('round-trips and never repeats a ciphertext', () => {
    const first = encryptSecret('app pass wörd', key, 'org-a');
    const second = encryptSecret('app pass wörd', key, 'org-a');
    expect(first).not.toBe(second);
    expect(first).not.toContain('pass');
    expect(decryptSecret(first, key, 'org-a')).toBe('app pass wörd');
  });

  it('does not open for another organisation or another key', () => {
    const stored = encryptSecret('secret', key, 'org-a');
    expect(() => decryptSecret(stored, key, 'org-b')).toThrow();
    expect(() => decryptSecret(stored, randomBytes(32), 'org-a')).toThrow();
  });

  it('refuses an altered or unrecognised value', () => {
    const [version, iv, tag, data] = encryptSecret('secret', key, 'o').split(
      '.',
    );
    const altered = Buffer.from(data, 'base64');
    altered[0] ^= 1;
    expect(() =>
      decryptSecret(
        [version, iv, tag, altered.toString('base64')].join('.'),
        key,
        'o',
      ),
    ).toThrow();
    // A shortened authentication tag must not be accepted.
    const short = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');
    expect(() =>
      decryptSecret([version, iv, short, data].join('.'), key, 'o'),
    ).toThrow();
    expect(() => decryptSecret('plain text', key, 'o')).toThrow();
  });
});

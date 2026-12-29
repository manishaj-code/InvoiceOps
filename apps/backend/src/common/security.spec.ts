import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Role } from '@prisma/client';
import { parseIdempotencyKey } from './http/idempotency-key';
import { parseSort } from './http/pagination';
import { capabilitiesFor } from './permissions';
import { hashPassword, verifyPassword } from './security/password';

describe('security helpers', () => {
  it('hashes with argon2id and verifies', async () => {
    const hash = await hashPassword('Correct#Horse1');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'Correct#Horse1')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
    expect(await verifyPassword('not-a-hash', 'wrong')).toBe(false);
  });

  it('maps capabilities as docs/21 does', () => {
    expect(capabilitiesFor(Role.ADMIN)).toContain('user.manage');
    const approver = capabilitiesFor(Role.APPROVER);
    expect(approver).toEqual(
      expect.arrayContaining(['invoice.approve', 'invoice.view']),
    );
    for (const denied of ['invoice.upload', 'payment.view', 'recon.manage']) {
      expect(approver).not.toContain(denied);
    }
    expect(capabilitiesFor(Role.ACCOUNTANT)).not.toContain('invoice.approve');
  });

  it('validates idempotency keys', () => {
    expect(parseIdempotencyKey(undefined)).toBeUndefined();
    expect(parseIdempotencyKey('approve-12345678')).toBe('approve-12345678');
    expect(() => parseIdempotencyKey('short')).toThrow();
    expect(() => parseIdempotencyKey('has spaces in it')).toThrow();
  });

  it('allows sorting only by listed fields', () => {
    const fallback = { field: 'name', direction: 'asc' } as const;
    expect(parseSort(undefined, ['name'], fallback)).toBe(fallback);
    expect(parseSort('name:desc', ['name'], fallback).direction).toBe('desc');
    expect(() => parseSort('secret:asc', ['name'], fallback)).toThrow(/name/);
  });

  it('never takes the organization from request data', () => {
    const src = join(__dirname, '..');
    const offenders = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => /(\.controller|\.dto)\.ts$/.test(file))
      .filter((file) => {
        const text = readFileSync(join(src, file), 'utf8');
        return (
          (/\.dto\.ts$/.test(file) && text.includes('organizationId')) ||
          /@(Body|Query|Param|Headers)\(['"](organizationId|orgId)/.test(text)
        );
      });
    expect(offenders).toEqual([]);
  });
});

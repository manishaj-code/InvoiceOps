import { rowFingerprint } from './row-fingerprint';

const row = {
  date: '2026-11-02',
  signedAmount: '-150.00',
  currency: 'USD',
  description: 'ACH Summit Office',
  reference: 'ACH-1',
  accountLabel: 'Operating',
  occurrence: 0,
};

describe('rowFingerprint', () => {
  it('ignores case and spacing differences in the description', () => {
    expect(
      rowFingerprint({ ...row, description: '  ach   SUMMIT office ' }),
    ).toBe(rowFingerprint(row));
  });

  it.each([
    { date: '2026-11-03' },
    { signedAmount: '150.00' },
    { reference: 'ACH-2' },
    { occurrence: 1 },
  ])('differs when %j changes', (change) => {
    expect(rowFingerprint({ ...row, ...change })).not.toBe(rowFingerprint(row));
  });
});

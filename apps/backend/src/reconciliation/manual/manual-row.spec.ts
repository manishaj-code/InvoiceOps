import { AppException } from '../../common/exceptions/app.exception';
import type { UpdateManualTransactionDto } from '../dto/manual-transaction.dto';
import { toManualRow } from './manual-row';

const defaults = { currency: 'INR', accountLabel: 'HDFC' };
const input = (
  patch: Partial<UpdateManualTransactionDto> = {},
): UpdateManualTransactionDto => ({
  txnDate: '2026-12-18',
  direction: 'DEBIT',
  amount: '1250.5',
  description: 'NEFT Indigo',
  reference: 'UTR1',
  ...patch,
});

describe('toManualRow', () => {
  it('stores a debit as a negative signed amount with the money in debit', () => {
    const row = toManualRow(input(), defaults);
    expect(row).toMatchObject({
      txnDate: '2026-12-18',
      signedAmount: '-1250.50',
      debit: '1250.50',
      credit: null,
      currency: 'INR',
    });
  });

  it('stores a credit as a positive signed amount with the money in credit', () => {
    const row = toManualRow(input({ direction: 'CREDIT' }), defaults);
    expect(row).toMatchObject({
      signedAmount: '1250.50',
      debit: null,
      credit: '1250.50',
    });
  });

  it('uses the given currency over the organization default', () => {
    expect(toManualRow(input({ currency: 'USD' }), defaults).currency).toBe(
      'USD',
    );
  });

  it.each([['2026-02-30'], ['2026-13-01'], ['18/12/2026']])(
    'refuses %s as a date',
    (txnDate) => {
      expect(() => toManualRow(input({ txnDate }), defaults)).toThrow(
        AppException,
      );
    },
  );

  it('refuses a zero amount', () => {
    expect(() => toManualRow(input({ amount: '0.00' }), defaults)).toThrow(
      'must not be zero',
    );
  });

  it('gives identical rows the same first fingerprint and distinct later ones', () => {
    const a = toManualRow(input(), defaults);
    const b = toManualRow(input({ description: '  neft   INDIGO ' }), defaults);
    expect(a.fingerprint(0)).toBe(b.fingerprint(0));
    expect(a.fingerprint(1)).not.toBe(a.fingerprint(0));
  });

  it('tells rows of different accounts apart', () => {
    const other = toManualRow(input(), { ...defaults, accountLabel: 'ICICI' });
    expect(other.fingerprint(0)).not.toBe(
      toManualRow(input(), defaults).fingerprint(0),
    );
  });

  it('identifies a row with a bank id by that id alone', () => {
    const a = toManualRow(input({ externalTxnId: 'TX9' }), defaults);
    const b = toManualRow(
      input({ externalTxnId: 'TX9', amount: '5', reference: 'x' }),
      defaults,
    );
    expect(a.fingerprint(0)).toBe(b.fingerprint(3));
    expect(a.externalTxnId).toBe('TX9');
  });
});

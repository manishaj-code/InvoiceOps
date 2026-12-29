import { projectColumns, ProjectedField, projectTaxes } from './projection';

const field = (
  fieldKey: string,
  currentValue: string | null,
): ProjectedField => ({
  fieldKey,
  currentValue,
  rawText: currentValue,
  page: 1,
  bbox: null,
  confidence: null,
});

describe('projection', () => {
  it('projects typed columns and leaves missing ones null', () => {
    const columns = projectColumns([
      field('invoice.number', ' STS/26-27/152 '),
      field('invoice.date', '2026-12-10'),
      field('invoice.currency', 'INR'),
      field('amount.total', '59472.00'),
      field('amount.shipping', '0'),
    ]);
    expect(columns).toMatchObject({
      invoiceNumber: 'STS/26-27/152',
      invoiceNumberNorm: 'STS2627152',
      invoiceDate: new Date('2026-12-10T00:00:00Z'),
      currency: 'INR',
      totalAmount: '59472.00',
      shipping: '0.00',
      discount: null,
      dueDate: null,
    });
  });

  it('refuses values that do not have the column type', () => {
    expect(
      projectColumns([
        field('invoice.date', '2026-02-30'),
        field('invoice.currency', 'rupees'),
        field('amount.total', '12.345'),
      ]),
    ).toMatchObject({
      invoiceDate: null,
      currency: null,
      totalAmount: null,
    });
  });

  it('builds one tax component per kind from its amount and rate', () => {
    expect(
      projectTaxes([
        field('tax.cgst', '4536.00'),
        field('tax.cgst.rate', '9'),
        field('tax.igst.rate', '18'),
      ]),
    ).toEqual([
      expect.objectContaining({ kind: 'CGST', amount: '4536.00', rate: '9' }),
      expect.objectContaining({ kind: 'IGST', amount: null, rate: '18' }),
    ]);
  });

  it('takes the tax total as the amount of a plain "Tax 8%" rate', () => {
    expect(
      projectTaxes([
        field('amount.taxTotal', '160.00'),
        field('tax.other.rate', '8.00'),
      ]),
    ).toEqual([
      expect.objectContaining({
        kind: 'OTHER',
        amount: '160.00',
        rate: '8.00',
      }),
    ]);
  });

  it('does not borrow the tax total when a named component states its own amount', () => {
    expect(
      projectTaxes([
        field('amount.taxTotal', '9072.00'),
        field('tax.cgst', '4536.00'),
        field('tax.other.rate', '2'),
      ]),
    ).toEqual([
      expect.objectContaining({ kind: 'CGST', amount: '4536.00' }),
      expect.objectContaining({ kind: 'OTHER', amount: null, rate: '2' }),
    ]);
  });

  it('makes no tax component from a tax total alone', () => {
    expect(projectTaxes([field('amount.taxTotal', '160.00')])).toEqual([]);
  });
});

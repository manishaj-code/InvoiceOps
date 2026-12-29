import { gstinCheckCharacter } from '../../validation/gstin';
import { vendorDraft } from './vendor-from-fields';

const reader =
  (values: Record<string, string>) =>
  (key: string): string | undefined =>
    values[key];

describe('vendorDraft', () => {
  it('needs a vendor name', () => {
    expect(vendorDraft(reader({}), 'INR')).toBeNull();
    expect(vendorDraft(reader({ 'vendor.name': '   ' }), 'INR')).toBeNull();
  });

  it('copies what the invoice prints and trims it', () => {
    expect(
      vendorDraft(
        reader({
          'vendor.name': ' Acme Traders ',
          'vendor.address': '1 Main St',
          'vendor.phone': '555-0100',
        }),
        'USD',
      ),
    ).toEqual({
      name: 'Acme Traders',
      address: '1 Main St',
      email: null,
      phone: '555-0100',
      gstin: null,
      taxRegNo: null,
      currency: 'USD',
    });
  });

  it('keeps a well formed GSTIN and drops a misread one', () => {
    const read = (gstin: string) =>
      vendorDraft(
        reader({ 'vendor.name': 'Acme', 'vendor.gstin': gstin }),
        null,
      )?.gstin;
    const body = '29AAAAA0000A1Z';
    const valid = `${body}${gstinCheckCharacter(body)}`;
    expect(read(valid.toLowerCase())).toBe(valid);
    expect(read('not a gstin')).toBeNull();
  });

  it('ignores a value that is not a currency code', () => {
    expect(
      vendorDraft(reader({ 'vendor.name': 'Acme' }), '$')?.currency,
    ).toBeNull();
  });
});

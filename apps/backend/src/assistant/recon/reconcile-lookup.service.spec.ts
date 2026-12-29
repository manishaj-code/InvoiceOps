// Two invoices can carry one number (an upload of the same file twice). The request then means
// the one it can apply to; if that does not settle it, the person gets links to choose from.
import type { TenantPrisma } from '../../prisma/tenant-prisma';
import type { InvoicePosition, InvoicePositions } from './invoice-position';
import type { ReconDataService } from './recon-data.service';
import type { ReconcileRequest } from './reconcile-cards.service';
import { ReconcileLookup } from './reconcile-lookup.service';

const position = (id: string, notPayable: string | null): InvoicePosition =>
  ({
    id,
    invoiceNumber: 'INV-1',
    vendorName: 'Acme',
    currency: 'USD',
    total: null,
    approvalStatus: notPayable ? 'DRAFT' : 'APPROVED',
    paymentStatus: 'UNPAID',
    invoiceDate: '2026-12-01',
    notPayable,
  }) as unknown as InvoicePosition;

const request = (selectedInvoiceIds: string[] = []): ReconcileRequest => ({
  user: { organizationId: 'o1', userId: 'u1', role: 'ADMIN' },
  codes: ['INV-1'],
  selectedInvoiceIds,
  transactionIds: [],
  statementId: undefined,
});

function lookup(found: InvoicePosition[]) {
  const db = {
    invoice: {
      findMany: jest.fn().mockResolvedValue(found.map(({ id }) => ({ id }))),
    },
  };
  const positions = {
    load: (_org: string, ids: string[]) =>
      Promise.resolve(found.filter((p) => ids.includes(p.id))),
  };
  return new ReconcileLookup(
    { forOrg: () => db } as unknown as TenantPrisma,
    {} as ReconDataService,
    positions as InvoicePositions,
  );
}

const payable = (invoice: InvoicePosition) => !invoice.notPayable;

describe('ReconcileLookup with a shared invoice number', () => {
  it('takes the only one the request can apply to, and says so', async () => {
    const found = await lookup([
      position('a', null),
      position('b', 'is not approved'),
    ]).invoices(request(), payable);

    if ('ask' in found) throw new Error('expected an invoice');
    expect(found.invoices.map((i) => i.id)).toEqual(['a']);
    expect(found.notes).toEqual([
      expect.objectContaining({
        type: 'text',
        text: expect.stringContaining(
          '2 invoices have the number "INV-1"',
        ) as string,
      }),
    ]);
  });

  it('takes the one just shown when the number is shared', async () => {
    const found = await lookup([
      position('a', null),
      position('b', null),
    ]).invoices(request(['b']), payable);

    if ('ask' in found) throw new Error('expected an invoice');
    expect(found.invoices.map((i) => i.id)).toEqual(['b']);
  });

  it('links each invoice when more than one could be meant', async () => {
    const found = await lookup([
      position('a', null),
      position('b', null),
    ]).invoices(request(), payable);

    if (!('ask' in found)) throw new Error('expected a question');
    expect(found.ask[0]).toMatchObject({
      type: 'text',
      links: [{ to: '/invoices/a' }, { to: '/invoices/b' }],
    });
  });
});

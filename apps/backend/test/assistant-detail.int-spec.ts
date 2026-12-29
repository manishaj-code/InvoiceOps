// Phase 14B: the invoice detail card against records in the database, in both AWS modes. The
// AI service is a fake that reports its mode; this is not a Bedrock test.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { normalizeName } from '../src/common/normalize/identifiers';
import { createTestApp } from './helpers/app';
import { FakeAiService, fakeInterpretation } from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ai = new FakeAiService();

interface Card {
  type: string;
  scope: string;
  aspect: string;
  answer: string;
  text: string;
  invoice: { invoiceId: string; fields: { fieldKey: string }[] };
  approvals: { action: string; by: string | null }[];
  payments: {
    outstanding: string;
    allocations: { paymentNumber: string; amount: string }[];
  } | null;
  matches: { status: string; transactionAmount: string }[] | null;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)(
  'assistant invoice detail with %s',
  (_l, mode, awsLive) => {
    let app: INestApplication<App>;
    let a: TestOrg;
    let b: TestOrg;
    let accountant: string;
    let approver: string;
    let outsider: string;
    let previous: string | undefined;
    let invoiceId: string;

    const post = (token: string, message: string, context?: object) =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', token)
        .send({ message, context });

    const ask = async (
      message: string,
      context?: object,
      token = accountant,
    ): Promise<Card[]> => {
      // Live mode: the model names the intent and the wording still decides the aspect.
      ai.replies.interpret = fakeInterpretation('invoice_detail', {});
      const res = await post(token, message, context).expect(200);
      return dataOf<{ cards: Card[] }>(res).cards;
    };

    beforeAll(async () => {
      previous = process.env.AWS_LIVE;
      process.env.AWS_LIVE = awsLive;
      await ai.start();
      await truncateAll(prisma);
      ({ a, b } = await createTwoOrgs(prisma));
      ai.reset();
      ai.replies.health = { status: 200, body: { mode } };
      app = await createTestApp({ storage: new MemoryStorage() });
      accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
      approver = await loginAs(app, a.users[Role.APPROVER]);
      outsider = await loginAs(app, b.users[Role.ADMIN]);

      const organizationId = a.id;
      const userId = a.users[Role.ADMIN].id;
      const vendor = await prisma.vendor.create({
        data: {
          organizationId,
          name: 'Acme',
          normalizedName: normalizeName('Acme'),
        },
      });
      const invoice = await prisma.invoice.create({
        data: {
          organizationId,
          vendorId: vendor.id,
          processingStatus: 'SUCCEEDED',
          reviewStatus: 'REVIEWED',
          approvalStatus: 'APPROVED',
          paymentStatus: 'PARTIALLY_PAID',
          currency: 'INR',
          invoiceNumber: 'INV-77',
          invoiceNumberNorm: 'INV77',
          subtotal: '100.00',
          taxTotal: '18.00',
          totalAmount: '118.00',
          approvals: {
            create: { organizationId, userId, action: 'APPROVED' },
          },
          fields: {
            create: {
              organizationId,
              fieldKey: 'customer.shipToAddress',
              group: 'Bill To',
              rawText: '12 Dock Road',
              currentValue: '12 Dock Road',
              source: 'MANUAL',
            },
          },
        },
      });
      invoiceId = invoice.id;
      const payment = await prisma.payment.create({
        data: {
          organizationId,
          vendorId: vendor.id,
          paymentNumber: 'PAY-1',
          paymentDate: new Date('2026-01-05T00:00:00Z'),
          amount: '40.00',
          currency: 'INR',
          createdById: userId,
          allocations: {
            create: {
              organizationId,
              invoiceId,
              amount: '40.00',
              createdById: userId,
            },
          },
        },
      });
      const statement = await prisma.bankStatement.create({
        data: {
          organizationId,
          fileName: 'jan.csv',
          importedById: userId,
          importedRows: 1,
          skippedRows: 0,
        },
      });
      await prisma.bankTransaction.create({
        data: {
          organizationId,
          statementId: statement.id,
          rowFingerprint: 'row-1',
          rowNumber: 1,
          txnDate: new Date('2026-01-05T00:00:00Z'),
          debit: '40.00',
          signedAmount: '-40.00',
          currency: 'INR',
          rawRow: {},
          matches: {
            create: {
              organizationId,
              paymentId: payment.id,
              status: 'CONFIRMED',
              matchClass: 'EXACT_MATCH',
              score: '100.00',
              reasons: [],
              matchedAmount: '40.00',
            },
          },
        },
      });
    });

    afterAll(async () => {
      await app.close();
      await ai.stop();
      await prisma.$disconnect();
      if (previous === undefined) delete process.env.AWS_LIVE;
      else process.env.AWS_LIVE = previous;
    });

    it('shows every stored record of a named invoice', async () => {
      const [card] = await ask('What is the GST amount of INV-77?');
      expect(card).toMatchObject({
        type: 'invoice_detail',
        scope: 'organization',
        aspect: 'tax',
        answer: 'The tax on INV-77 is INR 18.00.',
      });
      expect(card.invoice.fields.map((field) => field.fieldKey)).toEqual([
        'customer.shipToAddress',
      ]);
      expect(card.approvals).toMatchObject([{ action: 'APPROVED' }]);
      expect(card.approvals[0].by).not.toBeNull();
      expect(card.payments).toMatchObject({
        outstanding: '78.00',
        allocations: [{ paymentNumber: 'PAY-1', amount: '40.00' }],
      });
      expect(card.matches).toMatchObject([
        { status: 'CONFIRMED', transactionAmount: '40.00' },
      ]);
    });

    it('follows "it" to the invoice just shown', async () => {
      const [card] = await ask('How much is outstanding on it?', {
        selectedInvoiceIds: [invoiceId],
      });
      expect(card.answer).toBe('INR 78.00 is outstanding on INV-77.');
    });

    it('keeps payments and bank rows from an approver', async () => {
      // An approver cannot upload, so the chat itself is closed to that role.
      await post(approver, 'Show invoice INV-77').expect(403);
    });

    it('says so when the number does not exist', async () => {
      const [card] = await ask('Show invoice NOPE-1');
      expect(card.type).toBe('text');
      expect(card.text).toContain('NOPE-1');
    });

    it("never reaches another organization's invoice", async () => {
      const [card] = await ask('Show invoice INV-77', undefined, outsider);
      expect(card.type).toBe('text');
      ai.replies.interpret = fakeInterpretation('invoice_detail', {});
      await post(outsider, 'Who approved it?', {
        selectedInvoiceIds: [invoiceId],
      }).expect(404);
    });

    it('writes no audit row', async () => {
      const before = await prisma.auditLog.count();
      await ask('Show invoice INV-77');
      expect(await prisma.auditLog.count()).toBe(before);
    });
  },
);

// Phase 14A: invoice search and conversation context against records in the database, in both
// AWS modes. The AI service is a fake that reports its mode; this is not a Bedrock test.
import { INestApplication } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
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
  title: string;
  text: string;
  answer: string;
  question: string;
  choices: string[];
  invoices: {
    invoiceId: string;
    invoiceNumber: string | null;
    paymentStatus: string;
  }[];
  search: {
    query: Record<string, string>;
    total: number;
    page: number;
    totals: { currency: string; amount: string; count: number }[];
    notes: string[];
  };
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)(
  'assistant invoice search with %s',
  (_l, mode, awsLive) => {
    let app: INestApplication<App>;
    let a: TestOrg;
    let b: TestOrg;
    let accountant: string;
    let approver: string;
    let outsider: string;
    let previous: string | undefined;
    const ids: Record<string, string> = {};

    const post = (token: string, message: string, context?: object) =>
      request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', token)
        .send({ message, context });

    /** `intent` is what the model would answer; local mode must get there by itself. */
    const ask = async (
      message: string,
      intent: string | null,
      context?: object,
      params: Record<string, string> = {},
    ): Promise<Card[]> => {
      ai.replies.interpret = fakeInterpretation(intent, params);
      const res = await post(accountant, message, context).expect(200);
      return dataOf<{ cards: Card[] }>(res).cards;
    };
    const numbers = (card: Card) =>
      card.invoices.map((invoice) => invoice.invoiceNumber).sort();

    const vendor = (organizationId: string, name: string) =>
      prisma.vendor.create({
        data: { organizationId, name, normalizedName: normalizeName(name) },
      });

    const invoice = async (
      key: string,
      data: Partial<Prisma.InvoiceUncheckedCreateInput>,
      organizationId = a.id,
    ) => {
      const row = await prisma.invoice.create({
        data: {
          organizationId,
          processingStatus: 'SUCCEEDED',
          reviewStatus: 'REVIEWED',
          approvalStatus: 'APPROVED',
          currency: 'USD',
          invoiceNumber: key,
          invoiceNumberNorm: key.replace(/[^A-Z0-9]/g, ''),
          invoiceDate: new Date('2025-01-10T00:00:00Z'),
          createdAt: new Date('2025-01-10T00:00:00Z'),
          ...data,
        },
      });
      ids[key] = row.id;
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

      const acme = (await vendor(a.id, 'Acme Industrial Supplies')).id;
      const globex = (await vendor(a.id, 'Globex')).id;
      await invoice('A-1', { vendorId: acme, totalAmount: '100.10' });
      await invoice('A-2', {
        vendorId: acme,
        totalAmount: '60000.00',
        currency: 'INR',
        paymentStatus: 'PARTIALLY_PAID',
        createdAt: new Date(),
      });
      await invoice('A-REJ', {
        vendorId: acme,
        totalAmount: '5000.00',
        approvalStatus: 'REJECTED',
      });
      await invoice('G-WAIT', {
        vendorId: globex,
        totalAmount: '70.00',
        approvalStatus: 'PENDING',
      });
      for (let index = 1; index <= 9; index += 1) {
        await invoice(`G-${index}`, {
          vendorId: globex,
          totalAmount: '1.00',
          paymentStatus: 'PAID',
        });
      }
      const other = (await vendor(b.id, 'Acme Industrial Supplies')).id;
      await invoice('B-1', { vendorId: other, totalAmount: '999999.00' }, b.id);
    });

    beforeEach(() => {
      ai.calls = [];
    });

    afterAll(async () => {
      await app.close();
      await ai.stop();
      await prisma.$disconnect();
      if (previous === undefined) delete process.env.AWS_LIVE;
      else process.env.AWS_LIVE = previous;
    });

    it.each([
      ['rejected', 'How many invoices are rejected?', ['A-REJ']],
      [
        'pending_approval',
        'How many invoices are pending approval?',
        ['G-WAIT'],
      ],
    ])('counts only the %s invoices', async (status, message, expected) => {
      const [card] = await ask(message, 'kpi_invoice_totals');
      expect(card.search.query).toEqual({ status });
      expect(card.search.total).toBe(expected.length);
      expect(numbers(card)).toEqual(expected);
    });

    it('counts the approved ones across the whole organization only', async () => {
      const [card] = await ask(
        'How many invoices are approved?',
        'kpi_invoice_totals',
      );
      expect(card.search.total).toBe(11);
      expect(card.search.totals).toEqual([
        { currency: 'INR', amount: '60000.00', count: 1 },
        { currency: 'USD', amount: '109.10', count: 10 },
      ]);
    });

    it('shows a vendor’s invoices, not the current upload', async () => {
      const [card] = await ask(
        'Show all invoices from Acme Industrial Supplies.',
        'show_invoices',
        { invoiceIds: [ids['G-1']] },
      );
      expect(card.scope).toBe('organization');
      expect(numbers(card)).toEqual(['A-1', 'A-2', 'A-REJ']);
      // The rejected one is listed and left out of the value.
      expect(card.search.totals).toEqual([
        { currency: 'INR', amount: '60000.00', count: 1 },
        { currency: 'USD', amount: '100.10', count: 1 },
      ]);
      expect(card.search.notes[0]).toContain('1');
    });

    it('shows what was uploaded this month', async () => {
      const [card] = await ask(
        'Show invoices uploaded this month',
        'show_invoices',
      );
      expect(numbers(card)).toEqual(['A-2']);
    });

    it('applies an amount and a currency', async () => {
      const [card] = await ask(
        'Find invoices with an amount greater than ₹50,000',
        null,
      );
      expect(numbers(card)).toEqual(['A-2']);
      const [strict] = await ask('show invoices over 60,000 INR', null);
      expect(strict.search.total).toBe(0);
    });

    it('pages a long result and continues it', async () => {
      const [first] = await ask('Show all invoices', 'show_invoices');
      expect(first.search).toMatchObject({ total: 13, page: 1 });
      expect(first.invoices).toHaveLength(10);
      const [second] = await ask('Show the next page', 'find_invoices', {
        search: first.search.query,
      });
      expect(second.search.page).toBe(2);
      expect(second.invoices).toHaveLength(3);
      const seen = [...first.invoices, ...second.invoices].map(
        (row) => row.invoiceId,
      );
      expect(new Set(seen).size).toBe(13);
    });

    it('follows "it" to the invoice just shown', async () => {
      const [card] = await ask('What is its payment status?', 'show_invoices', {
        selectedInvoiceIds: [ids['A-2']],
      });
      expect(card.type).toBe('invoice_detail');
      expect(card.answer).toContain('A-2 is partly paid.');
    });

    it('asks which one when "it" could be either of two', async () => {
      const cards = await ask('Approve it', 'approve_invoice', {
        selectedInvoiceIds: [ids['A-1'], ids['G-WAIT']],
      });
      expect(cards.map((card) => card.type)).toEqual(['text', 'invoices']);
      expect(cards[0].text).toContain('Which one');
    });

    it('asks which one when two invoices have the same number', async () => {
      const twin = await prisma.invoice.create({
        data: {
          organizationId: a.id,
          processingStatus: 'SUCCEEDED',
          invoiceNumber: 'A-1',
          invoiceNumberNorm: 'A1',
        },
      });
      const cards = await ask('Show invoice A-1', 'show_invoices', undefined, {
        invoice: 'A-1',
      });
      await prisma.invoice.delete({ where: { id: twin.id } });
      expect(cards.map((card) => card.type)).toEqual(['text', 'invoices']);
    });

    it('uses the vendor of the invoice just shown for "the same vendor"', async () => {
      const [card] = await ask(
        'Show all invoices from the same vendor',
        'show_invoices',
        { selectedInvoiceIds: [ids['G-1']] },
      );
      expect(card.search.query).toEqual({ vendor: 'Globex' });
      expect(card.search.total).toBe(10);
    });

    it('asks instead of dropping a filter it cannot apply', async () => {
      const [card] = await ask(
        'How much is outstanding over 500?',
        'kpi_outstanding',
      );
      expect(card.type).toBe('clarification');
    });

    it("never reaches another organization's records", async () => {
      ai.replies.interpret = fakeInterpretation('show_invoices');
      await post(outsider, 'Approve it', {
        selectedInvoiceIds: [ids['A-1']],
      }).expect(404);
      const res = await post(outsider, 'Show all invoices', {
        invoiceIds: [ids['A-1']],
      }).expect(200);
      const [card] = dataOf<{ cards: Card[] }>(res).cards;
      expect(numbers(card)).toEqual(['B-1']);
      await post(approver, 'Show all invoices').expect(403);
    });

    it('rejects a context that is not a supported search, and writes nothing', async () => {
      await post(accountant, 'next page', {
        search: { status: 'deleted' },
      }).expect(400);
      const before = await prisma.auditLog.count();
      await ask('Show all invoices', 'show_invoices');
      expect(await prisma.auditLog.count()).toBe(before);
      expect(ai.callsTo('POST', '/internal/bedrock/interpret')).toHaveLength(
        mode === 'live' ? 1 : 0,
      );
    });
  },
);

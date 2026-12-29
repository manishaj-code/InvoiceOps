// Phase 14H: every example question of the requirement, answered from real records in both
// AWS modes. With AWS off the rules read the question. With AWS on a fake model returns the
// correct reading, so this proves what the backend does with it; it is not a Bedrock test.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { normalizeInvoiceNumber } from '../src/common/normalize/identifiers';
import { EXAMPLE_QUESTIONS } from './fixtures/assistant-questions';
import type {
  ExampleQuestion,
  QuestionContext,
} from './fixtures/assistant-questions';
import { createTestApp } from './helpers/app';
import { FakeAiService, fakeInterpretation } from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { makeInvoice, makeVendor } from './helpers/payables';
import { csv, reconciliationApi } from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ai = new FakeAiService();

interface Reply {
  cards: { type: string }[];
  intent: string | null;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)(
  'assistant example questions with %s',
  (_l, mode, flag) => {
    let app: INestApplication<App>;
    let a: TestOrg;
    let accountant: string;
    let previous: string | undefined;
    let contexts: Record<QuestionContext, object>;

    const api = reconciliationApi(
      () => app,
      () => accountant,
    );
    const post = (path: string, body: object) =>
      request(app.getHttpServer())
        .post(`/api/assistant/${path}`)
        .set('Authorization', accountant)
        .send(body);

    async function seed() {
      const acme = await makeVendor(prisma, a.id, 'Acme Industrial Supplies');
      const invoice = (
        number: string,
        total: string,
        extra: Parameters<typeof makeInvoice>[3] = {},
      ) =>
        makeInvoice(prisma, a.id, total, {
          vendorId: acme.id,
          currency: 'INR',
          invoiceNumber: number,
          invoiceNumberNorm: normalizeInvoiceNumber(number),
          invoiceDate: daysAgo(1),
          ...extra,
        });
      const approved = await invoice('INV-0432', '124500.00', {
        taxTotal: '18991.53',
        dueDate: daysAgo(1),
      });
      await prisma.approval.create({
        data: {
          organizationId: a.id,
          invoiceId: approved.id,
          action: 'APPROVED',
          userId: a.users[Role.APPROVER].id,
        },
      });
      await invoice('INV-0433', '900.00', {
        approvalStatus: 'PENDING',
        submittedById: a.users[Role.ACCOUNTANT].id,
      });
      await invoice('INV-0434', '700.00', { approvalStatus: 'REJECTED' });
      // Unpaid and in another currency, so one open bank row has an invoice that fits it.
      await invoice('INV-0435', '640.00', { currency: 'USD' });

      const statement = await api.imported(
        csv(
          `${isoDay(daysAgo(1))},Payment INV-0432 Acme,REF-Q1,50000.00,,INR`,
          `${isoDay(daysAgo(1))},Office rent,REF-Q2,900.00,,INR`,
          `${isoDay(daysAgo(1))},Courier charge,REF-Q1,900.00,,INR`,
          `${isoDay(daysAgo(1))},Wire to Acme INV-0435,REF-Q1,640.00,,USD`,
        ),
      );
      const row = await prisma.bankTransaction.findFirstOrThrow({
        where: {
          statementId: statement.id,
          description: { contains: 'INV-0432' },
        },
      });

      // A real part payment through the confirmed action, so allocations and history exist.
      const proposed = await post('actions/propose', {
        action: 'record_payment',
        statementId: statement.id,
        transactionId: row.id,
        invoiceId: approved.id,
      }).expect(200);
      await post('actions/confirm', {
        token: dataOf<{ token: string }>(proposed).token,
      }).expect(200);

      // The part-paid row is matched already; "find the invoice" needs an open one.
      const open = await prisma.bankTransaction.findFirstOrThrow({
        where: {
          statementId: statement.id,
          description: { contains: 'INV-0435' },
        },
      });
      contexts = {
        none: {},
        invoice: { selectedInvoiceIds: [approved.id] },
        row: {
          statementId: statement.id,
          selectedTransactionIds: [open.id],
        },
        statement: { statementId: statement.id },
      };
    }

    beforeAll(async () => {
      previous = process.env.AWS_LIVE;
      process.env.AWS_LIVE = flag;
      await ai.start();
      await truncateAll(prisma);
      ({ a } = await createTwoOrgs(prisma));
      ai.reset();
      ai.replies.health = { status: 200, body: { mode } };
      app = await createTestApp({ storage: new MemoryStorage() });
      accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
      await seed();
    }, 420_000);

    afterAll(async () => {
      await app?.close();
      await ai.stop();
      await prisma.$disconnect();
      if (previous === undefined) delete process.env.AWS_LIVE;
      else process.env.AWS_LIVE = previous;
    });

    it('covers at least the 54 questions of the audit, each once', () => {
      const asked = EXAMPLE_QUESTIONS.map((example) => example.question);
      expect(asked.length).toBeGreaterThanOrEqual(54);
      expect(new Set(asked).size).toBe(asked.length);
    });

    it.each(EXAMPLE_QUESTIONS.map((e) => [e.section, e.question, e] as const))(
      'section %i: %s',
      async (_section, question, example: ExampleQuestion) => {
        ai.replies.interpret = fakeInterpretation(
          example.intent,
          example.params ?? {},
        );
        const res = await post('chat', {
          message: question,
          context: contexts[example.context],
        }).expect(200);
        const { intent, cards } = dataOf<Reply>(res);

        expect({ intent, card: cards[0]?.type }).toEqual({
          intent: example.intent,
          card: example.card,
        });
        if (example.says) {
          expect(JSON.stringify(cards)).toContain(example.says);
        }
      },
    );

    it('asking all of them wrote nothing', async () => {
      // The one payment is the seeded part payment.
      expect(
        await prisma.payment.count({ where: { organizationId: a.id } }),
      ).toBe(1);
      expect(
        await prisma.approval.count({ where: { organizationId: a.id } }),
      ).toBe(1);
    });
  },
);

// Phase 13B: invoice cards in the chat and the confirmed submit and approve actions, in both
// AWS modes. The AI service is a fake that reports its mode; this is not a Bedrock test.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { normalizeInvoiceNumber } from '../src/common/normalize/identifiers';
import { createTestApp } from './helpers/app';
import { FakeAiService, fakeInterpretation } from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { makeVendor } from './helpers/payables';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ai = new FakeAiService();

interface Card {
  type: string;
  [key: string]: unknown;
}
interface Confirmation extends Card {
  token: string;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;
const codeOf = (res: { body: unknown }) =>
  (res.body as { error?: { code: string } }).error?.code;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)('assistant actions with %s', (_label, aiMode, awsLive) => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let admin: string;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let vendorId: string;
  let previous: string | undefined;
  let sequence = 0;

  const post = (path: string, token: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api/assistant/${path}`)
      .set('Authorization', token)
      .send(body);
  const propose = (token: string, action: string, invoiceId: string) =>
    post('actions/propose', token, { action, invoiceId });
  const confirm = (token: string, confirmation: string) =>
    post('actions/confirm', token, { token: confirmation });
  const tokenFor = async (who: string, action: string, id: string) =>
    dataOf<Confirmation>(await propose(who, action, id).expect(200)).token;

  /** Asks the chat; in live mode the fake model answers with `intent`. */
  const chat = async (
    who: string,
    message: string,
    intent: string,
    params: Record<string, string> = {},
    invoiceIds: string[] = [],
  ) => {
    ai.replies.interpret = fakeInterpretation(intent, params);
    const res = await post('chat', who, {
      message,
      context: { invoiceIds },
    }).expect(200);
    return dataOf<{ cards: Card[] }>(res).cards;
  };

  async function invoice(
    extra: {
      reviewStatus?: 'REVIEWED' | 'NEEDS_REVIEW';
      validation?: 'VALID' | 'INVALID';
      submittedById?: string;
    } = {},
  ) {
    sequence += 1;
    const number = `AS-${sequence}`;
    const total = `${500 + sequence}.00`;
    const date = `2026-01-${String(sequence).padStart(2, '0')}`;
    const { id } = await prisma.invoice.create({
      data: {
        organizationId: a.id,
        vendorId,
        processingStatus: 'SUCCEEDED',
        reviewStatus: extra.reviewStatus ?? 'NEEDS_REVIEW',
        submittedById: extra.submittedById,
        invoiceNumber: number,
        invoiceNumberNorm: normalizeInvoiceNumber(number),
        invoiceDate: new Date(`${date}T00:00:00Z`),
        currency: 'USD',
        subtotal: total,
        totalAmount: total,
      },
    });
    await prisma.invoiceField.createMany({
      data: [
        ['invoice.number', number],
        ['invoice.date', date],
        ['vendor.name', 'Acme'],
        ['invoice.currency', 'USD'],
        ['amount.subtotal', total],
        ['amount.total', total],
      ].map(([fieldKey, currentValue]) => ({
        organizationId: a.id,
        invoiceId: id,
        fieldKey,
        currentValue,
        group: 'Invoice',
        source: 'MANUAL' as const,
      })),
    });
    await prisma.invoiceValidation.create({
      data: {
        organizationId: a.id,
        invoiceId: id,
        status: extra.validation ?? 'VALID',
        results: [],
      },
    });
    return { id, number };
  }

  const approvals = (invoiceId: string) =>
    prisma.approval.findMany({ where: { invoiceId } });
  const state = (id: string) =>
    prisma.invoice.findUniqueOrThrow({
      where: { id },
      select: { reviewStatus: true, approvalStatus: true, version: true },
    });

  beforeAll(async () => {
    previous = process.env.AWS_LIVE;
    process.env.AWS_LIVE = awsLive;
    await ai.start();
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    ai.reset();
    ai.replies.health = { status: 200, body: { mode: aiMode } };
    app = await createTestApp({ storage: new MemoryStorage() });
    admin = await loginAs(app, a.users[Role.ADMIN]);
    accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approver = await loginAs(app, a.users[Role.APPROVER]);
    outsider = await loginAs(app, b.users[Role.ADMIN]);
    vendorId = (await makeVendor(prisma, a.id, 'Acme')).id;
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  it('submits once: proposing writes nothing and a second confirmation changes nothing', async () => {
    const { id, number } = await invoice();
    const audits = await prisma.auditLog.count({ where: { entityId: id } });
    const card = dataOf<Confirmation>(
      await propose(accountant, 'submit', id).expect(200),
    );
    expect(card).toMatchObject({ action: 'submit', invoiceNumber: number });
    expect(await approvals(id)).toHaveLength(0);
    expect(await prisma.auditLog.count({ where: { entityId: id } })).toBe(
      audits,
    );

    const first = await confirm(accountant, card.token).expect(200);
    expect(dataOf<{ alreadyDone: boolean }>(first).alreadyDone).toBe(false);
    const again = await confirm(accountant, card.token).expect(200);
    expect(dataOf<{ alreadyDone: boolean }>(again).alreadyDone).toBe(true);

    expect(await approvals(id)).toMatchObject([{ action: 'SUBMITTED' }]);
    expect(
      await prisma.auditLog.count({
        where: { entityId: id, action: 'invoice.submitted' },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.findMany({
        where: { entityId: id, action: 'assistant.action' },
        select: { actorId: true, entityType: true },
      }),
    ).toEqual([
      { actorId: a.users[Role.ACCOUNTANT].id, entityType: 'Invoice' },
    ]);
    expect(await state(id)).toMatchObject({
      reviewStatus: 'REVIEWED',
      approvalStatus: 'PENDING',
    });
  });

  it('approves once when two confirmations arrive together', async () => {
    const { id } = await invoice({
      reviewStatus: 'REVIEWED',
      submittedById: a.users[Role.ACCOUNTANT].id,
    });
    const token = await tokenFor(admin, 'approve', id);
    const both = await Promise.all([
      confirm(admin, token),
      confirm(admin, token),
    ]);

    expect(both.map((res) => res.status)).toEqual([200, 200]);
    expect(await approvals(id)).toMatchObject([{ action: 'APPROVED' }]);
    expect((await state(id)).approvalStatus).toBe('APPROVED');
  });

  it('never lets an administrator approve their own submission', async () => {
    const { id, number } = await invoice();
    await confirm(admin, await tokenFor(admin, 'submit', id)).expect(200);

    const refused = await propose(admin, 'approve', id);
    expect(refused.status).toBe(422);
    expect(codeOf(refused)).toBe('SEGREGATION_OF_DUTIES');

    const cards = await chat(admin, `approve ${number}`, 'approve_invoice', {
      invoice: number,
    });
    expect(cards.map((card) => card.type)).toEqual(['text', 'invoices']);
    expect((await state(id)).approvalStatus).toBe('PENDING');
  });

  it('keeps each action to its role', async () => {
    const { id } = await invoice({ reviewStatus: 'REVIEWED' });
    await propose(accountant, 'approve', id).expect(403);
    await propose(approver, 'submit', id).expect(403);
    await confirm(approver, 'a.b').expect(403);
  });

  it('refuses both actions while validation blocks the invoice', async () => {
    const { id } = await invoice({ validation: 'INVALID' });
    for (const action of ['submit', 'approve']) {
      const res = await propose(admin, action, id);
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    const res = await propose(accountant, 'submit', id);
    expect(codeOf(res)).toBe('VALIDATION_BLOCKS_APPROVAL');
  });

  it('refuses a confirmation after the invoice changed', async () => {
    const { id } = await invoice();
    const token = await tokenFor(accountant, 'submit', id);
    await prisma.invoice.update({
      where: { id },
      data: { totalAmount: '999.00', version: { increment: 1 } },
    });

    const res = await confirm(accountant, token);
    expect(res.status).toBe(409);
    expect(await approvals(id)).toHaveLength(0);
    expect((await state(id)).reviewStatus).toBe('NEEDS_REVIEW');
  });

  it('refuses a token that is not the caller’s own, or was altered', async () => {
    const { id } = await invoice();
    const token = await tokenFor(accountant, 'submit', id);
    await confirm(admin, token).expect(403);
    await confirm(outsider, token).expect(403);
    await confirm(accountant, `${token}x`).expect(400);
    await propose(outsider, 'submit', id).expect(404);
    expect(await approvals(id)).toHaveLength(0);
  });

  it('shows invoice cards with the reason and what may be done', async () => {
    const one = await invoice({ validation: 'INVALID' });
    const two = await invoice();
    const ids = [one.id, two.id];

    const [list] = await chat(
      accountant,
      'Show my invoices',
      'show_invoices',
      {},
      ids,
    );
    expect(list).toMatchObject({
      type: 'invoices',
      scope: 'current_upload',
      invoices: [
        { invoiceId: one.id, workflow: { submit: { allowed: false } } },
        { invoiceId: two.id, workflow: { submit: { allowed: true } } },
      ],
    });

    const [, choose] = await chat(
      accountant,
      'Submit an invoice for approval',
      'submit_invoice',
      {},
      ids,
    );
    expect(choose.type).toBe('invoices');
    expect(await approvals(two.id)).toHaveLength(0);
  });

  it('answers a named invoice with a confirmation card and writes nothing', async () => {
    const { id, number } = await invoice();
    const [card] = await chat(
      accountant,
      `submit ${number} for approval`,
      'submit_invoice',
      { invoice: number },
    );
    expect(card).toMatchObject({
      type: 'confirmation',
      action: 'submit',
      invoiceId: id,
    });
    expect(await approvals(id)).toHaveLength(0);
    await confirm(accountant, (card as Confirmation).token).expect(200);
    expect(await approvals(id)).toHaveLength(1);
  });

  it('compares a possible duplicate with its reasons', async () => {
    const original = await invoice();
    const copy = await invoice();
    await prisma.duplicateDetection.create({
      data: {
        organizationId: a.id,
        invoiceId: copy.id,
        matchedInvoiceId: original.id,
        kind: 'POTENTIAL',
        score: '0.8',
        reasons: [{ signal: 'SAME_VENDOR', detail: 'Same vendor', weight: 1 }],
      },
    });

    const [card] = await chat(
      accountant,
      'Are there any duplicates?',
      'show_duplicates',
      {},
      [copy.id],
    );
    expect(card).toMatchObject({
      type: 'duplicates',
      comparisons: [
        {
          subject: { invoiceId: copy.id },
          matches: [
            {
              reasons: ['Same vendor'],
              matched: { invoiceId: original.id },
            },
          ],
        },
      ],
    });
  });

  it('finds nothing of another organization by its number', async () => {
    const { number } = await invoice();
    const cards = await chat(
      outsider,
      `open invoice ${number}`,
      'show_invoices',
      { invoice: number },
    );
    expect(cards).toEqual([
      {
        type: 'text',
        tone: 'info',
        text: `I found no invoice "${number}" in your organization.`,
      },
    ]);
    expect(b.id).not.toBe(a.id);
  });
});

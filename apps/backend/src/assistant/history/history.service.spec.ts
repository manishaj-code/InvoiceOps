import type { AuthUser } from '../../common/auth/auth-user';
import type { ChatReply } from '../chat/chat.service';
import { HistoryService } from './history.service';

const user = { userId: 'u1', organizationId: 'o1', role: 'ADMIN' } as AuthUser;
const reply = {
  cards: [{ type: 'text', text: 'hi' }],
  intent: null,
  interpreter: { kind: 'groq', notice: null },
} as unknown as ChatReply;

const row = (id: string, at: string) => ({
  id,
  question: `q${id}`,
  cards: [],
  interpreter: 'rules',
  createdAt: new Date(at),
});

function build(overrides: Record<string, jest.Mock> = {}) {
  const prisma = {
    assistantChatEntry: {
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      ...overrides,
    },
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  return {
    prisma,
    audit,
    service: new HistoryService(prisma as never, audit as never),
  };
}

describe('HistoryService', () => {
  it('saves the question with the organization and user from the token', async () => {
    const { prisma, service } = build();
    await service.record(user, 'Who are the top vendors?', reply);
    expect(prisma.assistantChatEntry.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'o1',
        userId: 'u1',
        question: 'Who are the top vendors?',
        cards: reply.cards,
        interpreter: 'groq',
      },
    });
  });

  it('does not fail the answer when saving fails', async () => {
    const { service } = build({
      create: jest.fn().mockRejectedValue(new Error('db down')),
    });
    await expect(service.record(user, 'q', reply)).resolves.toBeUndefined();
  });

  it('lists only this user in this organization, newest first', async () => {
    const { prisma, service } = build();
    await service.list(user, 10);
    expect(prisma.assistantChatEntry.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'o1', userId: 'u1' },
      orderBy: { createdAt: 'desc' },
      take: 11,
    });
  });

  it('pages: returns a cursor when there is more, and null at the end', async () => {
    const rows = [
      row('3', '2026-12-24T10:00:00Z'),
      row('2', '2026-12-23T10:00:00Z'),
      row('1', '2026-12-22T10:00:00Z'),
    ];
    const more = build({ findMany: jest.fn().mockResolvedValue(rows) });
    const first = await more.service.list(user, 2);
    expect(first.entries.map((e) => e.id)).toEqual(['3', '2']);
    expect(first.nextBefore).toBe('2026-12-23T10:00:00.000Z');

    const last = build({
      findMany: jest.fn().mockResolvedValue(rows.slice(0, 2)),
    });
    expect((await last.service.list(user, 2)).nextBefore).toBeNull();
  });

  it('reads only entries older than the cursor', async () => {
    const { prisma, service } = build();
    const before = new Date('2026-12-23T00:00:00Z');
    await service.list(user, 5, before);
    expect(prisma.assistantChatEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'o1',
          userId: 'u1',
          createdAt: { lt: before },
        },
      }),
    );
  });

  it('clears only the caller own entries and writes an audit row in the same transaction', async () => {
    const tx = {
      assistantChatEntry: {
        deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
    };
    const { prisma, audit, service } = build();
    (prisma as unknown as { $transaction: jest.Mock }).$transaction = jest.fn(
      (run: (client: unknown) => unknown) => run(tx),
    );
    const result = await service.clear(user, {
      requestId: 'r1',
      ip: '::1',
    });
    expect(result).toEqual({ deleted: 3 });
    expect(tx.assistantChatEntry.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: 'o1', userId: 'u1' },
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'o1',
        actorId: 'u1',
        action: 'assistant.history_cleared',
        after: { deleted: 3 },
      }),
      tx,
    );
  });
});

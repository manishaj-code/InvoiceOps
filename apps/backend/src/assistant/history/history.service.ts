// The chat history: each question a person asks and the cards the assistant answered with.
// Always scoped to the organization and the user from the token; nobody reads another
// person's questions.
import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/auth/auth-user';
import type { RequestContext } from '../../common/http/request-context';
import { PrismaService } from '../../prisma/prisma.service';
import type { ChatReply } from '../chat/chat.service';

export interface HistoryEntry {
  id: string;
  question: string;
  cards: unknown;
  interpreter: string | null;
  createdAt: string;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  /** Pass as `before` to read the next, older page; null when there is no more. */
  nextBefore: string | null;
}

@Injectable()
export class HistoryService {
  private readonly logger = new Logger(HistoryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Keeps one answered question. A failure is logged, not thrown: the person already has
   * their answer, and losing a history line must not turn it into an error.
   */
  async record(
    user: AuthUser,
    question: string,
    reply: ChatReply,
  ): Promise<void> {
    try {
      await this.prisma.assistantChatEntry.create({
        data: {
          organizationId: user.organizationId,
          userId: user.userId,
          question,
          cards: reply.cards as unknown as Prisma.InputJsonValue,
          interpreter: reply.interpreter.kind,
        },
      });
    } catch (error) {
      this.logger.error(
        `Could not save a chat history entry: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  /** Newest first. `before` is the `createdAt` of the last entry of the previous page. */
  async list(
    user: AuthUser,
    limit: number,
    before?: Date,
  ): Promise<HistoryPage> {
    const rows = await this.prisma.assistantChatEntry.findMany({
      where: {
        organizationId: user.organizationId,
        userId: user.userId,
        ...(before ? { createdAt: { lt: before } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      entries: page.map((row) => ({
        id: row.id,
        question: row.question,
        cards: row.cards,
        interpreter: row.interpreter,
        createdAt: row.createdAt.toISOString(),
      })),
      nextBefore:
        rows.length > limit
          ? page[page.length - 1].createdAt.toISOString()
          : null,
    };
  }

  /**
   * Deletes the caller's own saved questions, and records that it was done. Nobody else's
   * entries, and no invoice, payment or earlier audit row, is touched.
   */
  async clear(
    user: AuthUser,
    context: RequestContext,
  ): Promise<{ deleted: number }> {
    const { organizationId, userId } = user;
    const deleted = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.assistantChatEntry.deleteMany({
        where: { organizationId, userId },
      });
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'assistant.history_cleared',
          entityType: 'AssistantChatEntry',
          after: { deleted: count },
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return count;
    });
    return { deleted };
  }
}

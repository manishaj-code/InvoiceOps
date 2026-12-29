// The statement summary and bank row cards of the chat. Read-only.
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import type { ChatCard, DataScope } from '../chat/cards';
import { ReconDataService } from './recon-data.service';
import type { TransactionCardRow } from './recon.types';

const MAX_ROWS = 10;
const DONE = 3;

/** Rows with something to decide come first, finished ones are left out. */
const rank = (row: TransactionCardRow): number => {
  if (row.suggestions.length) return 0;
  if (row.invoiceOptions.length || row.allocateOptions.length) return 1;
  return row.reconState === 'MATCHED' ? DONE : 2;
};

@Injectable()
export class ReconCardsService {
  constructor(private readonly data: ReconDataService) {}

  async show(
    user: AuthUser,
    statementId: string | undefined,
  ): Promise<ChatCard[]> {
    const scope: DataScope = statementId ? 'current_upload' : 'organization';
    const id =
      statementId ?? (await this.data.latestStatementId(user.organizationId));
    if (!id) {
      return [
        {
          type: 'text',
          tone: 'info',
          text: 'No bank statement has been imported yet. Add a statement CSV here or in Reconciliation.',
        },
      ];
    }
    const { summary, rows } = await this.data.load(user.organizationId, id);
    const open = rows
      .filter((row) => rank(row) < DONE)
      .sort((a, b) => rank(a) - rank(b));
    return [
      { type: 'statement', scope, ...summary },
      open.length
        ? {
            type: 'transactions',
            scope,
            statementId: id,
            total: open.length,
            transactions: open.slice(0, MAX_ROWS),
          }
        : {
            type: 'text',
            tone: 'info',
            text: 'Every outgoing row of this statement is matched.',
          },
    ];
  }
}

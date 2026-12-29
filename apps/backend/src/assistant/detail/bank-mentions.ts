// Bank rows that quote an invoice number without being matched to a payment of it. They are
// possible matches to look at, never proof of payment.
import { Money } from '../../common/money/money';
import type { OrgClient } from '../../prisma/tenant-prisma';
import { isoDate } from '../../reconciliation/match-store';
import { scoreCandidate } from '../../reconciliation/matching/score';
import type { AssistantInvoice } from '../assistant.types';
import type { DetailMatch, DetailMention } from './detail.types';

// Far above the open bank rows one organization has in this product's scope.
const MAX_SCANNED = 500;
const MAX_LISTED = 5;

export async function findMentions(
  db: OrgClient,
  invoice: AssistantInvoice,
  matches: DetailMatch[],
): Promise<DetailMention[]> {
  const { invoiceNumber, currency } = invoice;
  if (!invoiceNumber || !currency) return [];
  const rows = await db.bankTransaction.findMany({
    where: {
      currency,
      signedAmount: { lt: 0 },
      reconState: { not: 'MATCHED' },
      matches: { none: { id: { in: matches.map((m) => m.matchId) } } },
    },
    orderBy: [{ txnDate: 'desc' }, { id: 'asc' }],
    take: MAX_SCANNED,
  });
  return rows
    .flatMap((row) => {
      const amount = Money.zero().sub(Money.fromDecimal(row.signedAmount));
      // The same number test as matching, so both agree on what counts as quoted.
      const { reasons } = scoreCandidate(
        {
          id: row.id,
          date: isoDate(row.txnDate),
          amount,
          currency,
          description: row.description ?? '',
          reference: row.reference ?? '',
        },
        {
          id: invoice.invoiceId,
          date: isoDate(row.txnDate),
          remaining: amount,
          currency,
          references: [],
          invoiceNumbers: [invoiceNumber],
          vendorName: null,
        },
        0,
      );
      const quoted = reasons.some(
        (reason) => reason.signal === 'invoiceNumber' && reason.matched,
      );
      return quoted
        ? [
            {
              transactionId: row.id,
              transactionDate: isoDate(row.txnDate),
              description: row.description,
              reference: row.reference,
              amount: amount.toString(),
              currency: row.currency,
              reconState: row.reconState,
            },
          ]
        : [];
    })
    .slice(0, MAX_LISTED);
}

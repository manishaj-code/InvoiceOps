// Turns a line plan into the rows to store. A line that stays keeps what was
// read from the document (cells, geometry, confidence); an edited one is marked
// manual and no longer waits for review.
import { InvoiceLineItem, Prisma } from '@prisma/client';
import { LINE_KEYS, LinePlan, LineValues } from './correction-values';

const json = (value: Prisma.JsonValue) =>
  value === null ? Prisma.DbNull : value;

export function storedLineValues(line: InvoiceLineItem) {
  const values = Object.fromEntries(
    LINE_KEYS.map((key) => {
      const value = line[key];
      return [key, value === null ? null : value.toString()];
    }),
  ) as LineValues;
  return { id: line.id, lineNo: line.lineNo, ...values };
}

export function lineRows(
  plan: LinePlan,
  existing: InvoiceLineItem[],
  owner: { organizationId: string; invoiceId: string },
): Prisma.InvoiceLineItemCreateManyInput[] {
  const byId = new Map(existing.map((line) => [line.id, line]));
  return plan.lines.map(({ id, lineNo, values, edited }) => {
    const stored = id ? byId.get(id) : undefined;
    return {
      ...owner,
      ...(stored && {
        id: stored.id,
        page: stored.page,
        bbox: json(stored.bbox),
        cells: json(stored.cells),
        confidence: stored.confidence,
      }),
      ...values,
      lineNo,
      source: edited || !stored ? 'MANUAL' : stored.source,
      reviewRequired: edited || !stored ? false : stored.reviewRequired,
    };
  });
}

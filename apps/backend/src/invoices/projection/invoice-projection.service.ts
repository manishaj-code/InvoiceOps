// Invoice columns and tax rows are a projection of the stored field values
// (contracts §8). Run after extraction and after every correction.
import { Injectable } from '@nestjs/common';
import type { OrgTransaction } from '../../prisma/tenant-prisma';
import { projectColumns, projectTaxes } from './projection';

@Injectable()
export class InvoiceProjectionService {
  /** `tx` is the transaction of the change that made projection necessary. */
  async project(
    tx: OrgTransaction,
    organizationId: string,
    invoiceId: string,
  ): Promise<void> {
    const fields = await tx.invoiceField.findMany({ where: { invoiceId } });

    await tx.invoice.updateMany({
      where: { id: invoiceId },
      data: { ...projectColumns(fields), version: { increment: 1 } },
    });
    await tx.invoiceTax.deleteMany({ where: { invoiceId } });
    const taxes = projectTaxes(fields);
    if (taxes.length) {
      await tx.invoiceTax.createMany({
        data: taxes.map((tax) => ({ ...tax, organizationId, invoiceId })),
      });
    }
  }
}

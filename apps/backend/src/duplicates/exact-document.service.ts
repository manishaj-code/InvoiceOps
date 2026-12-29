import { Injectable } from '@nestjs/common';
import { DuplicateKind } from '@prisma/client';
import type { OrgTransaction } from '../prisma/tenant-prisma';

export interface ExactMatch {
  matchedInvoiceId: string;
  fileName: string;
}

/**
 * EXACT_DOCUMENT check run inside the upload transaction (docs/14). It flags the
 * new invoice for a human decision; it never rejects anything.
 */
@Injectable()
export class ExactDocumentService {
  async flag(
    tx: OrgTransaction,
    organizationId: string,
    invoiceId: string,
    sha256: string,
  ): Promise<ExactMatch[]> {
    // Serializes concurrent uploads of the same bytes so one sees the other.
    const lockKey = `${organizationId}:${sha256}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const documents = await tx.invoiceDocument.findMany({
      where: {
        organizationId,
        sha256,
        invoiceId: { not: invoiceId },
        invoice: { deletedAt: null },
      },
      orderBy: { createdAt: 'asc' },
      select: { invoiceId: true, fileName: true },
    });
    if (documents.length === 0) return [];

    await tx.duplicateDetection.createMany({
      data: documents.map((document) => ({
        organizationId,
        invoiceId,
        matchedInvoiceId: document.invoiceId,
        kind: DuplicateKind.EXACT_DOCUMENT,
        score: '1',
        reasons: [
          {
            signal: 'SHA256',
            detail: 'The uploaded file is byte-for-byte identical',
            weight: 1,
          },
        ],
      })),
    });
    return documents.map((document) => ({
      matchedInvoiceId: document.invoiceId,
      fileName: document.fileName,
    }));
  }
}

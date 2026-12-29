import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { TenantPrisma } from '../prisma/tenant-prisma';
import {
  MAX_SIGNED_URL_SECONDS,
  StorageService,
} from '../storage/storage.service';
import { invoiceNotFound } from './invoice-query.service';

@Injectable()
export class InvoiceDocumentService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async open(user: AuthUser, invoiceId: string, context: RequestContext) {
    const document = await this.find(user, invoiceId);
    const stream = await this.storage.getStream(document.storageKey);
    await this.recordAccess(user, invoiceId, context, 'stream');
    return {
      stream,
      fileName: document.fileName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
    };
  }

  async signedUrl(user: AuthUser, invoiceId: string, context: RequestContext) {
    const document = await this.find(user, invoiceId);
    const url = await this.storage.signedUrl(
      document.storageKey,
      MAX_SIGNED_URL_SECONDS,
    );
    await this.recordAccess(user, invoiceId, context, 'signed-url');
    return { url, expiresIn: MAX_SIGNED_URL_SECONDS };
  }

  /** Ownership is established here, before storage is ever touched. */
  private async find(user: AuthUser, invoiceId: string) {
    const invoice = await this.tenant
      .forOrg(user.organizationId)
      .invoice.findFirst({
        where: { id: invoiceId, deletedAt: null },
        select: { document: true },
      });
    if (!invoice) throw invoiceNotFound();
    if (!invoice.document) {
      throw new AppException(
        'NOT_FOUND',
        'This invoice has no stored document (demo seed record)',
      );
    }
    return invoice.document;
  }

  private recordAccess(
    user: AuthUser,
    invoiceId: string,
    context: RequestContext,
    via: 'stream' | 'signed-url',
  ) {
    return this.audit.log({
      organizationId: user.organizationId,
      actorId: user.userId,
      action: 'invoice.document_accessed',
      entityType: 'Invoice',
      entityId: invoiceId,
      after: { via },
      correlationId: context.requestId,
      ip: context.ip,
    });
  }
}

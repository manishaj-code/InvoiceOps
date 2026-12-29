// One invoice as every chat card shows it.
import type { AssistantInvoice } from '../assistant.types';
import type { InvoiceCardRow } from './cards';

export const toCardRow = (invoice: AssistantInvoice): InvoiceCardRow => ({
  invoiceId: invoice.invoiceId,
  fileName: invoice.fileName,
  displayStatus: invoice.displayStatus,
  finished: invoice.finished,
  error: invoice.error,
  invoiceNumber: invoice.invoiceNumber,
  vendorName: invoice.vendorName,
  currency: invoice.currency,
  totalAmount: invoice.totalAmount,
  invoiceDate: invoice.invoiceDate,
  dueDate: invoice.dueDate,
  paymentStatus: invoice.paymentStatus,
  workflow: invoice.workflow,
});

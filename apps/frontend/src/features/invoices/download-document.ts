import { toast } from 'sonner';
import { api } from '@/services/api';
import { saveFile } from '@/utils/save-file';

/** Saves an invoice's stored document; says so if it cannot be fetched. */
export async function downloadInvoiceDocument(
  invoiceId: string,
  fileName: string,
  displayName: string,
): Promise<void> {
  try {
    saveFile(await api.getBlob(`/invoices/${invoiceId}/document`), fileName);
  } catch (error) {
    toast.error(`Could not download ${displayName}: ${(error as Error).message}`);
  }
}

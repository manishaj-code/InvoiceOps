export interface UploadWarning {
  code: 'DUPLICATE_UPLOAD';
  message: string;
  matchedInvoiceId: string;
}

/** One entry per submitted file, in the order submitted. */
export interface UploadResult {
  fileName: string;
  status: 'STORED' | 'REJECTED';
  invoiceId: string | null;
  warnings: UploadWarning[];
  error?: { code: string; message: string };
}

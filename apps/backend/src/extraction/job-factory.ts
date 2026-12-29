import { Prisma } from '@prisma/client';

export interface NewJob {
  organizationId: string;
  invoiceId: string;
  attempt: number;
  maxAttempts: number;
}

/** Data for one extraction attempt; `jobToken` defaults to a fresh UUID. */
export function extractionJobData(
  job: NewJob,
): Prisma.ProcessingJobUncheckedCreateInput {
  return { ...job, kind: 'EXTRACT_INVOICE' };
}

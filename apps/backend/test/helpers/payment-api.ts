// Response shapes and readers shared by the payment tests.

export interface Allocation {
  id: string;
  invoiceId: string;
  amount: string;
  isOverpaymentCredit: boolean;
  reversedAt: string | null;
}
export interface Payment {
  id: string;
  paymentNumber: string;
  status: string;
  allocatedAmount: string;
  unallocatedAmount: string;
  allocations: Allocation[];
  activity: { action: string }[];
}
export interface Body<T> {
  data: T;
  error?: { code: string };
  meta?: { total: number };
}

export const data = <T>(body: unknown) => (body as Body<T>).data;
export const codeOf = (body: unknown) => (body as Body<unknown>).error?.code;

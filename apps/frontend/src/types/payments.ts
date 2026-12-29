/** Shapes returned by the payment routes (docs/09). Money is a decimal string. */
import type {
  MatchStatus,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentStatus,
  TxnReconState,
} from './enums';

export interface Actor {
  id: string;
  name: string;
}

export interface PaymentSummary {
  id: string;
  paymentNumber: string;
  vendor: { id: string; name: string } | null;
  paymentDate: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  reference: string | null;
  bankTxnRef: string | null;
  status: PaymentRecordStatus;
  allocatedAmount: string;
  unallocatedAmount: string;
  /** How far the payment is matched to the bank statement. */
  reconciliationStatus: TxnReconState;
  isDemo: boolean;
  createdAt: string;
}

export interface Allocation {
  id: string;
  paymentId: string;
  invoiceId: string;
  amount: string;
  isOverpaymentCredit: boolean;
  createdBy: Actor | null;
  createdAt: string;
  reversedAt: string | null;
  reversedBy: Actor | null;
  reversalReason: string | null;
}

export interface PaymentDetail extends PaymentSummary {
  notes: string | null;
  createdBy: Actor | null;
  allocations: (Allocation & {
    invoice: {
      id: string;
      invoiceNumber: string | null;
      paymentStatus: PaymentStatus;
    };
  })[];
  matches: {
    id: string;
    status: MatchStatus;
    matchedAmount: string | null;
    transaction: {
      id: string;
      txnDate: string;
      description: string | null;
      reference: string | null;
      signedAmount: string;
    };
  }[];
  activity: {
    id: string;
    action: string;
    actor: Actor | null;
    createdAt: string;
  }[];
}

export interface InvoicePayments {
  invoiceId: string;
  currency: string | null;
  vendorId: string | null;
  total: string | null;
  allocated: string;
  adjusted: string;
  outstanding: string | null;
  paymentStatus: PaymentStatus;
  payable: boolean;
  notPayableReason: string | null;
  allocations: (Allocation & {
    payment: {
      id: string;
      paymentNumber: string;
      paymentDate: string;
      reference: string | null;
    };
  })[];
  adjustments: {
    id: string;
    amount: string;
    reason: string;
    createdBy: Actor | null;
    createdAt: string;
  }[];
}

export interface AllocationRequest {
  allocations: { invoiceId: string; amount: string }[];
  allowOverpayment?: boolean;
  reason?: string;
}

export interface CreatePaymentRequest extends Partial<AllocationRequest> {
  vendorId: string;
  paymentDate: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  reference?: string;
  bankTxnRef?: string;
  notes?: string;
}

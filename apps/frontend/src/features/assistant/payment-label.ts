import type { InvoiceRow } from "@/types/assistant";

const PAYMENT: Record<string, string> = {
  UNPAID: "unpaid",
  PARTIALLY_PAID: "partly paid",
  PAID: "paid",
  OVERPAID: "overpaid",
  VOID: "void",
};

export const paymentOf = ({
  displayStatus,
  paymentStatus,
}: InvoiceRow): string =>
  displayStatus !== "APPROVED" && paymentStatus === "UNPAID"
    ? "not payable until approved"
    : PAYMENT[paymentStatus];

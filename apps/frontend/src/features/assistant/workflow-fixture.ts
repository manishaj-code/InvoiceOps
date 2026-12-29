/** Test data: what the server says about an invoice, for the assistant tests. */
import type { Eligibility, InvoiceWorkflow } from "@/types/assistant";

export const ALLOWED: Eligibility = {
  allowed: true,
  code: null,
  reason: null,
};

export const refused = (reason: string, code = "FORBIDDEN"): Eligibility => ({
  allowed: false,
  code,
  reason,
});

export const workflow = (
  over: Partial<InvoiceWorkflow> = {},
): InvoiceWorkflow => ({
  approvalStatus: "PENDING",
  reviewStatus: "NEEDS_REVIEW",
  reviewReasons: [],
  openDuplicates: 0,
  submit: refused("Not ready to be submitted yet", "INVALID_STATE_TRANSITION"),
  approve: refused("Your role cannot approve invoices"),
  ...over,
});

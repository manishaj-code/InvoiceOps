/** How extracted values are named and written out. Pure; no rounding of quantities. */
import type { ExtractedField } from "@/types/extraction";
import type { FieldSource, ProviderMode } from "@/types/enums";
import { enumLabel, formatDate, formatMoney } from "@/utils/format";

/** Display order of the groups (contracts §8). */
export const FIELD_GROUPS = ["Invoice", "Vendor", "Bill To", "Financial"];

const LABELS: Record<string, string> = {
  "invoice.number": "Invoice number",
  "invoice.date": "Invoice date",
  "invoice.dueDate": "Due date",
  "invoice.currency": "Currency",
  "invoice.poNumber": "PO number",
  "invoice.paymentTerms": "Payment terms",
  "invoice.type": "Invoice type",
  "vendor.name": "Vendor name",
  "vendor.address": "Vendor address",
  "vendor.email": "Vendor email",
  "vendor.phone": "Vendor phone",
  "vendor.gstin": "Vendor GSTIN",
  "vendor.taxRegNo": "Vendor tax registration",
  "customer.name": "Customer name",
  "customer.address": "Customer address",
  "customer.shipToAddress": "Ship-to address",
  "customer.gstin": "Customer GSTIN",
  "customer.taxId": "Customer tax ID",
  "customer.contact": "Customer contact",
  "amount.subtotal": "Subtotal",
  "amount.discount": "Discount",
  "amount.taxable": "Taxable amount",
  "amount.shipping": "Shipping",
  "amount.taxTotal": "Total tax",
  "amount.total": "Total",
  "amount.paid": "Amount paid",
  "amount.balanceDue": "Balance due",
  "tax.cgst": "CGST",
  "tax.sgst": "SGST",
  "tax.igst": "IGST",
  "tax.vat": "VAT",
  "tax.other": "Other tax",
};

/** Every field a person can correct or add (contracts §8). */
export const EDITABLE_FIELD_KEYS = Object.keys(LABELS).flatMap((key) =>
  key.startsWith("tax.") ? [key, `${key}.rate`] : [key],
);

const GROUP_BY_PREFIX: Record<string, string> = {
  invoice: "Invoice",
  vendor: "Vendor",
  customer: "Bill To",
  amount: "Financial",
  tax: "Financial",
};

export const fieldGroup = (fieldKey: string): string =>
  GROUP_BY_PREFIX[fieldKey.split(".")[0]] ?? "Invoice";

export function fieldLabel(fieldKey: string): string {
  const base = fieldKey.replace(/\.rate$/, "");
  const label = LABELS[base] ?? fieldKey;
  return base === fieldKey ? label : `${label} rate`;
}

const DECIMAL = /^-?\d+(\.\d+)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function moneyText(
  value: string,
  currency: string | null,
  locale: string,
  keepDecimals = false,
): string {
  return DECIMAL.test(value) && currency && /^[A-Z]{3}$/.test(currency)
    ? formatMoney(value, currency, locale, keepDecimals)
    : value;
}

export function fieldValueText(
  field: ExtractedField,
  currency: string | null,
  locale: string,
): string | null {
  const { fieldKey, currentValue: value } = field;
  if (value === null) return null;
  if (fieldKey.endsWith(".rate")) return `${value}%`;
  if (/^(amount|tax)\./.test(fieldKey))
    return moneyText(value, currency, locale);
  if (/^invoice\.(date|dueDate)$/.test(fieldKey) && ISO_DATE.test(value)) {
    return formatDate(value, locale);
  }
  return value;
}

/** How a value read by the local pipeline was obtained (docs/31). */
export type ReadOrigin = "TEXT_LAYER" | "OCR" | null | undefined;

/** The origin of a line: OCR if any cell was recognised, else the text layer if known. */
export function lineOrigin(
  cells: { origin?: ReadOrigin }[] | null,
): ReadOrigin {
  if (!cells?.length) return null;
  return cells.some((cell) => cell.origin === "OCR") ? "OCR" : cells[0].origin;
}

/** The processing behind an extraction, named for what it is (never "Live AI" for local). */
export function providerLabel(mode: ProviderMode | null | undefined): string {
  if (mode === "DEMO") return "Demo AI adapter";
  if (mode === "LOCAL") return "Local processing (no AWS)";
  return "Live AI (AWS)";
}

/** Which provider or person produced a value; demo output is always labelled. */
export function sourceLabel(
  source: FieldSource,
  providerMode: ProviderMode | null,
  origin?: ReadOrigin,
): string {
  if (providerMode === null) return "Demo seed record";
  if (source === "MANUAL") return "Manual";
  if (source === "LOCAL_OCR") {
    if (origin === "OCR") return "Local OCR";
    return origin === "TEXT_LAYER" ? "PDF text (local)" : "Local extraction";
  }
  return providerMode === "DEMO"
    ? `${enumLabel(source)} (demo)`
    : enumLabel(source);
}

export type ConfidenceBand = "HIGH" | "MEDIUM" | "LOW" | "NONE";

export interface Thresholds {
  confidenceHigh: number;
  confidenceLow: number;
}

export function confidenceBand(
  score: number | null,
  thresholds: Thresholds,
): ConfidenceBand {
  if (score === null) return "NONE";
  if (score >= thresholds.confidenceHigh) return "HIGH";
  return score >= thresholds.confidenceLow ? "MEDIUM" : "LOW";
}

/** A value a person should look at: flagged or low confidence, not corrected or reviewed. */
export const needsReview = (
  field: ExtractedField,
  thresholds: Thresholds,
): boolean =>
  !field.correctedAt &&
  !field.reviewedAt &&
  (field.reviewRequired ||
    (field.confidence !== null && field.confidence < thresholds.confidenceLow));

export const BAND_LABELS: Record<ConfidenceBand, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  NONE: "Not available",
};

/** One decimal, rounded down so a score never appears to pass a threshold it missed. */
export const scoreText = (score: number) => `${Math.floor(score * 10) / 10}%`;

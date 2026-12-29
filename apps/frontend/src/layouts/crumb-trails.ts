import { matchPath } from "react-router";

export interface Crumb {
  label: string;
  /** Absent for the current page and for group labels that are not pages. */
  to?: string;
}

interface Trail {
  pattern: string;
  /** Crumbs before the current page. */
  parents: Crumb[];
  /** Current page label; null takes the name the page reports for itself. */
  label: string | null;
  fallback?: string;
}

const INVOICES: Crumb = { label: "Invoices", to: "/invoices" };
const PAYMENTS: Crumb = { label: "Payments", to: "/payments" };
const RECON: Crumb = { label: "Reconciliation", to: "/reconciliation" };
const SETTINGS: Crumb = { label: "Settings" };

const TRAILS: readonly Trail[] = [
  { pattern: "/", parents: [], label: "Dashboard" },
  { pattern: "/today", parents: [], label: "Daily Operations" },
  { pattern: "/invoices", parents: [], label: "Invoices" },
  { pattern: "/invoices/upload", parents: [INVOICES], label: "Upload" },
  { pattern: "/invoices/email", parents: [INVOICES], label: "Email imports" },
  {
    pattern: "/invoices/:invoiceId",
    parents: [INVOICES],
    label: null,
    fallback: "Invoice",
  },
  { pattern: "/reviews", parents: [], label: "Review queue" },
  { pattern: "/vendors", parents: [], label: "Vendors" },
  {
    pattern: "/vendors/:vendorId",
    parents: [{ label: "Vendors", to: "/vendors" }],
    label: null,
    fallback: "Vendor",
  },
  { pattern: "/payments", parents: [], label: "Payments" },
  { pattern: "/payments/new", parents: [PAYMENTS], label: "Record payment" },
  {
    pattern: "/payments/:paymentId",
    parents: [PAYMENTS],
    label: null,
    fallback: "Payment",
  },
  { pattern: "/reconciliation", parents: [], label: "Reconciliation" },
  {
    pattern: "/reconciliation/import",
    parents: [RECON],
    label: "Upload statement",
  },
  {
    pattern: "/reconciliation/add",
    parents: [RECON],
    label: "Add transaction",
  },
  {
    pattern: "/reconciliation/:statementId",
    parents: [RECON],
    label: null,
    fallback: "Statement",
  },
  { pattern: "/reports", parents: [], label: "Reports" },
  { pattern: "/settings/users", parents: [SETTINGS], label: "Users" },
  {
    pattern: "/settings/organization",
    parents: [SETTINGS],
    label: "Organization",
  },
  {
    pattern: "/settings/email-intake",
    parents: [SETTINGS],
    label: "Email intake",
  },
  { pattern: "/settings/profile", parents: [SETTINGS], label: "Profile" },
];

/** The trail for a path; `reported` is the entity name a detail page supplies. */
export function crumbsFor(pathname: string, reported: string | null): Crumb[] {
  // Fixed paths are listed before their `:param` siblings, so "upload" is not read as an id.
  const trail = TRAILS.find((entry) =>
    matchPath({ path: entry.pattern, end: true }, pathname),
  );
  if (!trail) return [];
  return [
    ...trail.parents,
    { label: trail.label ?? reported ?? trail.fallback ?? "" },
  ];
}

import {
  Banknote,
  FilePlus2,
  ListPlus,
  Upload,
  User,
  type LucideIcon,
} from "lucide-react";
import type { Capability } from "@/types/auth";
import type { DisplayStatus } from "@/types/dashboard";
import { allowedNavItems } from "./nav-items";
import { goKeyFor } from "./shortcuts";

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  to: string;
  /** Invoice results: the stage chip shown beside the number. */
  status?: DisplayStatus;
  /** Invoice results: the formatted total on the right. */
  amount?: string;
  /** Keys that open this item from anywhere (shown as key caps). */
  keys?: readonly string[];
}

export interface PaletteSection {
  title: string;
  items: PaletteItem[];
}

const ACTIONS: readonly (PaletteItem & { capability: Capability })[] = [
  {
    id: "act-upload",
    label: "Upload invoices",
    icon: Upload,
    to: "/invoices/upload",
    capability: "invoice.upload",
  },
  {
    id: "act-payment",
    label: "Record payment",
    icon: Banknote,
    to: "/payments/new",
    capability: "payment.write",
  },
  {
    id: "act-statement",
    label: "Upload bank statement",
    icon: FilePlus2,
    to: "/reconciliation/import",
    capability: "bank.import",
  },
  {
    id: "act-transaction",
    label: "Add bank transaction",
    icon: ListPlus,
    to: "/reconciliation/add",
    capability: "bank.import",
  },
];

const matches = (label: string, query: string) =>
  label.toLowerCase().includes(query.trim().toLowerCase());

/** Pages and actions this user may open, narrowed by what was typed. */
export function staticSections(
  capabilities: readonly Capability[],
  query: string,
): PaletteSection[] {
  const pages: PaletteItem[] = [
    ...allowedNavItems(capabilities).map((item) => ({
      id: `go-${item.to}`,
      label: item.label,
      icon: item.icon,
      to: item.to,
      keys: goKeyFor(item.to) ? ["g", goKeyFor(item.to) as string] : undefined,
    })),
    { id: "go-profile", label: "Profile", icon: User, to: "/settings/profile" },
  ];
  const actions: PaletteItem[] = ACTIONS.filter((action) =>
    capabilities.includes(action.capability),
  );
  return [
    {
      title: "Go to",
      items: pages.filter((item) => matches(item.label, query)),
    },
    {
      title: "Actions",
      items: actions.filter((item) => matches(item.label, query)),
    },
  ].filter((section) => section.items.length > 0);
}

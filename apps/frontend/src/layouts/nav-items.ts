import {
  ArrowLeftRight,
  Bot,
  Building2,
  ChartColumn,
  ClipboardCheck,
  CreditCard,
  FileText,
  LayoutDashboard,
  ListTodo,
  Mail,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Capability } from "@/types/auth";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Omitted: every signed-in user. */
  capability?: Capability;
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

/** Shown as a card at the bottom of the sidebar, not in a group. */
export const ASSISTANT_ITEM: NavItem = {
  to: "/assistant",
  label: "AI Assistant",
  icon: Bot,
  capability: "invoice.upload",
};

/** Sidebar groups (docs/ui-ux-redesign/04). A group with no permitted item is not shown. */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      {
        to: "/",
        label: "Dashboard",
        icon: LayoutDashboard,
        capability: "dashboard.view",
      },
      {
        to: "/today",
        label: "Daily Operations",
        icon: ListTodo,
        capability: "dashboard.view",
      },
      {
        to: "/invoices",
        label: "Invoices",
        icon: FileText,
        capability: "invoice.view",
      },
      {
        to: "/reviews",
        label: "Review queue",
        icon: ClipboardCheck,
        capability: "invoice.view",
      },
    ],
  },
  {
    label: "Money",
    items: [
      {
        to: "/vendors",
        label: "Vendors",
        icon: Store,
        capability: "vendor.view",
      },
      {
        to: "/payments",
        label: "Payments",
        icon: CreditCard,
        capability: "payment.view",
      },
      {
        to: "/reconciliation",
        label: "Reconciliation",
        icon: ArrowLeftRight,
        capability: "recon.manage",
      },
    ],
  },
  {
    label: "Insights",
    items: [
      {
        to: "/reports",
        label: "Reports",
        icon: ChartColumn,
        capability: "report.view",
      },
    ],
  },
  {
    label: "Admin",
    items: [
      {
        to: "/settings/users",
        label: "Users",
        icon: Users,
        capability: "user.manage",
      },
      {
        to: "/settings/organization",
        label: "Organization",
        icon: Building2,
        capability: "org.manage",
      },
      {
        to: "/settings/email-intake",
        label: "Email intake",
        icon: Mail,
        capability: "email.manage",
      },
    ],
  },
];

export const allowedItems = (
  group: NavGroup,
  capabilities: readonly Capability[],
) =>
  group.items.filter(
    (item) => !item.capability || capabilities.includes(item.capability),
  );

/** Every page this user may open from the sidebar, the assistant card included. */
export const allowedNavItems = (
  capabilities: readonly Capability[],
): NavItem[] =>
  [
    ...NAV_GROUPS.flatMap((group) => allowedItems(group, capabilities)),
    ASSISTANT_ITEM,
  ].filter(
    (item) => !item.capability || capabilities.includes(item.capability),
  );

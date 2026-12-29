import { cn } from "cn";
import { PanelLeftClose, PanelLeftOpen, Sparkles } from "lucide-react";
import { NavLink } from "react-router";
import { Logo } from "@/components/Logo";
import { Badge } from "@/components/ui/badge";
import { useReviewCounts } from "@/features/approvals/api";
import { useProfile } from "@/features/auth/auth-context";
import {
  allowedItems,
  ASSISTANT_ITEM,
  NAV_GROUPS,
  type NavItem,
} from "./nav-items";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "relative flex h-9 items-center gap-3 rounded-md px-3 font-medium outline-none transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/60",
    isActive
      ? "bg-sidebar-active text-white shadow-[inset_3px_0_0_var(--sidebar-accent)]"
      : "text-sidebar-foreground hover:bg-sidebar-active/50 hover:text-white",
  );

/** The navigation list, shared by the fixed sidebar and the mobile drawer. */
export function Sidebar({
  collapsed = false,
  onNavigate,
  onToggle,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  /** Present only where the sidebar can be collapsed (not in the drawer). */
  onToggle?: () => void;
}) {
  const { capabilities, organization } = useProfile();
  const waiting =
    useReviewCounts(capabilities.includes("invoice.view")).data?.total ?? 0;

  const link = (item: NavItem) => (
    <NavLink
      to={item.to}
      end={item.to === "/"}
      className={linkClass}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
    >
      <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
      <span className={collapsed ? "sr-only" : undefined}>{item.label}</span>
      {item.to === "/reviews" && waiting > 0 && (
        <Badge
          className={cn(
            "ml-auto",
            collapsed && "absolute top-0.5 right-0.5 px-1 py-0 text-[10px]",
          )}
          aria-label={`, ${waiting} waiting`}
        >
          {waiting}
        </Badge>
      )}
    </NavLink>
  );

  return (
    <div className="flex h-full flex-col gap-4">
      <Logo
        inverse
        className={cn("px-2 pt-1", collapsed && "justify-center px-0")}
      />
      <nav aria-label="Main" className="flex-1 overflow-y-auto">
        {NAV_GROUPS.map((group) => {
          const items = allowedItems(group, capabilities);
          if (items.length === 0) return null;
          return (
            <div key={group.label} className="mb-4">
              <p
                className={cn(
                  "px-3 pb-1 text-[11px] font-semibold tracking-wider text-sidebar-foreground/60 uppercase",
                  collapsed && "sr-only",
                )}
              >
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.to}>{link(item)}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
      {capabilities.includes(ASSISTANT_ITEM.capability!) && (
        <NavLink
          to={ASSISTANT_ITEM.to}
          onClick={onNavigate}
          title={collapsed ? ASSISTANT_ITEM.label : undefined}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-2.5 outline-none transition-colors duration-150 hover:bg-sidebar-active/60 focus-visible:ring-[3px] focus-visible:ring-ring/60",
              isActive &&
                "bg-sidebar-active shadow-[inset_3px_0_0_var(--sidebar-accent)]",
              collapsed && "justify-center p-2",
            )
          }
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white">
            <Sparkles aria-hidden className="size-4" />
          </span>
          <span className={cn("min-w-0 leading-tight", collapsed && "sr-only")}>
            <span className="block text-sm font-semibold text-white">
              {ASSISTANT_ITEM.label}
            </span>
            <span className="block truncate text-xs text-sidebar-foreground">
              Ask anything...
            </span>
          </span>
        </NavLink>
      )}
      <div className="border-t border-white/10 pt-3">
        {!collapsed && (
          <p className="truncate px-3 pb-2 text-xs text-sidebar-foreground">
            {organization.name} · {organization.baseCurrency}
          </p>
        )}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sidebar-foreground outline-none hover:bg-white/10 hover:text-white focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-[18px]" />
            ) : (
              <>
                <PanelLeftClose aria-hidden className="size-[18px]" />
                Collapse
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

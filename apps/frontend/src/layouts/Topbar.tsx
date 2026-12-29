import { Menu, Search, Upload } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/features/auth/auth-context';
import { Breadcrumbs } from './Breadcrumbs';
import type { Crumb } from './crumb-trails';
import { NotificationBell } from './NotificationBell';
import { UserMenu } from './UserMenu';

export function Topbar({
  crumbs,
  onMenu,
  onSearch,
  onShortcuts,
}: {
  crumbs: Crumb[];
  onMenu: () => void;
  onSearch: () => void;
  onShortcuts: () => void;
}) {
  const mayUpload = usePermission('invoice.upload');
  const { pathname } = useLocation();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card px-4 lg:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={onMenu}>
        <Menu aria-hidden="true" />
      </Button>
      <Breadcrumbs crumbs={crumbs} />
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onSearch}
          aria-label="Search invoices, vendors and pages Ctrl K"
          className="relative inline-flex size-9 items-center justify-center rounded-md border bg-card text-muted-foreground transition-colors hover:bg-muted md:h-9 md:w-56 md:justify-start xl:w-72 md:px-3 md:text-sm"
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="ml-2 hidden min-w-0 truncate pr-14 md:inline">
            Search invoices, vendors and pages
          </span>{' '}
          <kbd className="absolute right-2 hidden rounded-sm border bg-muted px-1.5 py-0.5 text-xs font-medium md:inline">
            Ctrl K
          </kbd>
        </button>
        {mayUpload && pathname !== '/invoices/upload' && (
          <Button asChild size="sm">
            <Link to="/invoices/upload">
              <Upload aria-hidden />
              <span className="sr-only xl:not-sr-only">Upload invoices</span>
            </Link>
          </Button>
        )}
        <NotificationBell />
        <UserMenu onShortcuts={onShortcuts} />
      </div>
    </header>
  );
}

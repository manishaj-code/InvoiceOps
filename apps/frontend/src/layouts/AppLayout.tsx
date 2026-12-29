import { cn } from 'cn';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { LoadingState } from '@/components/QueryState';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useProfile } from '@/features/auth/auth-context';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { BreadcrumbLabelProvider } from './breadcrumb-label';
import { crumbsFor } from './crumb-trails';
import { CommandPalette } from './CommandPalette';
import { EnvironmentStrip } from './EnvironmentStrip';
import { ShortcutsDialog } from './ShortcutsDialog';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useGlobalShortcuts } from './use-shortcuts';

export function AppLayout() {
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [reported, setReported] = useState<string | null>(null);
  const [width, setWidth] = useLocalStorage('invoiceops.sidebar', 'wide');
  const collapsed = width === 'rail';
  const { capabilities } = useProfile();
  const openHelp = useCallback(() => setHelpOpen(true), []);
  useGlobalShortcuts(capabilities, openHelp);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <BreadcrumbLabelProvider onChange={setReported}>
      <div className="flex min-h-screen">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-card px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to main content
        </a>
        <aside
          className={cn(
            'sticky top-0 hidden h-screen shrink-0 bg-sidebar p-3 transition-[width] lg:block',
            collapsed ? 'w-[72px]' : 'w-64',
          )}
        >
          <Sidebar collapsed={collapsed} onToggle={() => setWidth(collapsed ? 'wide' : 'rail')} />
        </aside>
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side="left" className="w-64 border-0 bg-sidebar p-3 [&>button]:text-white">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">Main navigation</SheetDescription>
            <Sidebar onNavigate={() => setDrawerOpen(false)} />
          </SheetContent>
        </Sheet>
        {/* A page marked `data-workspace` fills the window and scrolls inside itself. */}
        <div className="flex min-w-0 flex-1 flex-col workspace:has-[[data-workspace]]:h-dvh">
          <Topbar
            crumbs={crumbsFor(pathname, reported)}
            onMenu={() => setDrawerOpen(true)}
            onSearch={() => setPaletteOpen(true)}
            onShortcuts={openHelp}
          />
          <EnvironmentStrip />
          <main
            id="main"
            className="min-w-0 flex-1 p-4 lg:p-6 workspace:has-[[data-workspace]]:flex workspace:has-[[data-workspace]]:min-h-0 workspace:has-[[data-workspace]]:flex-col"
          >
            <Suspense fallback={<LoadingState label="Loading page" />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </BreadcrumbLabelProvider>
  );
}

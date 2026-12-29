import { ArrowLeftRight, ClipboardCheck, ScanText } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '@/components/Logo';

const HIGHLIGHTS = [
  { icon: ScanText, text: 'AI extraction with source highlighting' },
  { icon: ClipboardCheck, text: 'Human review before approval' },
  { icon: ArrowLeftRight, text: 'Bank reconciliation with explained matches' },
] as const;

/** Signed-out screens: a brand panel beside the form from 1024 px, stacked below. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-surface lg:grid lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)]">
      <aside className="flex flex-col justify-between gap-10 bg-sidebar px-6 py-4 text-sidebar-foreground lg:px-12 lg:py-12">
        <Logo inverse />
        <div className="hidden max-w-md space-y-8 lg:block">
          <p className="text-balance text-2xl font-semibold leading-8 tracking-tight text-white">
            Invoices in, payments matched.
          </p>
          <ul className="space-y-5 text-sm font-medium">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-active">
                  <Icon className="size-4 text-sidebar-accent" aria-hidden="true" />
                </span>
                <span className="pt-1.5">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="hidden text-xs opacity-60 lg:block">Accounts-payable control workspace</p>
      </aside>
      <main className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

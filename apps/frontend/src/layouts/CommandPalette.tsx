/** Ctrl/⌘ K: go to a page, start an action, or find an invoice or vendor by name. */
import { useQuery } from '@tanstack/react-query';
import { FileText, Search, Store, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import { StatusChip } from '@/components/app/StatusChip';
import { invoiceName, invoiceTotal } from '@/features/invoices/invoice-row';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api } from '@/services/api';
import type { InvoiceSummary } from '@/types/invoices';
import type { Vendor } from '@/types/vendors';
import { staticSections, type PaletteItem, type PaletteSection } from './command-items';

const MIN_CHARS = 2;
const SEARCH_DELAY_MS = 250;
const RESULTS = 5;

function useResults(term: string, enabled: boolean, mayInvoices: boolean, mayVendors: boolean) {
  const active = enabled && term.length >= MIN_CHARS;
  const invoices = useQuery({
    queryKey: ['palette', 'invoices', term],
    queryFn: ({ signal }) =>
      api.getPage<InvoiceSummary>('/invoices', { query: { q: term, page: 1 }, signal }),
    enabled: active && mayInvoices,
  });
  const vendors = useQuery({
    queryKey: ['palette', 'vendors', term],
    queryFn: ({ signal }) =>
      api.getPage<Vendor>('/vendors', {
        query: { q: term, state: 'ACTIVE', pageSize: RESULTS, page: 1 },
        signal,
      }),
    enabled: active && mayVendors,
  });
  return { invoices, vendors, active };
}

function KeyCap({ children }: { children: string }) {
  return (
    <kbd className="inline-flex items-center rounded-sm border bg-background px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
      {children}
    </kbd>
  );
}

/** Remounted on every open, so each use starts with an empty search. */
export function CommandPalette(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <PaletteInner key={String(props.open)} {...props} />;
}

function PaletteInner({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const { capabilities, organization } = useProfile();
  const locale = organization.locale;
  const mayInvoices = usePermission('invoice.view');
  const mayVendors = usePermission('vendor.view');
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listId = useId();
  const term = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const { invoices, vendors, active } = useResults(term, open, mayInvoices, mayVendors);

  const sections = useMemo<PaletteSection[]>(() => {
    const found: PaletteSection[] = [];
    const invoiceRows = invoices.data?.data.slice(0, RESULTS) ?? [];
    if (invoiceRows.length > 0) {
      found.push({
        title: 'Invoices',
        items: invoiceRows.map((invoice) => ({
          id: `inv-${invoice.id}`,
          label: invoiceName(invoice),
          hint: invoice.vendor?.name,
          icon: FileText,
          to: `/invoices/${invoice.id}`,
          status: invoice.displayStatus,
          amount: invoice.totalAmount === null ? undefined : invoiceTotal(invoice, locale),
        })),
      });
    }
    const vendorRows = vendors.data?.data.slice(0, RESULTS) ?? [];
    if (vendorRows.length > 0) {
      found.push({
        title: 'Vendors',
        items: vendorRows.map((vendor) => ({
          id: `ven-${vendor.id}`,
          label: vendor.name,
          hint: vendor.gstin ?? vendor.taxRegNo ?? undefined,
          icon: Store,
          to: `/vendors/${vendor.id}`,
        })),
      });
    }
    return [...staticSections(capabilities, query), ...found];
  }, [capabilities, locale, query, invoices.data, vendors.data]);

  const flat = sections.flatMap((section) => section.items);
  const current = Math.min(index, Math.max(0, flat.length - 1));

  const choose = (item: PaletteItem) => {
    onOpenChange(false);
    void navigate(item.to);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((flat.length + current + step) % Math.max(1, flat.length));
    } else if (event.key === 'Enter' && flat[current]) {
      event.preventDefault();
      choose(flat[current]);
    }
  };

  const searching = active && (invoices.isFetching || vendors.isFetching);
  let position = -1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-20 translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[600px]">
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <DialogDescription className="sr-only">
          Type to find a page, an action, an invoice or a vendor. Use the arrow keys and Enter.
        </DialogDescription>
        <div className="flex items-center gap-3 border-b px-4">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={flat[current] ? `${listId}-${flat[current].id}` : undefined}
            aria-label="Search pages, invoices and vendors"
            placeholder="Type a command or search (min 2 characters)…"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
          />
          {query !== '' && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                setIndex(0);
              }}
              className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
          <KeyCap>Esc</KeyCap>
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label="Results"
          className="max-h-[480px] divide-y overflow-y-auto"
        >
          {sections.map((section) => (
            <div key={section.title} role="group" aria-label={section.title} className="px-2 py-2">
              <p className="flex items-center justify-between px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <span>{section.title}</span>
                {['Invoices', 'Vendors'].includes(section.title) && (
                  <span className="font-medium normal-case tracking-normal tabular-nums">
                    {section.items.length} {section.items.length === 1 ? 'match' : 'matches'}
                  </span>
                )}
              </p>
              {section.items.map((item) => {
                position += 1;
                const selected = position === current;
                const at = position;
                return (
                  <div
                    key={item.id}
                    id={`${listId}-${item.id}`}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => setIndex(at)}
                    onClick={() => choose(item)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2 ${selected ? 'bg-info-soft' : ''}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <item.icon
                        aria-hidden
                        className={`size-4 shrink-0 ${selected ? 'text-primary' : 'text-muted-foreground'}`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{item.label}</span>
                          {item.status && <StatusChip status={item.status} />}
                        </div>
                        {item.hint && (
                          <div className="truncate text-xs text-muted-foreground">{item.hint}</div>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      {item.amount && <span className="text-sm font-medium tabular-nums">{item.amount}</span>}
                      {item.keys && (
                        <span className="flex items-center gap-1" aria-hidden="true">
                          {item.keys.map((key) => (
                            <KeyCap key={key}>{key}</KeyCap>
                          ))}
                        </span>
                      )}
                      {selected && <KeyCap>↵</KeyCap>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          {flat.length === 0 && (
            <p role="status" className="px-2 py-6 text-center text-sm text-muted-foreground">
              {searching ? 'Searching…' : 'Nothing found.'}
            </p>
          )}
          {searching && flat.length > 0 && (
            <p role="status" className="px-4 py-2 text-xs text-muted-foreground">
              Searching…
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-4 border-t bg-muted px-4 py-2.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-4" aria-hidden="true">
            <span className="flex items-center gap-1.5"><KeyCap>↑↓</KeyCap> Navigate</span>
            <span className="flex items-center gap-1.5"><KeyCap>↵</KeyCap> Open</span>
            <span className="flex items-center gap-1.5"><KeyCap>Esc</KeyCap> Close</span>
          </span>
          <span>Min 2 characters for search</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

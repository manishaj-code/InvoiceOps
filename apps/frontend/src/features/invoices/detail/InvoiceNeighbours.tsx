/** Previous and next invoice of the list the reader came from. */
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { api } from '@/services/api';
import type { InvoiceSummary } from '@/types/invoices';
import { invoiceKeys } from '../api';
import { PAGE_SIZE, parseListParams, toApiQuery, withChange, type ListParams } from '../list-params';
import { listState, readList, type ListContext } from './neighbours';

/** The page before or after, asked for only when the reader is at that edge. */
function useAdjacentPage(params: ListParams | null, step: -1 | 1, atEdge: boolean) {
  const target = params && { ...params, page: params.page + step };
  const enabled = atEdge && !!target && target.page >= 1;
  // The query is off until there is a real page to ask for.
  const request = target ?? parseListParams(new URLSearchParams());
  const { data } = useQuery({
    queryKey: invoiceKeys.list(request),
    queryFn: ({ signal }) =>
      api.getPage<InvoiceSummary>('/invoices', { query: toApiQuery(request), signal }),
    enabled,
  });
  if (!enabled || !target || !data?.data.length) return null;
  return {
    ids: data.data.map((invoice) => invoice.id),
    search: withChange(target, { page: target.page }).toString(),
  } satisfies ListContext;
}

function Step({
  label,
  id,
  list,
  children,
}: {
  label: string;
  id: string | undefined;
  list: ListContext;
  children: React.ReactNode;
}) {
  if (!id) {
    return (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {children}
      </Button>
    );
  }
  return (
    <Button variant="outline" size="icon" asChild>
      {/* Replaces the entry, so the browser's Back still returns to the list. */}
      <Link to={`/invoices/${id}`} state={listState(list.ids, list.search)} replace aria-label={label}>
        {children}
      </Link>
    </Button>
  );
}

export function InvoiceNeighbours({ invoiceId }: { invoiceId: string }) {
  const list = readList(useLocation().state);
  const index = list ? list.ids.indexOf(invoiceId) : -1;
  const params =
    list?.search === undefined ? null : parseListParams(new URLSearchParams(list.search));
  const before = useAdjacentPage(params, -1, index === 0);
  // Only a full page can have another one after it.
  const after = useAdjacentPage(
    params,
    1,
    !!list && index === list.ids.length - 1 && list.ids.length === PAGE_SIZE,
  );
  if (!list || index < 0) return null;

  const previous = index > 0 ? { list, id: list.ids[index - 1] } : before && { list: before, id: before.ids.at(-1) };
  const next =
    index < list.ids.length - 1
      ? { list, id: list.ids[index + 1] }
      : after && { list: after, id: after.ids[0] };
  const position = params
    ? `#${(params.page - 1) * PAGE_SIZE + index + 1} in list`
    : `${index + 1} of ${list.ids.length}`;

  return (
    <nav aria-label="Invoices in this list" className="flex items-center gap-1">
      <Step label="Previous invoice" id={previous?.id} list={previous?.list ?? list}>
        <ChevronLeft aria-hidden />
      </Step>
      <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {position}
      </span>
      <Step label="Next invoice" id={next?.id} list={next?.list ?? list}>
        <ChevronRight aria-hidden />
      </Step>
    </nav>
  );
}

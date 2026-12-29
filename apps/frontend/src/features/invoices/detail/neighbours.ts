/**
 * The list an invoice was opened from, carried in the router state so the detail page can step
 * to the previous and next one. An invoice opened by its address has no list.
 */
export interface ListContext {
  /** The invoices on the page the reader came from, in the order shown. */
  ids: string[];
  /** The invoice list's URL query; absent for a list without pages, such as the review queue. */
  search?: string;
}

export const listState = (ids: string[], search?: string) => ({ list: { ids, search } });

export function readList(state: unknown): ListContext | null {
  const list = (state as { list?: Partial<ListContext> } | null)?.list;
  if (!list || !Array.isArray(list.ids)) return null;
  if (list.search !== undefined && typeof list.search !== 'string') return null;
  return { ids: list.ids, search: list.search };
}

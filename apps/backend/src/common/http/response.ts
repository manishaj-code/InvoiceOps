/** Success envelope helpers (contracts §5). */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface SuccessBody<T, M = undefined> {
  data: T;
  meta?: M;
}

export function ok<T>(data: T): SuccessBody<T> {
  return { data };
}

export function paginated<T>(
  data: T[],
  meta: PageMeta,
): SuccessBody<T[], PageMeta> {
  return { data, meta };
}

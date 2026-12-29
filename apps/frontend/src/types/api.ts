/** Wire formats from docs/plan/00 §5. */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface SuccessEnvelope<T> {
  data: T;
  meta?: PageMeta;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

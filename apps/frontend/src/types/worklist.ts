/** Shapes returned by `GET /worklist` (docs/36). */
export type WorkLevel = 1 | 2 | 3 | 4 | 5;

export interface WorkItem {
  key: string;
  level: WorkLevel;
  title: string;
  subtitle: string | null;
  /** Why the item is on the list, or what blocks it. */
  reason: string;
  nextStep: string;
  /** The screen where the step is taken. */
  href: string;
  amount: string | null;
  currency: string | null;
}

export interface Worklist {
  items: WorkItem[];
  total: number;
  omitted: number;
  today: string;
}

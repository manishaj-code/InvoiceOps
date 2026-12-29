import type { Tone } from '@/components/app/status-tones';

/** One colour per tone, so a status reads the same in a chart as in a chip. */
export const TONE_FILL: Record<Tone, string> = {
  success: 'var(--chart-3)',
  warning: 'var(--chart-4)',
  danger: 'var(--chart-5)',
  info: 'var(--chart-1)',
  neutral: 'var(--neutral-ink)',
};

/** A chart with one series needs one hue; the axis names each bar. */
export const DEFAULT_FILL = 'var(--chart-1)';
export const TICK = { fontSize: 12, fill: 'var(--muted-foreground)' };
export const CHART_HEIGHT = 240;
export const BAR_SIZE = 24;

const compact = new Intl.NumberFormat('en', { notation: 'compact' });
export const compactNumber = (n: number) => compact.format(n);

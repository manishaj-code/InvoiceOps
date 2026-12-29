/** Design-token text pairs must meet WCAG AA (docs/ui-ux-redesign/05 §1). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest runs from apps/frontend.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`Token --${name} not found`);
  return match[1];
}

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('colour tokens', () => {
  const tones = ['success', 'warning', 'danger', 'info', 'neutral'];

  it.each(tones)('%s text is readable on its soft background', (tone) => {
    expect(ratio(token(`${tone}-ink`), token(`${tone}-soft`))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['foreground', 'background'],
    ['foreground', 'surface'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'surface'],
    ['primary-foreground', 'primary'],
    ['sidebar-foreground', 'sidebar'],
  ])('%s is readable on %s', (foreground, background) => {
    expect(ratio(token(foreground), token(background))).toBeGreaterThanOrEqual(4.5);
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseCents } from '@/utils/money';
import { checkAllocations, type AllocationDraft } from './allocation-math';
import { AllocationSummary } from './AllocationSummary';

const OUTSTANDING = new Map([['inv1', '300.00']]);

function show(amount: string, rows: AllocationDraft[]) {
  const available = parseCents(amount);
  const check = checkAllocations(available, rows, OUTSTANDING, { allow: false, reason: '' });
  render(<AllocationSummary available={available} check={check} currency="USD" locale="en-US" />);
}

describe('AllocationSummary', () => {
  it('shows the figures that allocation-math produces', () => {
    show('500.00', [{ key: 0, invoiceId: 'inv1', amount: '200.00' }]);
    const summary = screen.getByRole('region', { name: 'Allocation summary' });
    expect(summary.textContent).toContain('$500.00');
    expect(summary.textContent).toContain('$200.00');
    expect(summary.textContent).toContain('$300.00');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('20000');
  });

  it('shows dashes until the amount is a valid number', () => {
    show('', []);
    const summary = screen.getByRole('region', { name: 'Allocation summary' });
    expect(summary.textContent).toContain('Payment amount—');
    expect(summary.textContent).toContain('Left unallocated—');
  });

  it('flags an overpayment and a blocked allocation', () => {
    show('900.00', [{ key: 0, invoiceId: 'inv1', amount: '400.00' }]);
    expect(screen.getByText('Includes an overpayment')).toBeTruthy();
    expect(screen.getByText('Needs attention before saving')).toBeTruthy();
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/button';
import {
  APPROVAL_STATUS_VALUES,
  JOB_STATUS_VALUES,
  PAYMENT_STATUS_VALUES,
  PROCESSING_STATUS_VALUES,
  REVIEW_STATUS_VALUES,
  VALIDATION_STATUS_VALUES,
} from '@/types/enums';
import { Callout } from './Callout';
import { lifecycleSteps } from './LifecycleStepper';
import { Money } from './Money';
import { StatusChip } from './StatusChip';
import { STATUS_TONES, TONE_CLASSES } from './status-tones';

describe('status tones', () => {
  it('give every value of every status enum an explicit tone', () => {
    const all = [
      ...PROCESSING_STATUS_VALUES,
      ...REVIEW_STATUS_VALUES,
      ...APPROVAL_STATUS_VALUES,
      ...PAYMENT_STATUS_VALUES,
      ...VALIDATION_STATUS_VALUES,
      ...JOB_STATUS_VALUES,
    ];
    const missing = all.filter((value) => !(value in STATUS_TONES));
    expect(missing).toEqual([]);
  });

  it('defines classes for every tone', () => {
    for (const tone of Object.values(STATUS_TONES)) expect(TONE_CLASSES[tone]).toBeTruthy();
  });
});

describe('StatusChip', () => {
  it('spells the status out and exposes its tone', () => {
    render(<StatusChip status="NEEDS_REVIEW" />);
    const chip = screen.getByText('Needs review').closest('[data-slot="status-chip"]');
    expect(chip?.getAttribute('data-tone')).toBe('warning');
  });

  it('shows an unknown value as neutral text instead of failing', () => {
    render(<StatusChip status="SOMETHING_NEW" />);
    const chip = screen.getByText('Something new').closest('[data-slot="status-chip"]');
    expect(chip?.getAttribute('data-tone')).toBe('neutral');
  });
});

describe('lifecycleSteps', () => {
  const base = {
    processing: 'SUCCEEDED',
    review: 'NOT_REVIEWED',
    approval: 'PENDING',
    payment: 'UNPAID',
  } as const;
  const states = (input: Parameters<typeof lifecycleSteps>[0]) =>
    lifecycleSteps(input).map((step) => step.state);

  it('marks the first open step as current', () => {
    expect(states(base)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming']);
  });

  it('stops at processing when extraction failed', () => {
    expect(states({ ...base, processing: 'FAILED' })).toEqual([
      'done',
      'blocked',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
  });

  it('shows a rejection on the approval step', () => {
    const steps = lifecycleSteps({ ...base, review: 'REVIEWED', approval: 'REJECTED' });
    expect(steps[3]).toEqual({ label: 'Rejected', state: 'blocked' });
  });

  it('completes every step for a paid invoice', () => {
    const steps = lifecycleSteps({
      processing: 'SUCCEEDED',
      review: 'REVIEWED',
      approval: 'APPROVED',
      payment: 'PAID',
    });
    expect(steps.every((step) => step.state === 'done')).toBe(true);
  });
});

describe('Money', () => {
  it('formats with a currency and labels an amount that has none', () => {
    const { rerender } = render(<Money value="1234.50" currency="USD" locale="en-US" />);
    expect(screen.getByText('$1,234.50')).toBeDefined();
    rerender(<Money value="1234.50" currency={null} locale="en-US" />);
    expect(screen.getByText('1,234.50 (no currency)')).toBeDefined();
    rerender(<Money value={null} currency="USD" locale="en-US" />);
    expect(screen.getByText('—')).toBeDefined();
  });
});

describe('Callout', () => {
  it('announces danger immediately and everything else politely', () => {
    const { rerender } = render(<Callout tone="danger">Broke</Callout>);
    expect(screen.getByRole('alert').textContent).toBe('Broke');
    rerender(<Callout tone="info">FYI</Callout>);
    expect(screen.getByRole('status').textContent).toBe('FYI');
  });
});

describe('Button loading', () => {
  it('is disabled and busy while loading', () => {
    render(<Button loading>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
  });
});

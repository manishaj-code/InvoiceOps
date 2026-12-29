import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StepIndicator } from './StepIndicator';

const STEPS = ['Upload', 'Map columns', 'Import'] as const;

describe('StepIndicator', () => {
  it('marks earlier steps done and the current one as the current step', () => {
    render(<StepIndicator label="Steps" steps={STEPS} current={1} />);
    const items = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
    expect(items[0].textContent).toContain('(done)');
    expect(items[1].getAttribute('aria-current')).toBe('step');
    expect(items[2].getAttribute('aria-current')).toBeNull();
    expect(items[2].textContent).not.toContain('(done)');
  });

  it('marks every step done once the current step is past the last', () => {
    render(<StepIndicator label="Steps" steps={STEPS} current={STEPS.length} />);
    const items = screen.getAllByRole('listitem');
    expect(items.every((item) => item.textContent?.includes('(done)'))).toBe(true);
    expect(items.some((item) => item.getAttribute('aria-current') === 'step')).toBe(false);
  });
});

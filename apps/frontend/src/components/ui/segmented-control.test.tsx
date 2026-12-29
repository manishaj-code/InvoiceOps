import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from './segmented-control';

const OPTIONS = [
  { value: 'chart', label: 'Chart' },
  { value: 'table', label: 'Table' },
] as const;

describe('SegmentedControl', () => {
  it('marks the chosen option as pressed and reports a change', () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="View" options={OPTIONS} value="chart" onChange={onChange} />);

    const group = screen.getByRole('group', { name: 'View' });
    expect(group.querySelector('[aria-pressed="true"]')?.textContent).toBe('Chart');

    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(onChange).toHaveBeenCalledWith('table');
  });
});

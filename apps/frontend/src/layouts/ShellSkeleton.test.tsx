import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ShellSkeleton } from './ShellSkeleton';

describe('ShellSkeleton', () => {
  it('announces one named busy region and hides its shapes from assistive technology', () => {
    const { container } = render(<ShellSkeleton />);
    const region = screen.getByRole('status', { name: 'Loading your account' });
    expect(region.getAttribute('aria-busy')).toBe('true');
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

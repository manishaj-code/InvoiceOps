import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DuplicateBadge } from './DuplicateBadge';

const NONE = { pending: 0, confirmed: 0, copies: 0 };

afterEach(cleanup);

describe('DuplicateBadge', () => {
  it.each([
    ['the confirmed copy', { confirmed: 1 }, 'Duplicate'],
    ['either side of an open question', { pending: 1 }, 'Possible duplicate'],
    ['the original of a confirmed copy', { copies: 1 }, 'Has duplicate copy'],
  ])('labels %s', (_label, counts, text) => {
    render(<DuplicateBadge duplicates={{ ...NONE, ...counts }} />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('shows nothing without a match', () => {
    const { container } = render(<DuplicateBadge duplicates={NONE} />);
    expect(container.textContent).toBe('');
  });
});

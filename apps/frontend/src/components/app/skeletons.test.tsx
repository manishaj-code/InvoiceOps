import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  CardGridSkeleton,
  CardSkeleton,
  ChartGridSkeleton,
  DetailSkeleton,
  FormSkeleton,
  ListSkeleton,
  StatGridSkeleton,
  TableSkeleton,
} from './skeletons';

describe('loading skeletons', () => {
  it('announce one named busy region each', () => {
    render(
      <>
        <CardSkeleton label="Loading card" />
        <StatGridSkeleton label="Loading stats" />
        <ChartGridSkeleton label="Loading charts" />
        <CardGridSkeleton label="Loading grid" />
        <FormSkeleton label="Loading form" />
        <DetailSkeleton label="Loading detail" />
        <ListSkeleton label="Loading list" />
      </>,
    );
    for (const name of [
      'Loading card',
      'Loading stats',
      'Loading charts',
      'Loading grid',
      'Loading form',
      'Loading detail',
      'Loading list',
    ]) {
      expect(screen.getByRole('status', { name }).getAttribute('aria-busy')).toBe('true');
    }
  });

  it('hides the placeholder shapes from assistive technology', () => {
    render(<CardSkeleton label="Loading card" />);
    const region = screen.getByRole('status', { name: 'Loading card' });
    expect(region.querySelector('[data-slot="skeleton"]')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('keeps real column headings and draws the requested number of rows', () => {
    const { container } = render(
      <TableSkeleton
        label="Loading table"
        rows={3}
        columns={[
          { header: 'Invoice' },
          { header: 'Total', align: 'right' },
          { header: 'Stage', pill: true },
        ]}
      />,
    );
    expect(screen.getByText('Invoice').textContent).toBe('Invoice');
    expect(screen.getByText('Total').className).toContain('text-right');
    // Three rows of three bars each, plus nothing from the heading row.
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(9);
  });
});

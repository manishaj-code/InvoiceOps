import { useState } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useProfile } from '@/features/auth/auth-context';
import type { DashboardFilterValues, DashboardTrends } from '@/types/dashboard';
import { ChartCard } from './ChartCard';
import { chartSpecs, currenciesOf } from './chart-data';

export function ChartsSection({
  trends,
  filters,
}: {
  trends: DashboardTrends;
  filters: DashboardFilterValues;
}) {
  const { organization } = useProfile();
  const [chosen, setChosen] = useState('');
  const currencies = currenciesOf(trends);
  // Amount charts show one currency at a time; currencies are never summed.
  const currency = currencies.includes(chosen)
    ? chosen
    : currencies.includes(organization.baseCurrency)
      ? organization.baseCurrency
      : (currencies[0] ?? '');

  const currencyToggle = (
    <SegmentedControl
      appearance="compact"
      label="Currency for amount charts"
      options={currencies.map((code) => ({ value: code, label: code }))}
      value={currency}
      onChange={setChosen}
    />
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {chartSpecs(trends, currency, organization.locale, filters).map((spec) => (
        <ChartCard
          key={spec.title}
          spec={spec}
          actions={spec.currencyControl && currencies.length > 1 ? currencyToggle : undefined}
        />
      ))}
    </div>
  );
}

import { SegmentedControl } from '@/components/ui/segmented-control';
import { enumLabel } from '@/utils/format';
import { DISPLAY_STATUS_OPTIONS, type ListParams } from './list-params';

type Tab = ListParams['displayStatus'] | 'ALL';

const TABS = [
  { value: 'ALL', label: 'All' },
  ...DISPLAY_STATUS_OPTIONS.map((status) => ({ value: status, label: enumLabel(status) })),
] as const;

/**
 * The display status as tabs. Counts are not shown: the dashboard's status counts follow
 * the dashboard's own filters, so they would not match what this list returns.
 */
export function StatusTabs({
  value,
  onChange,
}: {
  value: ListParams['displayStatus'];
  onChange: (status: ListParams['displayStatus']) => void;
}) {
  return (
    <SegmentedControl<Tab>
      label="Status"
      options={TABS}
      value={value === '' ? 'ALL' : value}
      onChange={(tab) => onChange(tab === 'ALL' ? '' : tab)}
    />
  );
}

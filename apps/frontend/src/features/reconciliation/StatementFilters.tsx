import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { TXN_RECON_STATE_VALUES, type TxnReconState } from '@/types/enums';
import { FINDING_CODES, type ReconSummary } from '@/types/reconciliation';
import { FINDINGS } from './presentation';

/** Short tab names for the row states (a suggested row is one waiting for review). */
const STATE_TAB_LABEL: Record<TxnReconState, string> = {
  MATCHED: 'Matched',
  PARTIALLY_MATCHED: 'Part matched',
  SUGGESTED: 'To review',
  UNMATCHED: 'Unmatched',
};

/** Which rows of the statement are listed, and in what order. */
export function StatementFilters({
  summary,
  state,
  category,
  sort,
  text,
  onChange,
  onText,
}: {
  summary: ReconSummary;
  state: string;
  category: string;
  sort: string;
  text: string;
  onChange: (key: 'state' | 'category' | 'sort', value: string) => void;
  onText: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
      <SegmentedControl<string>
        label="State"
        options={[
          { value: '', label: `All (${summary.transactions})` },
          ...TXN_RECON_STATE_VALUES.map((value) => ({
            value,
            label: `${STATE_TAB_LABEL[value]} (${summary.byState[value]})`,
          })),
        ]}
        value={state}
        onChange={(value) => onChange('state', value)}
      />
      <NativeSelect
        aria-label="Exception filter"
        className="w-32 max-sm:w-full"
        value={category}
        onChange={(event) => onChange('category', event.target.value)}
      >
        <option value="">Any result</option>
        {FINDING_CODES.map((code) => (
          <option key={code} value={code}>
            {FINDINGS[code].label} ({summary.byCategory[code]})
          </option>
        ))}
      </NativeSelect>
      <Input
        type="search"
        aria-label="Search transactions"
        placeholder="Search rows"
        title="Search by text, amount, vendor or invoice"
        className="w-64 max-sm:w-full xl:w-auto xl:min-w-32 xl:flex-1"
        maxLength={100}
        value={text}
        onChange={(event) => onText(event.target.value)}
      />
      <NativeSelect
        aria-label="Sort transactions"
        className="w-32 max-sm:w-full"
        value={sort}
        onChange={(event) => onChange('sort', event.target.value)}
      >
        <option value="">Oldest first</option>
        <option value="date:desc">Newest first</option>
        <option value="amount:desc">Largest money out first</option>
        <option value="amount:asc">Largest money in first</option>
      </NativeSelect>
    </div>
  );
}

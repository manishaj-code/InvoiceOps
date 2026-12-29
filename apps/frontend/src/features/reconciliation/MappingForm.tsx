import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  DATE_FORMATS,
  type ColumnMapping,
  type DateFormat,
  type SignMeaning,
} from '@/types/reconciliation';
import { COLUMN_LABELS } from './mapping';

export function MappingForm({
  headers,
  mapping,
  onChange,
}: {
  headers: string[];
  mapping: ColumnMapping;
  onChange: (mapping: ColumnMapping) => void;
}) {
  const set = (change: Partial<ColumnMapping>) => onChange({ ...mapping, ...change });

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {COLUMN_LABELS.map(([field, label]) => (
        <div key={field} className="space-y-1">
          <Label htmlFor={`map-${field}`}>{label}</Label>
          <NativeSelect
            id={`map-${field}`}
            value={mapping[field] ?? ''}
            onChange={(event) => set({ [field]: event.target.value })}
          >
            <option value="">Not in this file</option>
            {headers.map((header) => (
              <option key={header} value={header}>
                {header}
              </option>
            ))}
          </NativeSelect>
        </div>
      ))}
      <div className="space-y-1">
        <Label htmlFor="map-date-format">Date format</Label>
        <NativeSelect
          id="map-date-format"
          value={mapping.dateFormat ?? ''}
          onChange={(event) => set({ dateFormat: event.target.value as DateFormat })}
        >
          <option value="">Choose a format</option>
          {DATE_FORMATS.map((format) => (
            <option key={format} value={format}>
              {format}
            </option>
          ))}
        </NativeSelect>
      </div>
      {mapping.amount && (
        <div className="space-y-1">
          <Label htmlFor="map-sign">Sign of the amount</Label>
          <NativeSelect
            id="map-sign"
            value={mapping.amountSignMeaning ?? ''}
            onChange={(event) => set({ amountSignMeaning: event.target.value as SignMeaning })}
          >
            <option value="">Choose what it means</option>
            <option value="negative_is_debit">Negative is money out</option>
            <option value="positive_is_debit">Positive is money out</option>
          </NativeSelect>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="map-default-currency">Currency if the file has none</Label>
        <Input
          id="map-default-currency"
          maxLength={3}
          placeholder="Organization currency"
          value={mapping.defaultCurrency ?? ''}
          onChange={(event) => set({ defaultCurrency: event.target.value.toUpperCase() })}
        />
      </div>
    </div>
  );
}

import { Columns3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { OPTIONAL_COLUMNS, type OptionalColumn } from './invoice-row';

/** Lets the user bring back the separate processing, review and approval columns. */
export function ColumnsMenu({
  shown,
  onChange,
}: {
  shown: ReadonlySet<OptionalColumn>;
  onChange: (next: ReadonlySet<OptionalColumn>) => void;
}) {
  const toggle = (key: OptionalColumn, on: boolean) => {
    const next = new Set(shown);
    if (on) next.add(key);
    else next.delete(key);
    onChange(next);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Columns3 aria-hidden />
          Columns
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Extra columns</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {OPTIONAL_COLUMNS.map(([key, label]) => (
          <DropdownMenuCheckboxItem
            key={key}
            checked={shown.has(key)}
            onCheckedChange={(on) => toggle(key, on === true)}
          >
            {label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

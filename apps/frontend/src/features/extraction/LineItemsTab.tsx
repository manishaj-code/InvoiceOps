import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ExtractedLine, Extraction } from "@/types/extraction";
import { ConfidencePill } from "./ConfidencePill";
import {
  lineOrigin,
  moneyText,
  sourceLabel,
  type Thresholds,
} from "./presentation";
import { cellSourceId, type Selection } from "./sources";
import { useReveal } from "./use-reveal";

/** `cellType` is the provider cell the value was read from, if any. */
const COLUMNS = [
  { key: "description", label: "Description", cellType: "ITEM", money: false },
  { key: "quantity", label: "Qty", cellType: "QUANTITY", money: false },
  { key: "unit", label: "Unit", cellType: null, money: false },
  {
    key: "unitPrice",
    label: "Unit price",
    cellType: "UNIT_PRICE",
    money: "exact",
  },
  { key: "discount", label: "Discount", cellType: null, money: true },
  { key: "taxRate", label: "Tax %", cellType: null, money: false },
  { key: "taxAmount", label: "Tax", cellType: null, money: true },
  { key: "lineTotal", label: "Line total", cellType: "PRICE", money: true },
] as const;

interface Props {
  extraction: Extraction;
  currency: string | null;
  locale: string;
  thresholds: Thresholds;
  selection: Selection | null;
  onSelect: (id: string) => void;
}

function SourceButton({
  id,
  label,
  selection,
  onSelect,
  children,
}: {
  id: string;
  label: string;
  selection: Selection | null;
  onSelect: (id: string) => void;
  children: React.ReactNode;
}) {
  const selected = selection?.id === id;
  const ref = useReveal<HTMLButtonElement>(
    selected && selection.from === "viewer" ? String(selection.nonce) : null,
  );
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={() => onSelect(id)}
      className={`rounded px-1 text-left underline decoration-dotted underline-offset-4 focus-visible:ring-2 ${
        selected ? "bg-primary/15" : "hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}

function LineRow({
  line,
  columns,
  extraction,
  currency,
  locale,
  thresholds,
  selection,
  onSelect,
}: Props & {
  line: ExtractedLine;
  columns: readonly (typeof COLUMNS)[number][];
}) {
  return (
    <TableRow>
      <TableCell className="align-top tabular-nums">
        {line.bbox ? (
          <SourceButton
            id={line.id}
            label={`Show source of line ${line.lineNo}`}
            selection={selection}
            onSelect={onSelect}
          >
            {line.lineNo}
          </SourceButton>
        ) : (
          line.lineNo
        )}
      </TableCell>
      {columns.map((column) => {
        const value = line[column.key];
        const cell = line.cells?.find((c) => c.type === column.cellType);
        const text =
          value === null
            ? "—"
            : column.money
              ? moneyText(value, currency, locale, column.money === "exact")
              : value;
        return (
          <TableCell
            key={column.key}
            className={`align-top ${column.key === "description" ? "min-w-40 whitespace-normal" : "tabular-nums"}`}
          >
            {cell?.bbox ? (
              <SourceButton
                id={cellSourceId(line, cell)}
                label={`Show source of line ${line.lineNo} ${column.label}: ${text}`}
                selection={selection}
                onSelect={onSelect}
              >
                {text}
              </SourceButton>
            ) : (
              text
            )}
          </TableCell>
        );
      })}
      <TableCell className="align-top text-xs">
        <div className="flex flex-col items-start gap-1">
          <ConfidencePill score={line.confidence} thresholds={thresholds} />
          <span className="text-muted-foreground">
            {sourceLabel(
              line.source,
              extraction.providerMode,
              lineOrigin(line.cells),
            )}
          </span>
          {line.reviewRequired && (
            <span className="text-warning-ink">Needs review</span>
          )}
          {!line.bbox && (
            <span className="text-muted-foreground">
              Source location unavailable
            </span>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

export function LineItemsTab(props: Props) {
  const { lineItems } = props.extraction;
  if (lineItems.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No line items were extracted.
      </p>
    );
  }
  // Columns no line has a value for would only add scrolling.
  const columns = COLUMNS.filter((column) =>
    lineItems.some((line) => line[column.key] !== null),
  );
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>#</TableHead>
            {columns.map((column) => (
              <TableHead key={column.key}>{column.label}</TableHead>
            ))}
            <TableHead>Provider signal</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lineItems.map((line) => (
            <LineRow key={line.id} line={line} columns={columns} {...props} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

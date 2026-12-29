/** The extracted fields and lines of one invoice, as every card in the chat shows them. */
import type { ReactNode } from "react";
import { Money } from "@/components/app/Money";
import { fieldLabel } from "@/features/extraction/presentation";
import type { DetailField, DetailLine } from "@/types/assistant";

const DASH = "—";

/** A collapsible part of a card. */
export function Section({
  title,
  open,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="rounded-lg border bg-card px-3 py-2">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="space-y-1 pt-2">{children}</div>
    </details>
  );
}

export function Rows({
  items,
}: {
  items: { key: string; content: ReactNode }[];
}) {
  if (items.length === 0)
    return <p className="text-muted-foreground">None recorded.</p>;
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.key} className="flex flex-wrap gap-x-3 py-1 break-words">
          {item.content}
        </li>
      ))}
    </ul>
  );
}

/** Every field with its confidence; a value without a score says so, none is made up. */
export function ExtractedFields({ fields }: { fields: DetailField[] }) {
  return (
    <Rows
      items={fields.map((field) => ({
        key: field.fieldKey,
        content: (
          <>
            <span className="text-muted-foreground">
              {fieldLabel(field.fieldKey)}
            </span>
            <span className="min-w-0 flex-1">{field.value ?? DASH}</span>
            <span className="text-muted-foreground">
              {field.confidence === null ? "no score" : `${field.confidence}%`}
              {field.reviewRequired ? " · check" : ""}
            </span>
          </>
        ),
      }))}
    />
  );
}

export function LineItems({
  lines,
  currency,
  locale,
}: {
  lines: DetailLine[];
  currency: string | null;
  locale: string;
}) {
  return (
    <Rows
      items={lines.map((line) => ({
        key: String(line.lineNo),
        content: (
          <>
            <span className="min-w-0 flex-1">
              {line.description ?? "No description"}
            </span>
            {line.quantity && (
              <span>
                {line.quantity} {line.unit ?? ""}
              </span>
            )}
            <Money value={line.lineTotal} currency={currency} locale={locale} />
          </>
        ),
      }))}
    />
  );
}

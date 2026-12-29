import { Link } from "react-router";
import { Money } from "@/components/app/Money";
import type { ChatCard, DuplicateComparison } from "@/types/assistant-chat";

type Duplicates = Extract<ChatCard, { type: "duplicates" }>;
type Side = DuplicateComparison["matches"][number]["matched"];

const DECISION: Record<string, string> = {
  PENDING: "Waiting for a decision",
  CONFIRMED_DUPLICATE: "Confirmed duplicate",
};

/** The two invoices next to each other, with why they were put together. */
function Pair({
  subject,
  match,
  locale,
}: {
  subject: DuplicateComparison["subject"];
  match: DuplicateComparison["matches"][number];
  locale: string;
}) {
  const sides: Side[] = [subject, match.matched];
  const rows = [
    ["Invoice number", (side: Side) => side.invoiceNumber ?? "—"],
    ["Vendor", (side: Side) => side.vendorName ?? "—"],
    ["Invoice date", (side: Side) => side.invoiceDate ?? "—"],
    [
      "Total",
      (side: Side) => (
        <Money
          value={side.totalAmount}
          currency={side.currency}
          locale={locale}
        />
      ),
    ],
  ] as const;
  return (
    <div className="space-y-2 rounded-lg border bg-card p-3">
      <p className="font-medium">
        {DECISION[match.decision] ?? match.decision}
      </p>
      <table className="w-full table-fixed text-left break-words">
        <caption className="sr-only">
          Possible duplicate of {subject.invoiceNumber ?? subject.fileName}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="pr-2 font-medium">
              <span className="sr-only">Value</span>
            </th>
            {["This invoice", "Matched invoice"].map((heading) => (
              <th key={heading} scope="col" className="pr-2 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-t align-top">
              <th
                scope="row"
                className="py-1 pr-2 font-normal text-muted-foreground"
              >
                {label}
              </th>
              {sides.map((side, index) => (
                <td key={index} className="py-1 pr-2">
                  {value(side)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>{match.reasons.join(" · ")}</p>
      <p className="flex flex-wrap gap-3">
        <Link className="underline" to={`/invoices/${subject.invoiceId}`}>
          Decide on the invoice page
        </Link>
        <Link className="underline" to={`/invoices/${match.matched.invoiceId}`}>
          Open the matched invoice
        </Link>
      </p>
    </div>
  );
}

export function DuplicatesCard({
  card,
  locale,
}: {
  card: Duplicates;
  locale: string;
}) {
  return (
    <section aria-label="Possible duplicates" className="space-y-2 text-sm">
      {card.comparisons.flatMap(({ subject, matches }) =>
        matches.map((match) => (
          <Pair
            key={`${subject.invoiceId}-${match.matched.invoiceId}-${match.kind}`}
            subject={subject}
            match={match}
            locale={locale}
          />
        )),
      )}
    </section>
  );
}

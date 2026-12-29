/** The records behind a figure, as a table; shown only when the question asked for them. */
import { Link } from "react-router";
import type { KpiRecord } from "@/types/assistant-chat";
import { formatDate, formatMoney } from "@/utils/format";

const recordLink = (record: KpiRecord): string =>
  record.kind === "transaction"
    ? `/reconciliation/${record.statementId}`
    : `/invoices/${record.invoiceId}`;

const HEADINGS: Record<KpiRecord["kind"], [string, string]> = {
  invoice: ["Invoice", "Vendor"],
  payment: ["Payment", "Invoice"],
  transaction: ["Transaction", "Description"],
};

const DATE_HEADING: Record<KpiRecord["dateLabel"], string> = {
  due: "Due date",
  dated: "Invoice date",
  paid: "Payment date",
  on: "Date",
};

export function KpiRecordsTable({
  records,
  locale,
}: {
  records: KpiRecord[];
  locale: string;
}) {
  const [first] = records;
  const [reference, detail] = HEADINGS[first.kind];
  return (
    <div className="overflow-x-auto">
      <table
        aria-label="Records behind this figure"
        className="w-full text-left text-xs"
      >
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-1 pr-3 font-medium">
              {reference}
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              {detail}
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              {DATE_HEADING[first.dateLabel]}
            </th>
            <th scope="col" className="py-1 text-right font-medium">
              Amount
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {records.map((record) => (
            <tr key={record.id}>
              <td className="py-1 pr-3">
                <Link
                  className="underline underline-offset-2"
                  to={recordLink(record)}
                >
                  {record.title}
                </Link>
              </td>
              <td className="py-1 pr-3 text-muted-foreground">
                {record.subtitle ?? ""}
              </td>
              <td className="py-1 pr-3 whitespace-nowrap">
                {record.date ? formatDate(record.date, locale) : "No date"}
              </td>
              <td className="py-1 text-right tabular-nums">
                {record.amount !== null && record.currency
                  ? formatMoney(record.amount, record.currency, locale)
                  : (record.amount ?? "")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

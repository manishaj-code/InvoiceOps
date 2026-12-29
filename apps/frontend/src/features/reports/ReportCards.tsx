import { ChartColumn } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/card';
import type { ReportInfo } from '@/types/reports';
import { reportDescription } from './report-descriptions';

/** The reports the signed-in role may open, as cards. */
export function ReportCards({ catalog }: { catalog: ReportInfo[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {catalog.map((report) => (
        <li key={report.type}>
          <Link
            to={`/reports?report=${encodeURIComponent(report.type)}`}
            className="block h-full rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Card className="h-full flex-row items-start gap-3 px-4 py-4 transition-shadow hover:shadow-md">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info-ink">
                <ChartColumn aria-hidden className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="font-medium">{report.title}</p>
                {reportDescription(report.type) && (
                  <p className="text-sm text-muted-foreground">{reportDescription(report.type)}</p>
                )}
                <span aria-hidden className="mt-2 inline-block text-sm font-medium text-primary">
                  Open
                </span>
              </div>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}

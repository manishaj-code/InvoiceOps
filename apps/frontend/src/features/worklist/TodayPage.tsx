/** Today's work in order, each item with the screen where its next step is taken. */
import { CircleCheck } from "lucide-react";
import { Link } from "react-router";
import { EmptyState } from "@/components/app/EmptyState";
import { LoadError } from "@/components/app/LoadError";
import { Money } from "@/components/app/Money";
import { ListSkeleton } from "@/components/app/skeletons";
import { TableCard } from "@/components/app/TableCard";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { useProfile } from "@/features/auth/auth-context";
import type { WorkItem, WorkLevel, Worklist } from "@/types/worklist";
import { useWorklist } from "./api";

const LEVELS: Record<WorkLevel, string> = {
  1: "Act now",
  2: "Due soon",
  3: "Failed or blocked",
  4: "Bank rows",
  5: "When you have time",
};

function Row({
  item,
  position,
  locale,
}: {
  item: WorkItem;
  position: number;
  locale: string;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
      <span
        aria-hidden
        className="w-6 text-sm text-muted-foreground tabular-nums"
      >
        {position}
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium break-words">
          {item.title}
          {item.subtitle && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {item.subtitle}
            </span>
          )}
        </p>
        <p className="text-sm break-words text-muted-foreground">
          {item.reason}
        </p>
      </div>
      {item.amount !== null && (
        <span className="text-sm font-medium">
          <Money value={item.amount} currency={item.currency} locale={locale} />
        </span>
      )}
      <Button
        asChild
        size="sm"
        variant={item.level === 1 ? "default" : "outline"}
      >
        <Link to={item.href} aria-label={`${item.nextStep}: ${item.title}`}>
          {item.nextStep}
        </Link>
      </Button>
    </li>
  );
}

function List({ work, locale }: { work: Worklist; locale: string }) {
  const levels = [...new Set(work.items.map((item) => item.level))];
  return (
    <div className="space-y-4">
      {levels.map((level) => (
        <section key={level} aria-label={LEVELS[level]} className="space-y-2">
          <h2 className="text-base font-semibold">{LEVELS[level]}</h2>
          <TableCard>
            <ol className="divide-y">
              {work.items.map(
                (item, index) =>
                  item.level === level && (
                    <Row
                      key={item.key}
                      item={item}
                      position={index + 1}
                      locale={locale}
                    />
                  ),
              )}
            </ol>
          </TableCard>
        </section>
      ))}
      {work.omitted > 0 && (
        <p className="text-sm text-muted-foreground">
          {work.omitted} more {work.omitted === 1 ? "item is" : "items are"} not
          shown. They appear as these are done.
        </p>
      )}
    </div>
  );
}

export function TodayPage() {
  const { organization } = useProfile();
  const { data, error, refetch } = useWorklist();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Daily Operations"
        description="Your work, most urgent first."
        count={data?.total}
      />
      {error ? (
        <LoadError
          title="Could not load your work"
          error={error}
          onRetry={() => void refetch()}
        />
      ) : !data ? (
        <ListSkeleton label="Loading your work" />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="Nothing needs you today"
          description="Items appear here when there is something to do."
        >
          <Button asChild variant="outline">
            <Link to="/invoices">View all invoices</Link>
          </Button>
        </EmptyState>
      ) : (
        <List work={data} locale={organization.locale} />
      )}
    </div>
  );
}

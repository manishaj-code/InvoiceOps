/** The tabs of the data column: extracted values, checks, payments and history. */
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConfidenceTab } from '@/features/extraction/ConfidenceTab';
import type { Editing } from '@/features/extraction/FieldEditor';
import type { RowContext } from '@/features/extraction/FieldRow';
import { FieldsTab } from '@/features/extraction/FieldsTab';
import { LinesPanel } from '@/features/extraction/LinesPanel';
import { InvoicePaymentsPanel } from '@/features/payments/InvoicePaymentsPanel';
import { DuplicatePanel } from '@/features/review/DuplicatePanel';
import { ValidationPanel } from '@/features/review/ValidationPanel';
import type { Extraction } from '@/types/extraction';
import type { InvoiceDetail } from '@/types/invoices';
import type { RuleResult } from '@/types/review';
import { ActivityTab } from './ActivityTab';

const TABS = [
  ['fields', 'Extracted fields'],
  ['lines', 'Line items'],
  ['validation', 'Validation'],
  ['duplicates', 'Duplicates'],
  ['payments', 'Payments'],
  ['activity', 'Activity'],
  ['confidence', 'Confidence'],
] as const;

export type Tab = (typeof TABS)[number][0];

function NotExtracted({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
      <p className="font-medium text-foreground">Not extracted yet</p>
      {!invoice.document && <p>Demo seed records are not extracted from a document.</p>}
    </div>
  );
}

const hasValues = (extraction: Extraction) =>
  extraction.fields.length > 0 || extraction.lineItems.length > 0;

/** A count on a tab, only when there is something to do. */
function Count({ value }: { value: number }) {
  return value > 0 ? (
    <span className="ml-1.5 rounded-full bg-warning-soft px-1.5 text-xs text-warning-ink tabular-nums">
      {value}
    </span>
  ) : null;
}

export interface DetailTabsProps {
  invoice: InvoiceDetail;
  extraction: Extraction | undefined;
  extractionError: Error | null;
  onRetryExtraction: () => void;
  /** Failed rules; undefined until the checks have loaded. */
  issues: RuleResult[];
  editing: Editing | null;
  mayCorrect: boolean;
  maySeePayments: boolean;
  /** Row context shared by the fields and line tabs (everything but `editing`). */
  shared: Omit<RowContext, 'editing'>;
  tab: Tab;
  onTabChange: (tab: Tab) => void;
  onShowTarget: (fieldKey: string) => void;
}

export function DetailTabs({
  invoice,
  extraction,
  extractionError,
  onRetryExtraction,
  issues,
  editing,
  mayCorrect,
  maySeePayments,
  shared,
  tab,
  onTabChange,
  onShowTarget,
}: DetailTabsProps) {
  const tabs = TABS.filter(([value]) => value !== 'payments' || maySeePayments);
  const processed = invoice.processingStatus === 'SUCCEEDED';
  const counts: Partial<Record<Tab, number>> = {
    validation: issues.length,
    duplicates: invoice.duplicates.pending,
  };

  const extractionPanel = (
    content: (data: Extraction) => React.ReactNode,
    // A processed invoice with nothing read can still be filled in by hand.
    fillable = false,
  ) => {
    if (!extraction) {
      return extractionError ? (
        <ErrorState error={extractionError} onRetry={onRetryExtraction} />
      ) : (
        <LoadingState label="Loading extracted data" />
      );
    }
    return hasValues(extraction) || fillable ? (
      content(extraction)
    ) : (
      <NotExtracted invoice={invoice} />
    );
  };

  return (
    <Tabs value={tab} onValueChange={(value) => onTabChange(value as Tab)}>
      <TabsList
        variant="line"
        className="w-full flex-wrap justify-start gap-0 group-data-[orientation=horizontal]/tabs:h-auto"
      >
        {tabs.map(([value, label]) => (
          <TabsTrigger key={value} value={value} className="h-8 shrink-0 flex-none px-2">
            {/* The space keeps the name "Validation 2" for assistive technology. */}
            {label} <Count value={counts[value] ?? 0} />
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="fields" className="pt-3">
        {extractionPanel(
          (data) => (
            <FieldsTab extraction={data} issues={issues} editing={editing} {...shared} />
          ),
          editing !== null,
        )}
      </TabsContent>
      <TabsContent value="lines" className="pt-3">
        {extractionPanel(
          (data) => (
            <LinesPanel extraction={data} editing={editing} {...shared} />
          ),
          editing !== null,
        )}
      </TabsContent>
      <TabsContent value="validation" className="pt-3">
        <ValidationPanel
          invoiceId={invoice.id}
          processingStatus={invoice.processingStatus}
          locale={shared.locale}
          mayRevalidate={mayCorrect && processed}
          onShow={onShowTarget}
        />
      </TabsContent>
      <TabsContent value="duplicates" className="pt-3">
        <DuplicatePanel invoice={invoice} locale={shared.locale} mayDecide={mayCorrect} />
      </TabsContent>
      {maySeePayments && (
        <TabsContent value="payments" className="pt-3">
          <InvoicePaymentsPanel invoiceId={invoice.id} locale={shared.locale} />
        </TabsContent>
      )}
      <TabsContent value="activity" className="pt-3">
        <ActivityTab
          invoiceId={invoice.id}
          status={invoice.processingStatus}
          locale={shared.locale}
        />
      </TabsContent>
      <TabsContent value="confidence" className="pt-3">
        {extractionPanel((data) => (
          <ConfidenceTab extraction={data} thresholds={shared.thresholds} />
        ))}
      </TabsContent>
    </Tabs>
  );
}

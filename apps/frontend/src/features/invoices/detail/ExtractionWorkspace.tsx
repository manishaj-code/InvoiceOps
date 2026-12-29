/** Document and extracted data side by side, linked by the selected source. */
import { cn } from 'cn';
import { useMemo, useState } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useProfile, usePermission } from '@/features/auth/auth-context';
import { useExtraction } from '@/features/extraction/api';
import { ExtractionSummary } from '@/features/extraction/ExtractionSummary';
import { missingFieldId } from '@/features/extraction/FieldRow';
import { buildHighlights, type Selection } from '@/features/extraction/sources';
import { useValidation } from '@/features/review/api';
import type { InvoiceDetail } from '@/types/invoices';
import { summariseAttention } from './attention';
import { AttentionSummary } from './AttentionSummary';
import { DecisionSummary } from './DecisionSummary';
import { DetailTabs, type Tab } from './DetailTabs';
import { DocumentPanel } from './DocumentPanel';
import { ProcessingStatusBar } from './ProcessingStatusBar';

export function ExtractionWorkspace({ invoice }: { invoice: InvoiceDetail }) {
  const { organization } = useProfile();
  const { data: extraction, error, refetch } = useExtraction(invoice.id, invoice.processingStatus);
  const validation = useValidation(invoice.id, invoice.processingStatus);
  const mayCorrect = usePermission('invoice.correct');
  const mayApprove = usePermission('invoice.approve');
  const maySeePayments = usePermission('payment.view');
  const processed = invoice.processingStatus === 'SUCCEEDED';
  // An approver who cannot correct decides on a summary instead of working in the fields.
  const decisionLayout = mayApprove && !mayCorrect;
  const editing =
    mayCorrect && processed && invoice.approvalStatus !== 'APPROVED'
      ? { invoiceId: invoice.id, version: invoice.version }
      : null;
  const issues = validation.data?.latest?.results.filter((rule) => rule.status === 'FAILED') ?? [];
  const [tab, setTab] = useState<Tab>('fields');
  // Below 1280 px the document and the data take turns; the selection is shared.
  const [view, setView] = useState<'document' | 'data'>('data');
  const [selection, setSelection] = useState<Selection | null>(null);
  const sources = useMemo(
    () => (extraction ? buildHighlights(extraction, selection) : null),
    [extraction, selection],
  );
  // Nothing is said about attention until the checks are known.
  const attention = useMemo(
    () =>
      processed && validation.data
        ? summariseAttention({ failedRules: issues, pendingDuplicates: invoice.duplicates.pending })
        : null,
    // `issues` is derived from `validation.data`, which is already listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [processed, validation.data, invoice.duplicates.pending],
  );

  const select = (id: string, from: Selection['from']) =>
    setSelection((previous) => ({
      id,
      from,
      nonce: (previous?.nonce ?? 0) + 1,
    }));
  const selectFromViewer = (id: string) => {
    setTab(sources?.tabs.get(id) ?? 'fields');
    select(id, 'viewer');
  };

  /** Turns to what a failed rule is about. */
  const showTarget = (fieldKey: string) => {
    const lineNo = /^lineItems\.(\d+)\./.exec(fieldKey)?.[1];
    if (lineNo) {
      setTab('lines');
      const line = extraction?.lineItems.find((item) => item.lineNo === Number(lineNo));
      if (line) select(line.id, 'viewer');
      return;
    }
    setTab('fields');
    const field = extraction?.fields.find((item) => item.fieldKey === fieldKey);
    select(field?.id ?? missingFieldId(fieldKey), 'viewer');
  };

  const showSummary =
    !decisionLayout &&
    !!extraction &&
    (extraction.fields.length > 0 || extraction.lineItems.length > 0);

  return (
    <div className="space-y-4">
      <SegmentedControl
        label="Detail view"
        className="xl:hidden"
        options={[
          { value: 'document', label: 'Document' },
          { value: 'data', label: 'Data' },
        ]}
        value={view}
        onChange={setView}
      />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* The cell stretches to the data column's height: that is the room the viewer has to stick in. */}
        <div
          className={cn(
            'min-w-0 xl:block xl:self-stretch',
            view === 'document' ? 'block' : 'hidden',
          )}
        >
          {/* Stays in view while the data column scrolls, below the top bar and the title row. */}
          <div className="xl:sticky xl:top-[9rem]">
            <DocumentPanel
              invoice={invoice}
              highlights={sources?.highlights}
              onSelect={selectFromViewer}
            />
          </div>
        </div>
        <div className={cn('min-w-0 space-y-3 xl:block', view === 'data' ? 'block' : 'hidden')}>
          {decisionLayout && processed && (
            <DecisionSummary
              invoice={invoice}
              extraction={extraction}
              locale={organization.locale}
            />
          )}
          {/* One place for what needs a person: the counts, then what the reader noted. */}
          {(attention || showSummary) && (
            <div className="divide-y rounded-lg border bg-card">
              {attention && <AttentionSummary summary={attention} onOpen={setTab} />}
              {showSummary && (
                <div className="px-3 py-2">
                  <ExtractionSummary
                    extraction={extraction}
                    validationStatus={invoice.validationStatus}
                  />
                </div>
              )}
            </div>
          )}
          {!(decisionLayout && processed) && (
            <ProcessingStatusBar
              invoice={invoice}
              locale={organization.locale}
              modeStated={showSummary && extraction.providerMode !== null}
            />
          )}
          <DetailTabs
            invoice={invoice}
            extraction={extraction}
            extractionError={error}
            onRetryExtraction={() => void refetch()}
            issues={issues}
            editing={editing}
            mayCorrect={mayCorrect}
            maySeePayments={maySeePayments}
            shared={{
              // Amounts are in the invoice's currency; without one they stay plain numbers.
              currency: invoice.currency,
              locale: organization.locale,
              thresholds: organization,
              selection,
              onSelect: (id: string) => select(id, 'panel'),
            }}
            tab={tab}
            onTabChange={setTab}
            onShowTarget={showTarget}
          />
        </div>
      </div>
    </div>
  );
}

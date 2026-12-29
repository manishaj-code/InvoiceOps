import { Check, Circle, Clock, Loader, X } from 'lucide-react';
import { Callout } from '@/components/app/Callout';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { InvoiceJob } from '@/types/invoices';
import { enumLabel, formatDateTime } from '@/utils/format';
import { useInvoiceJob } from '../api';
import { providerLabel } from '../../extraction/presentation';
import { jobSteps, stageLabel, type StepState } from './job-timeline';

const STEP_STYLE: Record<StepState, { Icon: typeof Check; tone: string; text: string }> = {
  done: { Icon: Check, tone: 'text-success-ink', text: 'Done' },
  active: { Icon: Loader, tone: 'text-info-ink', text: 'Running' },
  waiting: { Icon: Clock, tone: 'text-warning-ink', text: 'Waiting' },
  failed: { Icon: X, tone: 'text-danger-ink', text: 'Failed' },
  upcoming: { Icon: Circle, tone: 'text-muted-foreground', text: 'Not started' },
};

/** One line on where the run is: the stage out of all, its attempt, and whether the page refreshes. */
function RunSummary({ job, failed, locale }: { job: InvoiceJob; failed: boolean; locale: string }) {
  const steps = jobSteps(job);
  const position = steps.findIndex((step) => step.state !== 'done') + 1;
  const running = job.status === 'RUNNING' || job.status === 'PENDING';
  return (
    <p className="flex flex-wrap items-center gap-x-2">
      <span>
        {failed
          ? `Failed at ${stageLabel(job)} after ${job.attempt} ${job.attempt === 1 ? 'attempt' : 'attempts'}`
          : position > 0
            ? `Stage ${position} of ${steps.length} (${stageLabel(job)}, attempt ${job.attempt})`
            : `Finished in ${job.attempt} ${job.attempt === 1 ? 'attempt' : 'attempts'}`}
      </span>
      <span className="text-muted-foreground">
        {job.status === 'DEAD' ? 'Stopped' : enumLabel(job.status)} · updated {formatDateTime(job.updatedAt, locale)}
        {running && ' · auto-refreshing'}
      </span>
    </p>
  );
}

/** A stored error is "CODE: message"; the message is written for users, the code is not. */
function readError(lastError: string) {
  const match = /^([A-Z][A-Z0-9_]+):\s*([\s\S]*)$/.exec(lastError);
  return { code: match?.[1] ?? null, message: match ? match[2] : lastError };
}

function JobMessage({ job, failed }: { job: InvoiceJob; failed: boolean }) {
  const { code, message } = readError(job.lastError ?? '');
  return (
    <Callout
      tone={failed ? 'danger' : 'neutral'}
      title={failed ? `Extraction failed during ${stageLabel(job)}` : 'Last message'}
    >
      <p>{message}</p>
      {failed && (
        <p className="mt-1">
          Your file is unchanged. Retry processing; if it fails again, give your administrator the
          technical details.
        </p>
      )}
      {code && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer">Technical details</summary>
          <p>
            {code} · attempt {job.attempt}
          </p>
        </details>
      )}
    </Callout>
  );
}

export function ProcessingPanel({ invoiceId, locale }: { invoiceId: string; locale: string }) {
  const { data, error, refetch } = useInvoiceJob(invoiceId);
  const job = data?.latest;

  // Nothing ran, so there is no timeline to give a card to.
  if (data && !job && !error) {
    return (
      <section className="rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
        <h2 className="sr-only">Processing status</h2>
        <p>This invoice has not been queued for processing.</p>
      </section>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <h2>Processing status</h2>
          {job?.providerMode && (
            <Badge variant="secondary">
              {providerLabel(job.providerMode)}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <LoadingState label="Loading processing status" />
        ) : !job ? null : (
          <>
            <RunSummary job={job} failed={data.processingStatus === 'FAILED'} locale={locale} />
            <ol aria-label="Processing stages" className="space-y-1">
              {jobSteps(job).map((step) => {
                const { Icon, tone, text } = STEP_STYLE[step.state];
                return (
                  <li
                    key={step.stage}
                    aria-current={step.state === 'active' ? 'step' : undefined}
                    className="flex items-center gap-2"
                  >
                    <Icon aria-hidden className={`size-4 ${tone}`} />
                    <span>{step.label}</span>
                    <span className={`ml-auto ${tone}`}>{text}</span>
                  </li>
                );
              })}
            </ol>
            {job.lastError && (
              <JobMessage job={job} failed={data.processingStatus === 'FAILED'} />
            )}
            {data.attempts.length > 1 && (
              <ul aria-label="Earlier attempts" className="text-muted-foreground">
                {data.attempts.slice(1).map((past) => (
                  <li key={past.id}>
                    Attempt {past.attempt}: {past.status === 'DEAD' ? 'Stopped' : enumLabel(past.status)}
                    {past.lastError && ` – ${readError(past.lastError).message}`}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

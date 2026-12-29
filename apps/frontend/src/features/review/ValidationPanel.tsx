import { RotateCw } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Button } from '@/components/ui/button';
import { fieldLabel } from '@/features/extraction/presentation';
import { StatusChip } from '@/components/app/StatusChip';
import type { ProcessingStatus } from '@/types/enums';
import type { RuleResult } from '@/types/review';
import { formatDateTime } from '@/utils/format';
import { useRevalidate, useValidation } from './api';

const RANK = { ERROR: 0, WARNING: 1, INFO: 2 };

const targetLabel = (fieldKey: string) => {
  const line = /^lineItems\.(\d+)\./.exec(fieldKey);
  return line ? `line ${line[1]}` : fieldLabel(fieldKey);
};

function Rule({ rule, onShow }: { rule: RuleResult; onShow: (fieldKey: string) => void }) {
  const failed = rule.status === 'FAILED';
  const error = rule.severity === 'ERROR';
  const tone = !failed ? '' : error ? 'text-danger-ink' : 'text-warning-ink';
  const outcome = failed ? (error ? 'Error' : 'Warning') : rule.status.toLowerCase();
  return (
    <li className="space-y-1 p-3 text-sm">
      <p className={tone}>
        <span className="font-medium">{rule.code}</span> · {outcome} · {rule.message}
      </p>
      {failed && (rule.expected !== undefined || rule.actual !== undefined) && (
        <p className="text-xs tabular-nums">
          Expected {rule.expected ?? '—'} · Actual {rule.actual ?? '—'}
        </p>
      )}
      {failed && rule.fieldKey && (
        <button
          type="button"
          className="rounded text-xs text-primary hover:underline focus-visible:ring-2"
          onClick={() => onShow(rule.fieldKey!)}
        >
          Show {targetLabel(rule.fieldKey)}
        </button>
      )}
    </li>
  );
}

function RuleList({
  rules,
  onShow,
}: {
  rules: RuleResult[];
  onShow: (fieldKey: string) => void;
}) {
  return (
    <ul className="divide-y rounded-lg border">
      {rules.map((rule, index) => (
        <Rule key={`${rule.code}-${index}`} rule={rule} onShow={onShow} />
      ))}
    </ul>
  );
}

export function ValidationPanel({
  invoiceId,
  locale,
  mayRevalidate,
  onShow,
  processingStatus,
}: {
  invoiceId: string;
  processingStatus?: ProcessingStatus;
  locale: string;
  mayRevalidate: boolean;
  onShow: (fieldKey: string) => void;
}) {
  const { data, error, refetch } = useValidation(invoiceId, processingStatus);
  const revalidate = useRevalidate(invoiceId);

  if (!data) {
    return error ? (
      <ErrorState error={error} onRetry={() => void refetch()} />
    ) : (
      <LoadingState label="Loading validation" />
    );
  }
  const { latest, history } = data;
  const results = latest?.results ?? [];
  const failed = results
    .filter((rule) => rule.status === 'FAILED')
    .sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const others = results.filter((rule) => rule.status !== 'FAILED');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {latest ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <StatusChip status={latest.status} />
            Checked {formatDateTime(latest.runAt, locale)} · {history.length}{' '}
            {history.length === 1 ? 'run' : 'runs'}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Not validated yet.</p>
        )}
        {mayRevalidate && (
          <Button
            size="sm"
            variant="outline"
            disabled={revalidate.isPending}
            onClick={() => revalidate.mutate(undefined)}
          >
            <RotateCw aria-hidden />
            Revalidate
          </Button>
        )}
      </div>
      {latest && failed.length === 0 && <p className="text-sm">No rule failed.</p>}
      {failed.length > 0 && <RuleList rules={failed} onShow={onShow} />}
      {others.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Passed and skipped rules ({others.length})
          </summary>
          <div className="mt-2">
            <RuleList rules={others} onShow={onShow} />
          </div>
        </details>
      )}
    </div>
  );
}

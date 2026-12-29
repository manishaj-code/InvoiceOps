import { FileText, Mail } from 'lucide-react';
import { Link } from 'react-router';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import { formatFileSize } from '@/features/invoices/upload/file-checks';
import type { EmailMessageView } from '@/types/email';
import { formatDateTime } from '@/utils/format';
import type { MessageAction } from './api';

/** The server refuses what no longer applies; these are the actions worth offering. */
const ACTIONS: Partial<Record<EmailMessageView['status'], readonly [MessageAction, string][]>> = {
  HELD: [
    ['release', 'Import'],
    ['reject', 'Reject'],
  ],
  FAILED: [
    ['retry', 'Retry'],
    ['reject', 'Reject'],
  ],
  // Only an interrupted import; one still running is refused with that reason.
  PENDING: [['retry', 'Retry']],
};

export function EmailMessageCard({
  message,
  locale,
  busy,
  onAction,
}: {
  message: EmailMessageView;
  locale: string;
  busy: boolean;
  onAction: (action: MessageAction, message: EmailMessageView) => void;
}) {
  const subject = message.subject || '(no subject)';
  const actions = ACTIONS[message.status] ?? [];
  const files = message.attachments.length;
  return (
    <li className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex items-start gap-3 p-4">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        >
          <Mail className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold break-words">{subject}</h2>
            <StatusChip status={message.status} />
          </div>
          <p className="text-sm break-all text-muted-foreground">{message.sender}</p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(message.receivedAt, locale)}
            {files > 0 && ` · ${files} ${files === 1 ? 'file' : 'files'}`}
          </p>
          {message.reason && <p className="mt-2 text-sm">{message.reason}</p>}
        </div>
      </div>
      {files > 0 && (
        <ul aria-label={`Files in ${subject}`} className="divide-y border-t">
          {message.attachments.map((file) => (
            <li key={file.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="break-all">
                  <span className="font-medium">{file.fileName}</span>{' '}
                  <span className="text-xs whitespace-nowrap text-muted-foreground">
                    {formatFileSize(file.sizeBytes)}
                  </span>
                </p>
                {file.reason && <p className="text-xs text-muted-foreground">{file.reason}</p>}
              </div>
              {/* A file says its status only when it differs from the email's. */}
              {file.status !== message.status && <StatusChip status={file.status} />}
              {file.invoiceId && (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    to={`/invoices/${file.invoiceId}`}
                    aria-label={`Open invoice for ${file.fileName}`}
                  >
                    Open invoice
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t bg-muted/40 px-4 py-3">
          {actions.map(([action, label]) => (
            <Button
              key={action}
              size="sm"
              variant={action === 'reject' ? 'outline' : 'default'}
              disabled={busy}
              aria-label={`${label}: ${subject}`}
              onClick={() => onAction(action, message)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}

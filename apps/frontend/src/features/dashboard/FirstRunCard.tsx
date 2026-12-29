import { cn } from 'cn';
import { Upload, UserPlus } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/features/auth/auth-context';

const STEPS = [
  {
    title: 'Upload an invoice',
    text: 'Drop a PDF or image to extract vendor, line items and totals.',
  },
  {
    title: 'Review the extracted data',
    text: 'Check each value against the original document.',
  },
  {
    title: 'Approve and pay',
    text: 'Approve it, record the payment and match it to the bank line.',
  },
] as const;

/** Shown in place of the figures while the organisation has no invoices at all. */
export function FirstRunCard() {
  const canUpload = usePermission('invoice.upload');
  const canInvite = usePermission('user.manage');

  return (
    <section className="max-w-3xl space-y-6 rounded-lg border bg-card p-8">
      <div className="space-y-1.5">
        <h2 className="text-2xl leading-8 font-semibold tracking-tight">Welcome to InvoiceOps</h2>
        <p className="text-muted-foreground">
          Nothing has been uploaded yet. Three steps take an invoice from file to paid.
        </p>
      </div>
      <ol className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="space-y-2 rounded-lg border bg-muted/50 p-4">
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums',
                  index === 0 ? 'bg-info-soft text-info-ink' : 'bg-neutral-soft text-neutral-ink',
                )}
              >
                {index + 1}
              </span>
              <p className="font-semibold">{step.title}</p>
            </div>
            <p className="text-muted-foreground">{step.text}</p>
          </li>
        ))}
      </ol>
      {(canUpload || canInvite) && (
        <div className="flex flex-wrap items-center gap-3">
          {canUpload && (
            <Button asChild>
              <Link to="/invoices/upload">
                <Upload aria-hidden />
                Upload your first invoice
              </Link>
            </Button>
          )}
          {canInvite && (
            <Button asChild variant="outline">
              <Link to="/settings/users">
                <UserPlus aria-hidden />
                Invite your team
              </Link>
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

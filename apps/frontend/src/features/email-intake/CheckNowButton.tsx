import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { CheckNowResult } from '@/types/email';
import { useCheckNow } from './api';

function checkSummary({ status, lastError, result }: CheckNowResult) {
  if (status === 'ERROR') {
    toast.error(lastError ?? 'The mailbox could not be checked');
    return;
  }
  const parts = [
    `${result.imported} imported`,
    `${result.held} held`,
    `${result.failed} failed`,
    `${result.ignored} ignored`,
    ...(result.pending > 0 ? [`${result.pending} to be tried again`] : []),
  ];
  toast.success(`Mailbox checked: ${parts.join(', ')}`);
}

/** Reads the mailbox at once and reports what arrived. Needs `email.manage`. */
export function CheckNowButton({ disabled = false }: { disabled?: boolean }) {
  const check = useCheckNow();
  return (
    <Button
      disabled={disabled || check.isPending}
      onClick={() =>
        check.mutate(undefined, {
          onSuccess: checkSummary,
          onError: (error) => toast.error(error.message),
        })
      }
    >
      <RefreshCw aria-hidden className={check.isPending ? 'animate-spin' : undefined} />
      {check.isPending ? 'Checking…' : 'Check now'}
    </Button>
  );
}

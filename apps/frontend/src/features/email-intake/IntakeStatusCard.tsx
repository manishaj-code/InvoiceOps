import { Mail } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/app/Callout';
import { StatusChip } from '@/components/app/StatusChip';
import { StepIndicator } from '@/components/app/StepIndicator';
import type { Tone } from '@/components/app/status-tones';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { EmailSettingsView, IntakeStatus } from '@/types/email';
import { formatDateTime } from '@/utils/format';
import { useDisconnectMailbox, useSetIntakeEnabled, useTestConnection } from './api';
import { CheckNowButton } from './CheckNowButton';

const STATUS: Record<IntakeStatus, { label: string; tone: Tone }> = {
  NOT_SET_UP: { label: 'Not set up', tone: 'neutral' },
  READY_OFF: { label: 'Ready, off', tone: 'info' },
  ON: { label: 'On', tone: 'success' },
  ERROR: { label: 'Error', tone: 'danger' },
};

const SETUP_STEPS = ['Mailbox details', 'Connection test', 'Import on'];

/** The step still to do; past the last one when intake is running. */
function setupStep({ settings, tested, enabled }: EmailSettingsView): number {
  if (!settings) return 0;
  if (!tested) return 1;
  return enabled ? SETUP_STEPS.length : 2;
}

function hint({ status, settings, enabled }: EmailSettingsView): string {
  if (status === 'ERROR') {
    return enabled
      ? 'Nothing is imported until the mailbox connects. It is tried again at the next interval.'
      : 'Correct the settings or the mailbox, then test the connection again.';
  }
  if (status === 'ON') return 'New emails are imported automatically.';
  if (status === 'READY_OFF') {
    return 'The connection works. Turn intake on to import emails that arrive from then on.';
  }
  return settings
    ? 'Test the connection before turning intake on.'
    : 'Enter the mailbox details below, save them, then test the connection.';
}

const failed = (error: Error) => toast.error(error.message);

/** The connection state and the actions that use the saved settings. */
export function IntakeStatusCard({
  view,
  locale,
  unsaved,
}: {
  view: EmailSettingsView;
  locale: string;
  unsaved: boolean;
}) {
  const test = useTestConnection();
  const setEnabled = useSetIntakeEnabled();
  const disconnect = useDisconnectMailbox();
  const [confirming, setConfirming] = useState(false);
  const busy = test.isPending || setEnabled.isPending || disconnect.isPending;
  const { label, tone } = STATUS[view.status];
  const { settings } = view;

  const runTest = () =>
    test.mutate(undefined, {
      onSuccess: (next) => {
        if (next.lastError) toast.error(next.lastError);
        else toast.success('Connection works');
      },
      onError: failed,
    });

  const switchIntake = (enabled: boolean) =>
    setEnabled.mutate(enabled, {
      onSuccess: () => toast.success(enabled ? 'Email intake is on' : 'Email intake is off'),
      onError: failed,
    });

  return (
    <Card role="region" aria-label="Intake status" className="gap-0 py-0">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
          >
            <Mail className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold break-all">
                {settings ? settings.emailAddress : 'No mailbox connected'}
              </h2>
              <StatusChip label={label} tone={tone} />
              {view.enabled && view.status === 'ERROR' && (
                <StatusChip label="Switched on" tone="neutral" />
              )}
            </div>
            <p className="text-sm text-muted-foreground">{hint(view)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {view.lastSuccessAt
                ? `Last successful connection ${formatDateTime(view.lastSuccessAt, locale)}`
                : 'Never connected'}
              {view.enabled && settings && ` · Checked every ${settings.intervalMinutes} minutes`}
            </p>
          </div>
        </div>
        {view.lastError && <Callout tone="danger">{view.lastError}</Callout>}
        {!view.enabled && (
          <StepIndicator label="Setup" steps={SETUP_STEPS} current={setupStep(view)} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-3 sm:px-5">
        {view.enabled && view.tested && <CheckNowButton disabled={busy} />}
        {!view.enabled && (
          <Button
            disabled={!view.available || !view.tested || unsaved || busy}
            onClick={() => switchIntake(true)}
          >
            Turn intake on
          </Button>
        )}
        <Button
          variant="outline"
          disabled={!view.available || !settings || unsaved || busy}
          onClick={runTest}
        >
          {test.isPending ? 'Testing…' : 'Test connection'}
        </Button>
        {view.enabled && (
          <Button variant="outline" disabled={busy} onClick={() => switchIntake(false)}>
            Turn intake off
          </Button>
        )}
        {settings && (
          <Button
            variant="ghost"
            className="text-destructive hover:text-destructive sm:ml-auto"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            Disconnect
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        title="Disconnect the mailbox?"
        description="The mail settings and password are removed and intake stops. Email history, held files and invoices are kept."
        confirmLabel="Disconnect"
        pending={disconnect.isPending}
        onClose={() => setConfirming(false)}
        onConfirm={() =>
          disconnect.mutate(undefined, {
            onSuccess: () => {
              setConfirming(false);
              toast.success('Mailbox disconnected');
            },
            onError: failed,
          })
        }
      />
    </Card>
  );
}

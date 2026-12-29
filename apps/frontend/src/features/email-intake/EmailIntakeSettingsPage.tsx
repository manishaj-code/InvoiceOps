import { useState } from 'react';
import { Link } from 'react-router';
import { Callout } from '@/components/app/Callout';
import { FormSkeleton } from '@/components/app/skeletons';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/QueryState';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/features/auth/auth-context';
import { SettingsLayout } from '@/features/settings/SettingsLayout';
import { useEmailSettings } from './api';
import { IntakeStatusCard } from './IntakeStatusCard';
import { MailSettingsForm } from './MailSettingsForm';

export function EmailIntakeSettingsPage() {
  const { organization } = useProfile();
  const { data, error, refetch } = useEmailSettings();
  const [unsaved, setUnsaved] = useState(false);

  return (
    <SettingsLayout>
      <div className="max-w-5xl space-y-4">
        <PageHeader
          title="Email intake"
          description="Import invoices sent to your mailbox. They follow the same review and approval as uploads."
        >
          <Button variant="outline" asChild>
            <Link to="/invoices/email">Imported emails</Link>
          </Button>
        </PageHeader>
        {data ? (
          <>
            {!data.available && (
              <Callout tone="warning" title="Email intake is not configured on this server">
                The administrator of the server must set EMAIL_INTAKE_ENCRYPTION_KEY, which protects
                the stored mailbox password.
              </Callout>
            )}
            <IntakeStatusCard view={data} locale={organization.locale} unsaved={unsaved} />
            <MailSettingsForm
              // A disconnected mailbox starts again with an empty form.
              key={data.settings ? 'saved' : 'new'}
              settings={data.settings}
              disabled={!data.available}
              onDirtyChange={setUnsaved}
            />
          </>
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <FormSkeleton label="Loading email intake settings" sections={2} />
        )}
      </div>
    </SettingsLayout>
  );
}

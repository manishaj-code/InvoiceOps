import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { toast } from 'sonner';
import { SectionCard } from '@/components/app/SectionCard';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState } from '@/components/QueryState';
import { FormSkeleton } from '@/components/app/skeletons';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
} from '@/components/ui/form';
import { NativeSelect } from '@/components/ui/native-select';
import { TAX_REGIMES, type OrganizationSettings } from '@/types/settings';
import { useOrganization, useUpdateOrganization } from './api';
import { organizationSchema, type OrganizationValues } from './schemas';
import { TextField } from '@/components/TextField';
import { UnsavedChangesGuard } from '@/components/UnsavedChangesGuard';
import { SettingsLayout } from './SettingsLayout';

const TAX_REGIME_LABELS: Record<(typeof TAX_REGIMES)[number], string> = {
  GENERIC: 'Generic',
  IN_GST: 'India GST',
};

function CheckboxField({
  control,
  name,
  label,
}: {
  control: Control<OrganizationValues>;
  name: 'requireSegregation' | 'requireLineItems';
  label: string;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex items-center gap-2 sm:col-span-2">
          <FormControl>
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={field.value}
              onChange={(event) => field.onChange(event.target.checked)}
              onBlur={field.onBlur}
              ref={field.ref}
            />
          </FormControl>
          <FormLabel>{label}</FormLabel>
        </FormItem>
      )}
    />
  );
}

/** Shows what the two thresholds mean for the badges used across the app. */
function ConfidenceLegend({ high, low }: { high: number; low: number }) {
  if (!Number.isFinite(high) || !Number.isFinite(low) || low > high) return null;
  return (
    <ul aria-label="Confidence zones" className="flex flex-wrap gap-2 text-xs">
      <li className="rounded-full bg-success-soft px-2 py-0.5 text-success-ink">High: {high}% and above</li>
      <li className="rounded-full bg-warning-soft px-2 py-0.5 text-warning-ink">
        Medium: {low}% to below {high}%
      </li>
      <li className="rounded-full bg-danger-soft px-2 py-0.5 text-danger-ink">Low: below {low}%</li>
    </ul>
  );
}

const GRID = 'grid gap-4 sm:grid-cols-2';

function SettingsForm({ settings }: { settings: OrganizationSettings }) {
  const update = useUpdateOrganization();
  // Unknown keys (id, name, isDemo) are stripped by the schema on submit.
  const form = useForm<OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: organizationSchema.parse(settings),
  });
  const { control } = form;
  const dirty = form.formState.isDirty;
  const [high, low] = useWatch({ control, name: ['confidenceHigh', 'confidenceLow'] });
  const submit = form.handleSubmit((values) =>
    update.mutate(values, {
      onSuccess: (saved) => {
        form.reset(organizationSchema.parse(saved));
        toast.success('Settings saved');
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return (
    <Form {...form}>
      <form noValidate className="space-y-4" onSubmit={(event) => void submit(event)}>
        <SectionCard title="Money and locale">
          <div className={GRID}>
            <TextField
              control={control}
              name="baseCurrency"
              label="Base currency"
              maxLength={3}
              description="Three-letter code, such as USD or INR."
            />
            <TextField
              control={control}
              name="locale"
              label="Locale"
              description="Sets how numbers and dates are written."
            />
            <TextField
              control={control}
              name="moneyScale"
              label="Money decimal places"
              type="number"
            />
            <TextField
              control={control}
              name="roundingTolerance"
              label="Rounding tolerance"
              description="Largest difference ignored when totals are checked."
            />
          </div>
        </SectionCard>
        <SectionCard title="Extraction and review">
          <div className={GRID}>
            <TextField
              control={control}
              name="confidenceHigh"
              label="High confidence from (%)"
              type="number"
            />
            <TextField
              control={control}
              name="confidenceLow"
              label="Low confidence below (%)"
              type="number"
              description="Values below this are flagged for review."
            />
            <TextField
              control={control}
              name="dateToleranceDays"
              label="Date tolerance (days)"
              type="number"
              description="How far apart dates may be when matching bank rows."
            />
          </div>
          <ConfidenceLegend high={high} low={low} />
        </SectionCard>
        <SectionCard title="Tax">
          <FormField
            control={control}
            name="taxRegime"
            render={({ field }) => (
              <FormItem className="max-w-xs">
                <FormLabel>Tax regime</FormLabel>
                <FormControl>
                  <NativeSelect {...field}>
                    {TAX_REGIMES.map((regime) => (
                      <option key={regime} value={regime}>
                        {TAX_REGIME_LABELS[regime]}
                      </option>
                    ))}
                  </NativeSelect>
                </FormControl>
                <FormDescription>India GST turns on the GST checks when invoices are validated.</FormDescription>
              </FormItem>
            )}
          />
        </SectionCard>
        <SectionCard title="Controls">
          <div className="space-y-3">
            <CheckboxField
              control={control}
              name="requireSegregation"
              label="The submitter of an invoice cannot approve it"
            />
            <CheckboxField
              control={control}
              name="requireLineItems"
              label="Invoices must have line items"
            />
          </div>
        </SectionCard>
        <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
          <p role="status" className="mr-auto text-sm text-muted-foreground">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={!dirty || update.isPending}
            onClick={() => form.reset()}
          >
            Discard
          </Button>
          <Button type="submit" disabled={update.isPending || !dirty}>
            Save settings
          </Button>
        </div>
      </form>
      <UnsavedChangesGuard dirty={dirty && !update.isPending} />
    </Form>
  );
}
export function OrganizationPage() {
  const { data, error, refetch } = useOrganization();

  return (
    <SettingsLayout>
      <div className="max-w-3xl space-y-4">
        <PageHeader title="Organization settings" description={data?.name} />
        {data ? (
          <SettingsForm settings={data} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <FormSkeleton label="Loading settings" sections={4} />
        )}
      </div>
    </SettingsLayout>
  );
}
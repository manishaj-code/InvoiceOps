import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { PasswordField } from '@/components/PasswordField';
import { TextField } from '@/components/TextField';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { NativeSelect } from '@/components/ui/native-select';
import { UnsavedChangesGuard } from '@/components/UnsavedChangesGuard';
import { MAIL_PORTS, type MailSettings } from '@/types/email';
import { MAIL_SECURITY_VALUES, type MailSecurity } from '@/types/enums';
import { useSaveEmailSettings } from './api';
import { FormSection } from './FormSection';
import { formValues, mailSettingsSchema, settingsBody, type MailSettingsValues } from './schema';

const SECURITY_LABELS: Record<MailSecurity, string> = {
  TLS: 'SSL/TLS',
  STARTTLS: 'STARTTLS',
};

export function MailSettingsForm({
  settings,
  disabled,
  onDirtyChange,
}: {
  settings: MailSettings | null;
  disabled: boolean;
  /** Test and on/off act on the saved settings, so they wait while there are edits. */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const save = useSaveEmailSettings();
  const form = useForm<MailSettingsValues>({
    resolver: zodResolver(mailSettingsSchema),
    defaultValues: formValues(settings),
  });
  const { control } = form;
  const dirty = form.formState.isDirty;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const submit = form.handleSubmit((values) => {
    if (!settings && !values.password) {
      form.setError('password', { message: 'Enter the password or app password' });
      return;
    }
    save.mutate(settingsBody(values), {
      onSuccess: (view) => {
        form.reset(formValues(view.settings));
        toast.success(view.tested ? 'Mail settings saved' : 'Saved. Test the connection next');
      },
      onError: (error) => toast.error(error.message),
    });
  });

  return (
    <Form {...form}>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <Card role="region" aria-label="Mailbox settings" className="gap-0 py-0">
          <h2 className="border-b px-4 py-3 text-base font-semibold sm:px-5">Mailbox settings</h2>
          <fieldset disabled={disabled} className="min-w-0 divide-y">
            <FormSection
              title="Server"
              description="The IMAP server your provider gives for this mailbox."
            >
              <TextField
                control={control}
                name="host"
                label="IMAP server"
                placeholder="imap.example.com"
                autoComplete="off"
              />
              <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
                <FormField
                  control={control}
                  name="port"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Port</FormLabel>
                      <FormControl>
                        <NativeSelect {...field}>
                          {MAIL_PORTS.map((port) => (
                            <option key={port} value={String(port)}>
                              {port}
                            </option>
                          ))}
                        </NativeSelect>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={control}
                  name="security"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Security</FormLabel>
                      <FormControl>
                        <NativeSelect {...field}>
                          {MAIL_SECURITY_VALUES.map((security) => (
                            <option key={security} value={security}>
                              {SECURITY_LABELS[security]}
                            </option>
                          ))}
                        </NativeSelect>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </FormSection>
            <FormSection
              title="Sign-in"
              description="Gmail and most providers need an app password, not your normal one."
            >
              <TextField
                control={control}
                name="emailAddress"
                label="Email address"
                type="email"
                autoComplete="off"
              />
              <PasswordField
                control={control}
                name="password"
                label="Password"
                autoComplete="new-password"
                description={
                  settings
                    ? 'Stored encrypted and never shown. Leave blank to keep it.'
                    : 'Stored encrypted and never shown.'
                }
              />
            </FormSection>
            <FormSection title="Import rules" description="Which emails are read, and how often.">
              <TextField control={control} name="folder" label="Folder" />
              <TextField
                control={control}
                name="intervalMinutes"
                label="Check every (minutes)"
                type="number"
              />
              <FormField
                control={control}
                name="allowedSenders"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>Allowed senders</FormLabel>
                    <FormControl>
                      <textarea
                        {...field}
                        rows={4}
                        placeholder={'billing@vendor.com\n@vendor.com'}
                        className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                      />
                    </FormControl>
                    <FormDescription>
                      One address or @domain per line. Email from anyone else is held until someone
                      releases it. If the list is empty, every email is held. A sender address can
                      be forged, so approval stays manual.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </FormSection>
          </fieldset>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/40 px-4 py-3 sm:px-5">
            <p role="status" className="mr-auto text-sm text-muted-foreground">
              {dirty
                ? 'Unsaved changes. A new server, address, folder or password needs a new test.'
                : ''}
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={!dirty || save.isPending}
              onClick={() => form.reset()}
            >
              Discard
            </Button>
            <Button type="submit" disabled={disabled || save.isPending || !dirty}>
              Save settings
            </Button>
          </div>
        </Card>
      </form>
      <UnsavedChangesGuard dirty={dirty && !save.isPending} />
    </Form>
  );
}

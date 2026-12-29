import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { SectionCard } from '@/components/app/SectionCard';
import { StatusChip } from '@/components/app/StatusChip';
import { PageHeader } from '@/components/PageHeader';
import { PasswordField } from '@/components/PasswordField';
import { TextField } from '@/components/TextField';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useProfile } from '@/features/auth/auth-context';
import { PasswordRules } from '@/features/auth/PasswordRules';
import { roleLabel } from '@/utils/role-label';
import { useUpdateProfile } from './api';
import { passwordSchema, profileSchema, type PasswordValues, type ProfileValues } from './schemas';
import { SettingsLayout } from './SettingsLayout';

function NameForm() {
  const { user, role } = useProfile();
  const update = useUpdateProfile();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name },
  });
  const submit = form.handleSubmit((values) =>
    update.mutate(values, {
      onSuccess: () => toast.success('Name updated'),
      onError: (error) => toast.error(error.message),
    }),
  );

  return (
    <Form {...form}>
      <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
        <div className="space-y-1">
          <Label htmlFor="profile-email">Email</Label>
          <Input id="profile-email" value={user.email} readOnly />
          <p className="text-sm text-muted-foreground">
            The email is your sign-in name. Ask an administrator to change it.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Role</span>
          <StatusChip tone="info" label={roleLabel(role)} />
        </div>
        <TextField control={form.control} name="name" label="Name" autoComplete="name" />
        <Button type="submit" disabled={update.isPending}>
          Save name
        </Button>
      </form>
    </Form>
  );
}

function PasswordForm() {
  const update = useUpdateProfile();
  const form = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const [newPassword, confirmPassword] = useWatch({
    control: form.control,
    name: ['newPassword', 'confirmPassword'],
  });
  const submit = form.handleSubmit(({ currentPassword, newPassword }) =>
    update.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          form.reset();
          toast.success('Password changed');
        },
        onError: (error) => toast.error(error.message),
      },
    ),
  );

  return (
    <Form {...form}>
      <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
        <PasswordField
          control={form.control}
          name="currentPassword"
          label="Current password"
          autoComplete="current-password"
        />
        <PasswordField
          control={form.control}
          name="newPassword"
          label="New password"
          autoComplete="new-password"
        />
        <PasswordField
          control={form.control}
          name="confirmPassword"
          label="Repeat new password"
          autoComplete="new-password"
        />
        <PasswordRules password={newPassword} confirmation={confirmPassword} />
        <Button type="submit" disabled={update.isPending}>
          Change password
        </Button>
      </form>
    </Form>
  );
}

export function ProfilePage() {
  const { user, role, organization } = useProfile();

  return (
    <SettingsLayout>
      <div className="max-w-xl space-y-4">
        <PageHeader
          title="Profile settings"
          description={`${user.email} · ${roleLabel(role)} at ${organization.name}`}
        />
        <SectionCard title="Your name">
          <NameForm />
        </SectionCard>
        <SectionCard title="Password">
          <PasswordForm />
        </SectionCard>
      </div>
    </SettingsLayout>
  );
}

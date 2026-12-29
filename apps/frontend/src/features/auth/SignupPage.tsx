import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, Navigate } from 'react-router';
import { PasswordField } from '@/components/PasswordField';
import { TextField } from '@/components/TextField';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { useAuth } from './auth-context';
import { describeAuthFailure, isEmailInUse, type AuthFailure } from './auth-failure';
import { AuthFailureNotice } from './AuthFailureNotice';
import { AuthShell } from './AuthShell';
import { PasswordRules } from './PasswordRules';
import { signupSchema, type SignupValues } from './signup-schema';

export function SignupPage() {
  const { status, signup } = useAuth();
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      name: '',
      organizationName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const password = useWatch({ control: form.control, name: 'password' });
  const confirmation = useWatch({ control: form.control, name: 'confirmPassword' });

  if (status === 'authenticated') return <Navigate to="/" replace />;

  const submit = form.handleSubmit(async ({ confirmPassword, ...values }) => {
    void confirmPassword;
    setFailure(null);
    try {
      await signup(values);
    } catch (error) {
      if (isEmailInUse(error)) {
        // Shown beside the field it concerns, as the reference screen does.
        form.setError('email', { message: 'This email is already in use' }, { shouldFocus: true });
      } else {
        setFailure(describeAuthFailure(error, 'Sign-up failed'));
      }
    }
  });

  const { control, formState } = form;
  return (
    <AuthShell title="Create your account" subtitle="You become the administrator of a new organization.">
      <Form {...form}>
        <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
          <TextField control={control} name="name" label="Your name" autoComplete="name" />
          <TextField
            control={control}
            name="organizationName"
            label="Organization name"
            autoComplete="organization"
          />
          <TextField
            control={control}
            name="email"
            label="Email"
            type="email"
            autoComplete="username"
          />
          <PasswordField
            control={control}
            name="password"
            label="Password"
            autoComplete="new-password"
          />
          <PasswordField
            control={control}
            name="confirmPassword"
            label="Confirm password"
            autoComplete="new-password"
          />
          <PasswordRules password={password} confirmation={confirmation} />
          {failure && <AuthFailureNotice failure={failure} onRetry={() => void submit()} />}
          <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? 'Creating account…' : 'Create account'}
          </Button>
        </form>
      </Form>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation } from 'react-router';
import { PasswordField } from '@/components/PasswordField';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useAuth } from './auth-context';
import { describeAuthFailure, type AuthFailure } from './auth-failure';
import { AuthFailureNotice } from './AuthFailureNotice';
import { AuthShell } from './AuthShell';
import { loginSchema, type LoginValues } from './login-schema';

export function LoginPage() {
  const { status, login } = useAuth();
  const location = useLocation();
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  if (status === 'authenticated') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? '/'} replace />;
  }

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    try {
      await login(values);
    } catch (error) {
      const next = describeAuthFailure(error, 'Sign-in failed');
      setFailure(next);
      // A network failure keeps the password so Retry can send the same form again.
      if (!next.retryable) form.resetField('password');
    }
  });

  return (
    <AuthShell title="Sign in" subtitle="Enter your work email and password to continue.">
      <Form {...form}>
        <form className="space-y-4" noValidate onSubmit={(event) => void submit(event)}>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="username" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <PasswordField
            control={form.control}
            name="password"
            label="Password"
            autoComplete="current-password"
          />
          {failure && <AuthFailureNotice failure={failure} onRetry={() => void submit()} />}
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </Form>
      <p className="text-center text-sm text-muted-foreground">
        New to InvoiceOps?{' '}
        <Link to="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}

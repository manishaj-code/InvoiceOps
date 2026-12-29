import { Check, Circle } from 'lucide-react';
import { MIN_PASSWORD_LENGTH } from '@/features/settings/schemas';

/** The sign-up password rules with a live pass/open mark; the same rules the schema enforces. */
export function passwordRules(password: string, confirmation: string) {
  return [
    {
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      met: password.length >= MIN_PASSWORD_LENGTH,
    },
    {
      label: 'Both passwords match',
      met: password.length > 0 && password === confirmation,
    },
  ];
}

export function PasswordRules({
  password,
  confirmation,
}: {
  password: string;
  confirmation: string;
}) {
  return (
    <ul aria-label="Password rules" className="space-y-1 text-sm">
      {passwordRules(password, confirmation).map((rule) => (
        <li
          key={rule.label}
          className={rule.met ? 'flex items-center gap-2 text-success-ink' : 'flex items-center gap-2 text-muted-foreground'}
        >
          {rule.met ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Circle className="size-4" aria-hidden="true" />
          )}
          <span>{rule.label}</span>
          <span className="sr-only">{rule.met ? '(done)' : '(not yet)'}</span>
        </li>
      ))}
    </ul>
  );
}
